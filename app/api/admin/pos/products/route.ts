import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth-server";
import { formatVariantLabel } from "@/lib/variant-label";

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const sp = req.nextUrl.searchParams;
  const search = sp.get("search")?.trim();
  const categoryId = sp.get("categoryId");

  const products = await prisma.product.findMany({
    where: {
      deletedAt: null,
      showOnPos: true,
      ...(categoryId && /^\d+$/.test(categoryId) ? { categoryId: Number(categoryId) } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search } },
              { sku: { contains: search } },
              { variants: { some: { sku: { contains: search } } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      sku: true,
      price: true,
      wholesalePrice: true,
      wholesaleMinQty: true,
      stock: true,
      allowBackorder: true,
      isService: true,
      allowNoWarranty: true,
      images: true,
      productType: true,
      categoryId: true,
      category: { select: { id: true, name: true } },
      brand: { select: { id: true, name: true } },
      warranties: {
        where: { active: true },
        select: { id: true, name: true, days: true, price: true },
        orderBy: { days: "asc" },
      },
      variants: {
        select: {
          id: true,
          sku: true,
          price: true,
          wholesalePrice: true,
          stock: true,
          values: {
            select: {
              attributeValue: {
                select: {
                  value: true,
                  attribute: { select: { name: true } },
                },
              },
            },
          },
        },
        orderBy: { id: "asc" },
      },
    },
    orderBy: [{ isService: "desc" }, { name: "asc" }],
  });

  const formatted = products.map((p) => ({
    ...p,
    price: p.price.toString(),
    wholesalePrice: p.wholesalePrice?.toString() ?? null,
    images: Array.isArray(p.images) ? (p.images as string[]) : [],
    warranties: p.warranties.map((w) => ({
      ...w,
      price: w.price.toString(),
    })),
    variants: p.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      price: v.price.toString(),
      wholesalePrice: v.wholesalePrice?.toString() ?? null,
      stock: v.stock,
      label: formatVariantLabel(v.values) || v.sku,
    })),
  }));

  return NextResponse.json(formatted);
}
