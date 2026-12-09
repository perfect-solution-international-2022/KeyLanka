"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, PackageCheck, Printer, Trash2, Truck, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { PosReceiptModal } from "@/components/admin/PosReceipt80mm";
import { adminApi, AdminOrder } from "@/lib/admin-api";
import { formatCurrency } from "@/lib/api";
import { formatOrderNumber } from "@/lib/order-number";
import { confirmToast } from "@/lib/confirm-toast";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  pending: "secondary",
  processing: "default",
  shipped: "default",
  delivered: "outline",
  cancelled: "destructive",
};

export function OrderDetail({ order: initial }: { order: AdminOrder }) {
  const router = useRouter();
  const [order, setOrder] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showReceipt, setShowReceipt] = useState(false);

  async function handleStatusChange(status: string) {
    if (status === "cancelled") {
      const confirmed = await confirmToast(`Cancel ${formatOrderNumber(order.id)}?`, {
        confirmLabel: "Cancel Order",
        description: "The customer's stock reservation will be released.",
      });
      if (!confirmed) return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await adminApi.updateOrderStatus(order.id, status);
      setOrder(updated);
      toast.success(status === "cancelled" ? "Order cancelled" : "Order accepted");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    } finally {
      setSaving(false);
    }
  }

  async function moveToTrash() {
    const confirmed = await confirmToast(`Move ${formatOrderNumber(order.id)} to Trash?`, {
      confirmLabel: "Move to Trash",
      description: "This order will be retained and cannot be permanently deleted from Trash.",
    });
    if (!confirmed) return;
    setSaving(true);
    setError("");
    try {
      const updated = await adminApi.moveOrderToTrash(order.id);
      setOrder(updated);
      toast.success("Order moved to Trash");
      router.push("/admin/orders");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to move order to Trash");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 max-w-4xl">
      <div className="space-y-4">
        <div className="border rounded-lg bg-card overflow-hidden">
          <div className="px-4 py-3 border-b font-medium text-sm">Items</div>
          <div className="divide-y">
            {order.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <div className="font-medium">{item.name}</div>
                  {item.variantDetails && <div className="mt-0.5 text-xs font-medium text-brand">{item.variantDetails}</div>}
                  <div className="text-muted-foreground text-xs">
                    {item.sku ? `SKU ${item.sku} · ` : ""}Qty {item.quantity}
                  </div>
                  <div className="text-muted-foreground text-xs">Warranty: {item.warrantyName ?? "No Warranty"}{item.warrantyDays ? ` (${item.warrantyDays} days)` : ""}{Number(item.warrantyPrice) > 0 ? ` · ${formatCurrency(item.warrantyPrice)}` : ""}</div>
                </div>
                <div>{formatCurrency((Number(item.price) + Number(item.warrantyPrice)) * item.quantity)}</div>
              </div>
            ))}
          </div>
          <div className="px-4 py-2 border-t flex items-center justify-between text-sm text-muted-foreground">
            <span>Shipping</span>
            <span>{Number(order.shippingCost) === 0 ? "Free" : formatCurrency(order.shippingCost)}</span>
          </div>
          <div className="px-4 py-3 border-t flex items-center justify-between font-semibold">
            <span>Total</span>
            <span>{formatCurrency(order.total)}</span>
          </div>
        </div>

        <div className="border rounded-lg bg-card p-4 text-sm space-y-1">
          <div className="font-medium mb-2">Shipping</div>
          <div>{order.shippingName}</div>
          <div>{order.shippingLine1}</div>
          <div>
            {order.shippingCity}
            {order.shippingDistrict ? `, ${order.shippingDistrict}` : ""}
            {order.shippingPostalCode ? ` ${order.shippingPostalCode}` : ""}
          </div>
          <div>{order.shippingPhone}</div>
          <div className="text-muted-foreground capitalize pt-1 flex items-center gap-2">
            <span>Payment: {order.paymentMethod.replace("_", " ")}</span>
            {order.paymentMethod === "onepay" && (
              <Badge
                variant={order.paid ? "outline" : "destructive"}
                className={`normal-case ${order.paid ? "border-green-200 bg-green-50 text-green-700 dark:border-green-800 dark:bg-green-950/40 dark:text-green-400" : ""}`}
              >
                {order.paid ? "Paid" : "Unpaid"}
              </Badge>
            )}
          </div>
          {Array.isArray(order.paymentBreakdown) && order.paymentBreakdown.length > 0 && (
            <div className="pt-1 text-xs text-muted-foreground space-y-0.5">
              {order.paymentBreakdown.map((p, idx) => (
                <div key={idx} className="capitalize">
                  &bull; {p.method.replace("_", " ")}: {formatCurrency(p.amount)}
                </div>
              ))}
            </div>
          )}
        </div>

        {order.paymentMethod === "bank_transfer" && order.paymentSlipAssetId && (
          <div className="rounded-lg border bg-card p-4 text-sm">
            <div className="mb-2 font-medium">Bank Transfer Payment Slip</div>
            <a
              href={`/api/bank-transfer/slips/${order.paymentSlipAssetId}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex rounded-md bg-brand px-4 py-2 font-medium text-white hover:bg-brand-dark"
            >
              View Payment Slip
            </a>
          </div>
        )}
        {order.policyAgreement?.accepted && <div className="rounded-lg border bg-card p-4 text-sm"><div className="font-medium">Customer Policy Agreement</div><p className="mt-1 text-muted-foreground">Accepted Terms, Refund Policy and Warranty Conditions on {new Date(order.policyAgreement.acceptedAt).toLocaleString()}.</p><div className="mt-2 text-xs text-muted-foreground">{order.policyAgreement.policies.map((p)=>`${p.title} v${p.version}`).join(" · ")}</div></div>}
      </div>

      <div className="space-y-4">
        <div className="border rounded-lg bg-card p-4 text-sm space-y-1">
          <div className="font-medium mb-2">Customer</div>
          <div>{order.user?.name ?? order.shippingName}</div>
          <div className="text-muted-foreground">{order.user?.email ?? (order.channel === "pos" ? "Walk-in POS" : "")}</div>
        </div>

        <div className="border rounded-lg bg-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Status</span>
            <Badge variant={STATUS_VARIANT[order.status] ?? "secondary"} className="capitalize">
              {order.status}
            </Badge>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}

          {order.deletedAt ? (
            <p className="text-sm text-muted-foreground">This order is in Trash. It cannot be changed or permanently deleted.</p>
          ) : order.status === "pending" ? (
            <div className="flex gap-2">
              <button
                disabled={saving}
                onClick={() => handleStatusChange("processing")}
                className="flex-1 flex items-center justify-center gap-1.5 bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-medium py-2 rounded-md"
              >
                <CheckCircle2 size={15} /> Accept
              </button>
              <button
                disabled={saving}
                onClick={() => handleStatusChange("cancelled")}
                className="flex-1 flex items-center justify-center gap-1.5 border border-destructive/30 text-destructive hover:bg-destructive/10 disabled:opacity-60 text-sm font-medium py-2 rounded-md"
              >
                <XCircle size={15} /> Cancel
              </button>
            </div>
          ) : order.status === "processing" ? (
            <button disabled={saving} onClick={() => handleStatusChange("shipped")} className="w-full flex items-center justify-center gap-1.5 bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-medium py-2 rounded-md">
              <Truck size={15} /> Mark as Shipped
            </button>
          ) : order.status === "shipped" ? (
            <button disabled={saving} onClick={() => handleStatusChange("delivered")} className="w-full flex items-center justify-center gap-1.5 bg-brand hover:bg-brand-dark disabled:opacity-60 text-white text-sm font-medium py-2 rounded-md">
              <PackageCheck size={15} /> Complete Order
            </button>
          ) : order.status !== "cancelled" && order.status !== "delivered" ? (
            <button
              disabled={saving}
              onClick={() => handleStatusChange("cancelled")}
              className="w-full flex items-center justify-center gap-1.5 border border-destructive/30 text-destructive hover:bg-destructive/10 disabled:opacity-60 text-sm font-medium py-2 rounded-md"
            >
              <XCircle size={15} /> Cancel Order
            </button>
          ) : null}

          {!order.deletedAt && (
            <button disabled={saving} onClick={moveToTrash} className="w-full flex items-center justify-center gap-1.5 border border-destructive/30 text-destructive hover:bg-destructive/10 disabled:opacity-60 text-sm font-medium py-2 rounded-md">
              <Trash2 size={15} /> Delete to Trash
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowReceipt(true)}
            className="w-full flex items-center justify-center gap-1.5 border rounded-md py-2 text-sm font-medium hover:bg-muted"
          >
            <Printer size={15} /> Print 80mm Receipt
          </button>

          <p className="text-xs text-muted-foreground">Placed {new Date(order.createdAt).toLocaleString()}</p>
        </div>
      </div>

      {showReceipt && (
        <PosReceiptModal
          order={order}
          title={`Receipt ${formatOrderNumber(order.id)}`}
          closeLabel="Close"
          onClose={() => setShowReceipt(false)}
        />
      )}
    </div>
  );
}
