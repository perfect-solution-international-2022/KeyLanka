import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-server";
import { InsufficientStockError, reserveStock } from "@/lib/inventory";
import { getUnitPrice, resolvePriceSource } from "@/lib/pricing";
import { formatVariantLabel } from "@/lib/variant-label";
import { sendOrderEmails } from "@/lib/mail";
import { recordSecurityEvent } from "@/lib/security-audit";

const posItemSchema = z.object({
  productId: z.number().int().positive(),
  variantId: z.number().int().positive().nullable().optional(),
  warrantyId: z.number().int().positive().nullable().optional(),
  quantity: z.number().int().min(1),
  unitPrice: z.number().min(0).optional(),
});

const posPaymentPartSchema = z.object({
  method: z.enum(["cash", "card", "bank_transfer"]),
  amount: z.number().positive(),
});

const posOrderSchema = z.object({
  customerId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().max(191).optional(),
  customerPhone: z.string().trim().max(50).optional(),
  customerEmail: z.string().trim().email().optional().or(z.literal("")),
  paymentMethod: z.enum(["cash", "card", "bank_transfer", "split"]),
  payments: z.array(posPaymentPartSchema).optional(),
  discount: z.number().min(0).default(0),
  amountTendered: z.number().min(0).nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  sendEmailReceipt: z.boolean().optional(),
  items: z.array(posItemSchema).min(1),
});

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const search = req.nextUrl.searchParams.get("search")?.trim() ?? "";
  const numericId = /^\d+$/.test(search.replace(/^kl-0*/i, ""))
    ? Number(search.replace(/^kl-0*/i, ""))
    : null;

  const orders = await prisma.order.findMany({
    where: {
      channel: "pos",
      deletedAt: null,
      ...(search
        ? {
            OR: [
              ...(numericId ? [{ id: numericId }] : []),
              { shippingName: { contains: search } },
              { shippingPhone: { contains: search } },
            ],
          }
        : {}),
    },
    include: {
      items: true,
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return NextResponse.json(orders);
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const parsed = posOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid POS order input" },
      { status: 400 }
    );
  }
  const data = parsed.data;

  let customerRecord: { id: number; name: string; email: string; phone: string | null } | null = null;
  if (data.customerId) {
    customerRecord = await prisma.user.findUnique({
      where: { id: data.customerId },
      select: { id: true, name: true, email: true, phone: true },
    });
    if (!customerRecord) {
      return NextResponse.json({ error: "Selected customer not found" }, { status: 404 });
    }
  }

  const productIds = [...new Set(data.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, deletedAt: null, showOnPos: true },
    include: {
      warranties: { where: { active: true } },
      variants: {
        include: {
          values: { include: { attributeValue: { include: { attribute: true } } } },
        },
      },
    },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  const resolvedLines: {
    productId: number;
    variantId: number | null;
    name: string;
    sku: string;
    variantDetails: string | null;
    price: number;
    quantity: number;
    warrantyName: string;
    warrantyDays: number | null;
    warrantyPrice: number;
    allowBackorder: boolean;
    isService: boolean;
  }[] = [];

  for (const item of data.items) {
    const product = productMap.get(item.productId);
    if (!product) {
      return NextResponse.json({ error: `Product #${item.productId} is not available for POS` }, { status: 400 });
    }

    const variant = item.variantId
      ? product.variants.find((v) => v.id === item.variantId)
      : null;
    if (item.variantId && !variant) {
      return NextResponse.json({ error: `Variant #${item.variantId} not found for ${product.name}` }, { status: 400 });
    }

    const warranty = item.warrantyId
      ? product.warranties.find((w) => w.id === item.warrantyId)
      : null;
    if (item.warrantyId && !warranty) {
      return NextResponse.json({ error: `Selected warranty is not valid for ${product.name}` }, { status: 400 });
    }

    const defaultUnitPrice = getUnitPrice(
      resolvePriceSource(
        {
          price: Number(product.price),
          wholesalePrice: product.wholesalePrice != null ? Number(product.wholesalePrice) : null,
          wholesaleMinQty: product.wholesaleMinQty,
        },
        variant
          ? {
              price: Number(variant.price),
              wholesalePrice: variant.wholesalePrice != null ? Number(variant.wholesalePrice) : null,
            }
          : null
      ),
      item.quantity
    );

    const unitPrice = item.unitPrice !== undefined ? item.unitPrice : defaultUnitPrice;

    resolvedLines.push({
      productId: product.id,
      variantId: variant ? variant.id : null,
      name: product.name,
      sku: variant?.sku ?? product.sku,
      variantDetails: variant ? formatVariantLabel(variant.values) : null,
      price: unitPrice,
      quantity: item.quantity,
      warrantyName: warranty?.name ?? "No Warranty",
      warrantyDays: warranty?.days ?? null,
      warrantyPrice: warranty ? Number(warranty.price) : 0,
      allowBackorder: product.allowBackorder,
      isService: product.isService,
    });
  }

  const subtotal = resolvedLines.reduce(
    (sum, line) => sum + (line.price + line.warrantyPrice) * line.quantity,
    0
  );
  const discount = Math.min(data.discount, subtotal);
  const total = Math.max(0, subtotal - discount);

  let amountTendered: number | null = null;
  let changeAmount: number | null = null;
  let paymentBreakdown: { method: "cash" | "card" | "bank_transfer"; amount: number }[] | null = null;

  if (data.paymentMethod === "cash") {
    amountTendered = data.amountTendered ?? total;
    if (amountTendered + 0.005 < total) {
      return NextResponse.json(
        { error: "Amount tendered cannot be less than total amount" },
        { status: 400 }
      );
    }
    changeAmount = Math.max(0, amountTendered - total);
  } else if (data.paymentMethod === "split") {
    const parts = data.payments ?? [];
    if (parts.length < 2) {
      return NextResponse.json(
        { error: "Split payment requires at least two payment methods" },
        { status: 400 }
      );
    }
    const sumPaid = parts.reduce((sum, p) => sum + p.amount, 0);
    const hasCash = parts.some((p) => p.method === "cash");
    if (sumPaid + 0.005 < total) {
      return NextResponse.json(
        { error: "Split payment total is less than order total" },
        { status: 400 }
      );
    }
    if (!hasCash && sumPaid - total > 0.01) {
      return NextResponse.json(
        { error: "Non-cash split payment cannot exceed order total" },
        { status: 400 }
      );
    }
    paymentBreakdown = parts;
    if (hasCash) {
      amountTendered = sumPaid;
      changeAmount = Math.max(0, sumPaid - total);
    }
  }

  const resolvedName = customerRecord?.name || data.customerName || "Walk-in Customer";
  const resolvedPhone = customerRecord?.phone || data.customerPhone || "-";
  const resolvedEmail = customerRecord?.email || (data.customerEmail ? data.customerEmail : "");

  try {
    const order = await prisma.$transaction(async (tx) => {
      await reserveStock(
        tx,
        resolvedLines.map((line) => ({
          productId: line.productId,
          variantId: line.variantId,
          quantity: line.quantity,
          name: line.name,
          allowBackorder: line.allowBackorder,
          isService: line.isService,
        }))
      );

      return tx.order.create({
        data: {
          userId: customerRecord?.id ?? null,
          channel: "pos",
          cashierId: admin.userId,
          status: "delivered",
          paid: true,
          paymentMethod: data.paymentMethod,
          ...(paymentBreakdown ? { paymentBreakdown } : {}),
          paymentStatusMessage: "Paid at POS",
          total,
          discount,
          amountTendered,
          changeAmount,
          notes: data.notes || null,
          shippingCost: 0,
          shippingName: resolvedName,
          shippingLine1: "In-Store POS",
          shippingCity: "Nugegoda",
          shippingDistrict: "Colombo",
          shippingPostalCode: "10250",
          shippingPhone: resolvedPhone,
          items: {
            create: resolvedLines.map((line) => ({
              productId: line.productId,
              variantId: line.variantId,
              name: line.name,
              sku: line.sku,
              variantDetails: line.variantDetails,
              price: line.price,
              quantity: line.quantity,
              warrantyName: line.warrantyName,
              warrantyDays: line.warrantyDays,
              warrantyPrice: line.warrantyPrice,
            })),
          },
        },
        include: {
          items: true,
          user: { select: { id: true, name: true, email: true, phone: true } },
        },
      });
    });

    await recordSecurityEvent({
      req,
      actorUserId: admin.userId,
      action: "POS_ORDER_CREATED",
      targetType: "ORDER",
      targetId: String(order.id),
      metadata: {
        total,
        discount,
        paymentMethod: data.paymentMethod,
        itemCount: resolvedLines.length,
      },
    });

    if (data.sendEmailReceipt && resolvedEmail) {
      await sendOrderEmails({
        order,
        user: {
          name: resolvedName,
          email: resolvedEmail,
          phone: resolvedPhone !== "-" ? resolvedPhone : null,
        },
        items: order.items,
        sendCustomer: true,
        sendAdmin: false,
      });
    }

    return NextResponse.json(order, { status: 201 });
  } catch (err) {
    if (err instanceof InsufficientStockError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
