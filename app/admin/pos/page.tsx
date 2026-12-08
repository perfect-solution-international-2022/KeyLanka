import { redirect } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { PosTerminal, type PosProduct } from "@/components/admin/PosTerminal";
import { getVerifiedServerAuth } from "@/lib/auth-server";
import { prisma } from "@/lib/prisma";
import { formatVariantLabel } from "@/lib/variant-label";

export const dynamic = "force-dynamic";

export default async function AdminPosPage() {
  const auth = await getVerifiedServerAuth();
  if (!auth || auth.role !== "ADMIN") {
    redirect("/admin/dashboard");
  }

  const [products, categories] = await Promise.all([
    prisma.product.findMany({
      where: { deletedAt: null, showOnPos: true },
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
    }),
    prisma.category.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const formattedProducts: PosProduct[] = products.map((p) => ({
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

  return (
    <AdminShell title="POS Terminal">
      <PosTerminal initialProducts={formattedProducts} categories={categories} />
    </AdminShell>
  );
}
