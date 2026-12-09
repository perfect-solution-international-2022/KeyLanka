"use client";

import { Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatOrderNumber } from "@/lib/order-number";

export interface PosReceiptOrder {
  id: number;
  createdAt: string;
  paymentMethod: string;
  paymentBreakdown?: { method: string; amount: number }[] | null;
  total: string;
  discount?: string;
  amountTendered?: string | null;
  changeAmount?: string | null;
  notes?: string | null;
  shippingName: string;
  shippingPhone: string;
  items: {
    id: number;
    name: string;
    sku: string | null;
    variantDetails: string | null;
    price: string;
    quantity: number;
    warrantyName: string | null;
    warrantyPrice: string;
  }[];
}

export function printPosReceipt() {
  document.body.classList.add("pos-print-mode");
  window.print();
  setTimeout(() => {
    document.body.classList.remove("pos-print-mode");
  }, 300);
}

export function PosReceiptModal({
  order,
  title = "Sale Completed",
  closeLabel = "New Sale",
  onClose,
}: {
  order: PosReceiptOrder;
  title?: string;
  closeLabel?: string;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold">{title}</h3>
          <button type="button" onClick={onClose} aria-label="Close receipt">
            <X className="h-4 w-4 text-muted-foreground" />
          </button>
        </div>

        {/* 80mm Receipt Preview + Print Target */}
        <div className="max-h-[60vh] overflow-y-auto rounded-lg border bg-white p-3 text-black">
          <div
            id="pos-receipt-print"
            className="mx-auto w-full max-w-[72mm] font-mono text-[12px] leading-snug text-black"
          >
            <div className="text-center border-b border-dashed border-black pb-2 mb-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Key Lanka"
                className="mx-auto mb-1.5 h-10 w-auto object-contain grayscale contrast-125"
              />
              <p className="text-[10px]">No. 620, High Level Road,</p>
              <p className="text-[10px]">Wijerama, Nugegoda</p>
              <p className="text-[10px]">Tel: 011 2 812 789 / 076 5 662 666</p>
            </div>

            <div className="border-b border-dashed border-black pb-2 mb-2 text-[11px] space-y-0.5">
              <div className="flex justify-between">
                <span>Receipt:</span>
                <span className="font-bold">{formatOrderNumber(order.id)}</span>
              </div>
              <div className="flex justify-between">
                <span>Date:</span>
                <span>{new Date(order.createdAt).toLocaleString("en-LK")}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer:</span>
                <span>{order.shippingName}</span>
              </div>
              {order.shippingPhone && order.shippingPhone !== "-" && (
                <div className="flex justify-between">
                  <span>Phone:</span>
                  <span>{order.shippingPhone}</span>
                </div>
              )}
            </div>

            <div className="border-b border-dashed border-black pb-2 mb-2">
              <div className="flex justify-between font-bold text-[11px] border-b border-black pb-1 mb-1">
                <span>ITEM</span>
                <span>AMOUNT</span>
              </div>
              <div className="space-y-1.5">
                {order.items.map((item) => {
                  const lineTotal = (Number(item.price) + Number(item.warrantyPrice)) * item.quantity;
                  return (
                    <div key={item.id}>
                      <div className="font-medium">{item.name}</div>
                      {item.variantDetails && (
                        <div className="text-[10px]">{item.variantDetails}</div>
                      )}
                      {item.warrantyName && item.warrantyName !== "No Warranty" && (
                        <div className="text-[10px]">Warranty: {item.warrantyName}</div>
                      )}
                      <div className="flex justify-between text-[11px]">
                        <span>
                          {item.quantity} x {Number(item.price).toFixed(2)}
                        </span>
                        <span className="font-medium">{lineTotal.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1 text-[11px] border-b border-dashed border-black pb-2 mb-2">
              {Number(order.discount ?? 0) > 0 && (
                <div className="flex justify-between">
                  <span>Discount:</span>
                  <span>-{Number(order.discount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold">
                <span>TOTAL:</span>
                <span>Rs. {Number(order.total).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>Payment:</span>
                <span className="uppercase">{order.paymentMethod.replace("_", " ")}</span>
              </div>
              {Array.isArray(order.paymentBreakdown) &&
                order.paymentBreakdown.map((part, idx) => (
                  <div key={idx} className="flex justify-between pl-2 text-[10px]">
                    <span className="capitalize">{part.method.replace("_", " ")}:</span>
                    <span>Rs. {Number(part.amount).toFixed(2)}</span>
                  </div>
                ))}
              {order.amountTendered != null && (
                <div className="flex justify-between">
                  <span>Tendered:</span>
                  <span>Rs. {Number(order.amountTendered).toFixed(2)}</span>
                </div>
              )}
              {order.changeAmount != null && (
                <div className="flex justify-between font-bold">
                  <span>Change:</span>
                  <span>Rs. {Number(order.changeAmount).toFixed(2)}</span>
                </div>
              )}
            </div>

            {order.notes && (
              <div className="text-[10px] border-b border-dashed border-black pb-2 mb-2">
                Note: {order.notes}
              </div>
            )}

            <div className="text-center text-[10px] pt-1">
              <p className="font-bold">Thank you for your business!</p>
              <p>www.keylanka.lk</p>
            </div>
          </div>
        </div>

        <div className="flex gap-2">
          <Button type="button" className="flex-1 gap-2" onClick={printPosReceipt}>
            <Printer className="h-4 w-4" />
            Print 80mm Receipt
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {closeLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
