"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Barcode,
  Banknote,
  CreditCard,
  Landmark,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  UserCheck,
  UserPlus,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/api";
import { formatOrderNumber } from "@/lib/order-number";
import { getUnitPrice, resolvePriceSource } from "@/lib/pricing";

export interface PosWarranty {
  id: number;
  name: string;
  days: number;
  price: string;
}

export interface PosVariant {
  id: number;
  sku: string;
  price: string;
  wholesalePrice: string | null;
  stock: number;
  label: string;
}

export interface PosProduct {
  id: number;
  name: string;
  slug: string;
  sku: string;
  price: string;
  wholesalePrice: string | null;
  wholesaleMinQty: number;
  stock: number;
  allowBackorder: boolean;
  isService: boolean;
  allowNoWarranty: boolean;
  images: string[];
  productType: string | null;
  categoryId: number;
  category: { id: number; name: string };
  brand: { id: number; name: string } | null;
  warranties: PosWarranty[];
  variants: PosVariant[];
}

export interface PosCustomer {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  locksmithStatus: string | null;
}

interface CartLine {
  key: string;
  productId: number;
  variantId: number | null;
  warrantyId: number | null;
  name: string;
  sku: string;
  variantLabel: string | null;
  warrantyName: string;
  warrantyPrice: number;
  quantity: number;
  defaultUnitPrice: number;
  unitPrice: number;
  priceEdited: boolean;
  maxStock: number | null; // null when isService or allowBackorder
  isService: boolean;
  baseProduct: PosProduct;
  baseVariant: PosVariant | null;
}

interface CompletedPosOrder {
  id: number;
  createdAt: string;
  paymentMethod: string;
  paymentBreakdown?: { method: "cash" | "card" | "bank_transfer"; amount: number }[] | null;
  total: string;
  discount: string;
  amountTendered: string | null;
  changeAmount: string | null;
  notes: string | null;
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

function getDefaultLineUnitPrice(product: PosProduct, variant: PosVariant | null, quantity: number) {
  return getUnitPrice(
    resolvePriceSource(
      {
        price: product.price,
        wholesalePrice: product.wholesalePrice,
        wholesaleMinQty: product.wholesaleMinQty,
      },
      variant ? { price: variant.price, wholesalePrice: variant.wholesalePrice } : null
    ),
    quantity
  );
}

export function PosTerminal({
  initialProducts,
  categories,
}: {
  initialProducts: PosProduct[];
  categories: { id: number; name: string }[];
}) {
  const [products, setProducts] = useState<PosProduct[]>(initialProducts);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [cart, setCart] = useState<CartLine[]>([]);

  // Variant / Warranty picker modal state
  const [pickerProduct, setPickerProduct] = useState<PosProduct | null>(null);
  const [pickerVariantId, setPickerVariantId] = useState<number | null>(null);
  const [pickerWarrantyId, setPickerWarrantyId] = useState<number | null>(null);

  // Customer state
  const [selectedCustomer, setSelectedCustomer] = useState<PosCustomer | null>(null);
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [walkInEmail, setWalkInEmail] = useState("");
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerResults, setCustomerResults] = useState<PosCustomer[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  // Checkout / Payment state
  const [discountInput, setDiscountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "card" | "bank_transfer" | "split">("cash");
  const [amountTenderedInput, setAmountTenderedInput] = useState("");
  const [splitCashInput, setSplitCashInput] = useState("");
  const [splitCardInput, setSplitCardInput] = useState("");
  const [splitBankInput, setSplitBankInput] = useState("");
  const [notes, setNotes] = useState("");
  const [sendEmailReceipt, setSendEmailReceipt] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Completed Receipt state
  const [completedOrder, setCompletedOrder] = useState<CompletedPosOrder | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchInputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!customerModalOpen) return;
    let active = true;
    setLoadingCustomers(true);
    const timer = setTimeout(() => {
      fetch(`/api/admin/pos/customers?search=${encodeURIComponent(customerSearch.trim())}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((rows) => {
          if (active) setCustomerResults(Array.isArray(rows) ? rows : []);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoadingCustomers(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [customerModalOpen, customerSearch]);

  async function refreshProducts() {
    try {
      const res = await fetch("/api/admin/pos/products");
      if (res.ok) {
        const data = await res.json();
        setProducts(data);
      }
    } catch {
      // Ignore silent refresh error
    }
  }

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter === "services" && !p.isService) return false;
      if (categoryFilter !== "all" && categoryFilter !== "services" && String(p.categoryId) !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) return true;
      return p.variants.some((v) => v.sku.toLowerCase().includes(q) || v.label.toLowerCase().includes(q));
    });
  }, [products, search, categoryFilter]);

  function addLineToCart(product: PosProduct, variant: PosVariant | null, warranty: PosWarranty | null) {
    const availableStock = product.isService || product.allowBackorder ? null : variant ? variant.stock : product.stock;
    if (availableStock !== null && availableStock <= 0) {
      toast.error(`${product.name} is out of stock`);
      return;
    }

    const key = `${product.id}-${variant?.id ?? "base"}-${warranty?.id ?? "none"}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        const nextQty = existing.quantity + 1;
        if (existing.maxStock !== null && nextQty > existing.maxStock) {
          toast.error(`Only ${existing.maxStock} in stock for ${existing.name}`);
          return prev;
        }
        const nextDefault = getDefaultLineUnitPrice(product, variant, nextQty);
        return prev.map((l) =>
          l.key === key
            ? {
                ...l,
                quantity: nextQty,
                defaultUnitPrice: nextDefault,
                unitPrice: l.priceEdited ? l.unitPrice : nextDefault,
              }
            : l
        );
      }

      const defaultUnitPrice = getDefaultLineUnitPrice(product, variant, 1);
      const newLine: CartLine = {
        key,
        productId: product.id,
        variantId: variant?.id ?? null,
        warrantyId: warranty?.id ?? null,
        name: product.name,
        sku: variant?.sku ?? product.sku,
        variantLabel: variant?.label ?? null,
        warrantyName: warranty?.name ?? "No Warranty",
        warrantyPrice: warranty ? Number(warranty.price) : 0,
        quantity: 1,
        defaultUnitPrice,
        unitPrice: defaultUnitPrice,
        priceEdited: false,
        maxStock: availableStock,
        isService: product.isService,
        baseProduct: product,
        baseVariant: variant,
      };
      return [...prev, newLine];
    });
  }

  function handleProductClick(product: PosProduct) {
    const hasVariants = product.variants.length > 0;
    const hasWarranties = product.warranties.length > 0;
    if (hasVariants || hasWarranties) {
      setPickerProduct(product);
      setPickerVariantId(hasVariants ? product.variants[0].id : null);
      setPickerWarrantyId(!product.allowNoWarranty && hasWarranties ? product.warranties[0].id : null);
      return;
    }
    addLineToCart(product, null, null);
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const code = search.trim().toLowerCase();
    if (!code) return;

    // 1. Check exact product SKU match
    for (const p of products) {
      if (p.sku.toLowerCase() === code) {
        e.preventDefault();
        if (p.variants.length > 0 || (p.warranties.length > 0 && !p.allowNoWarranty)) {
          handleProductClick(p);
        } else {
          addLineToCart(p, null, null);
          toast.success(`Added ${p.name}`);
        }
        setSearch("");
        return;
      }
      // 2. Check exact variant SKU match
      const matchedVariant = p.variants.find((v) => v.sku.toLowerCase() === code);
      if (matchedVariant) {
        e.preventDefault();
        if (p.warranties.length > 0 && !p.allowNoWarranty) {
          setPickerProduct(p);
          setPickerVariantId(matchedVariant.id);
          setPickerWarrantyId(p.warranties[0].id);
        } else {
          addLineToCart(p, matchedVariant, null);
          toast.success(`Added ${p.name} (${matchedVariant.label})`);
        }
        setSearch("");
        return;
      }
    }
  }

  function updateQuantity(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.key !== key) return line;
          const nextQty = line.quantity + delta;
          if (nextQty <= 0) return null;
          if (line.maxStock !== null && nextQty > line.maxStock) {
            toast.error(`Only ${line.maxStock} in stock for ${line.name}`);
            return line;
          }
          const nextDefault = getDefaultLineUnitPrice(line.baseProduct, line.baseVariant, nextQty);
          return {
            ...line,
            quantity: nextQty,
            defaultUnitPrice: nextDefault,
            unitPrice: line.priceEdited ? line.unitPrice : nextDefault,
          };
        })
        .filter((l): l is CartLine => l !== null)
    );
  }

  function updateUnitPrice(key: string, rawValue: string) {
    const num = Number(rawValue);
    if (Number.isNaN(num) || num < 0) return;
    setCart((prev) =>
      prev.map((line) =>
        line.key === key
          ? {
              ...line,
              unitPrice: num,
              priceEdited: num !== line.defaultUnitPrice,
            }
          : line
      )
    );
  }

  function resetUnitPrice(key: string) {
    setCart((prev) =>
      prev.map((line) =>
        line.key === key
          ? { ...line, unitPrice: line.defaultUnitPrice, priceEdited: false }
          : line
      )
    );
  }

  function removeLine(key: string) {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }

  const subtotal = useMemo(
    () => cart.reduce((sum, line) => sum + (line.unitPrice + line.warrantyPrice) * line.quantity, 0),
    [cart]
  );

  const discount = Math.min(Math.max(0, Number(discountInput) || 0), subtotal);
  const grandTotal = Math.max(0, subtotal - discount);

  const amountTenderedNum =
    amountTenderedInput.trim() === "" ? grandTotal : Math.max(0, Number(amountTenderedInput) || 0);
  const changeAmount = paymentMethod === "cash" ? Math.max(0, amountTenderedNum - grandTotal) : 0;

  const splitCashNum = Math.max(0, Number(splitCashInput) || 0);
  const splitCardNum = Math.max(0, Number(splitCardInput) || 0);
  const splitBankNum = Math.max(0, Number(splitBankInput) || 0);
  const splitPaidSum = splitCashNum + splitCardNum + splitBankNum;
  const splitRemaining = Math.max(0, grandTotal - splitPaidSum);
  const splitChange = splitCashNum > 0 ? Math.max(0, splitPaidSum - grandTotal) : 0;

  async function handleCheckout() {
    if (cart.length === 0) {
      toast.error("Add at least one item to the cart");
      return;
    }
    if (paymentMethod === "cash" && amountTenderedNum + 0.005 < grandTotal) {
      toast.error("Cash tendered is less than the grand total");
      return;
    }

    let splitPayments: { method: "cash" | "card" | "bank_transfer"; amount: number }[] | undefined;
    if (paymentMethod === "split") {
      splitPayments = [
        ...(splitCashNum > 0 ? [{ method: "cash" as const, amount: splitCashNum }] : []),
        ...(splitCardNum > 0 ? [{ method: "card" as const, amount: splitCardNum }] : []),
        ...(splitBankNum > 0 ? [{ method: "bank_transfer" as const, amount: splitBankNum }] : []),
      ];
      if (splitPayments.length < 2) {
        toast.error("Enter amounts for at least two payment methods for Split Payment");
        return;
      }
      if (splitPaidSum + 0.005 < grandTotal) {
        toast.error(`Remaining balance: ${formatCurrency(splitRemaining)}`);
        return;
      }
      if (splitCashNum === 0 && splitPaidSum - grandTotal > 0.01) {
        toast.error("Non-cash split payments cannot exceed the grand total");
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/pos/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: selectedCustomer?.id ?? null,
          customerName: selectedCustomer ? selectedCustomer.name : walkInName.trim() || "Walk-in Customer",
          customerPhone: selectedCustomer ? selectedCustomer.phone ?? "" : walkInPhone.trim(),
          customerEmail: selectedCustomer ? selectedCustomer.email : walkInEmail.trim(),
          paymentMethod,
          ...(splitPayments ? { payments: splitPayments } : {}),
          discount,
          amountTendered: paymentMethod === "cash" ? amountTenderedNum : null,
          notes: notes.trim() || undefined,
          sendEmailReceipt,
          items: cart.map((line) => ({
            productId: line.productId,
            variantId: line.variantId,
            warrantyId: line.warrantyId,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to complete POS sale");
        return;
      }

      toast.success(`Sale completed: ${formatOrderNumber(data.id)}`);
      setCompletedOrder(data);
      setCart([]);
      setDiscountInput("");
      setAmountTenderedInput("");
      setSplitCashInput("");
      setSplitCardInput("");
      setSplitBankInput("");
      setNotes("");
      setSendEmailReceipt(false);
      setSelectedCustomer(null);
      setWalkInName("");
      setWalkInPhone("");
      setWalkInEmail("");
      await refreshProducts();
    } catch {
      toast.error("Network error while completing sale");
    } finally {
      setSubmitting(false);
    }
  }

  function printThermalReceipt() {
    document.body.classList.add("pos-print-mode");
    window.print();
    setTimeout(() => {
      document.body.classList.remove("pos-print-mode");
    }, 300);
  }

  function startNewSale() {
    setCompletedOrder(null);
    setTimeout(() => searchInputRef.current?.focus(), 50);
  }

  const effectiveEmail = selectedCustomer?.email || walkInEmail.trim();

  return (
    <div className="grid gap-4 lg:grid-cols-12 lg:items-start">
      {/* LEFT PANEL: Search + Catalog */}
      <div className="space-y-4 lg:col-span-7 xl:col-span-8">
        <div className="rounded-xl border bg-card p-3 shadow-xs space-y-3">
          <div className="relative flex items-center gap-2">
            <Search className="absolute left-3 h-4 w-4 text-muted-foreground" />
            <Input
              ref={searchInputRef}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search product name or scan SKU barcode + Enter..."
              className="pl-9 pr-10 h-11 text-base"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-3 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <Barcode className="absolute right-3 h-4 w-4 text-muted-foreground" />
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={categoryFilter === "all" ? "default" : "outline"}
              onClick={() => setCategoryFilter("all")}
            >
              All ({products.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={categoryFilter === "services" ? "default" : "outline"}
              onClick={() => setCategoryFilter("services")}
              className="gap-1.5"
            >
              <Wrench className="h-3.5 w-3.5" />
              Services
            </Button>
            {categories.map((c) => (
              <Button
                key={c.id}
                type="button"
                size="sm"
                variant={categoryFilter === String(c.id) ? "default" : "outline"}
                onClick={() => setCategoryFilter(String(c.id))}
              >
                {c.name}
              </Button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4 max-h-[calc(100vh-230px)] overflow-y-auto pr-1">
          {filteredProducts.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              No POS products match your search.
            </div>
          ) : (
            filteredProducts.map((product) => {
              const totalStock =
                product.variants.length > 0
                  ? product.variants.reduce((s, v) => s + v.stock, 0)
                  : product.stock;
              const outOfStock = !product.isService && !product.allowBackorder && totalStock <= 0;
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => handleProductClick(product)}
                  className={`group flex flex-col justify-between rounded-xl border bg-card p-3 text-left transition hover:border-brand hover:shadow-sm ${
                    outOfStock ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
                  }`}
                >
                  <div className="space-y-2 w-full">
                    <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-muted/40 flex items-center justify-center">
                      {product.images[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={product.images[0]}
                          alt={product.name}
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                      ) : product.isService ? (
                        <Wrench className="h-8 w-8 text-muted-foreground" />
                      ) : (
                        <ShoppingBag className="h-8 w-8 text-muted-foreground" />
                      )}
                      {product.isService && (
                        <Badge className="absolute top-1.5 left-1.5 bg-blue-600 text-white text-[10px]">
                          Service
                        </Badge>
                      )}
                      {product.variants.length > 0 && (
                        <Badge variant="secondary" className="absolute bottom-1.5 right-1.5 text-[10px]">
                          {product.variants.length} options
                        </Badge>
                      )}
                    </div>
                    <div>
                      <p className="line-clamp-2 text-sm font-medium leading-snug">{product.name}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">SKU: {product.sku}</p>
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-1 pt-2 border-t w-full">
                    <span className="text-sm font-bold text-brand">{formatCurrency(product.price)}</span>
                    {product.isService ? (
                      <span className="text-[11px] text-blue-600 font-medium">No stock</span>
                    ) : (
                      <span className={`text-[11px] ${outOfStock ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                        {outOfStock ? "Out" : `Qty: ${totalStock}`}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* RIGHT PANEL: Cart, Customer, Checkout */}
      <div className="rounded-xl border bg-card shadow-xs flex flex-col lg:col-span-5 xl:col-span-4 lg:sticky lg:top-4 max-h-[calc(100vh-90px)]">
        {/* Customer Header */}
        <div className="border-b p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer</span>
            <div className="flex items-center gap-1.5">
              {selectedCustomer && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setSelectedCustomer(null)}
                >
                  Reset Walk-in
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 gap-1 text-xs"
                onClick={() => setCustomerModalOpen(true)}
              >
                {selectedCustomer ? <UserCheck className="h-3.5 w-3.5 text-green-600" /> : <UserPlus className="h-3.5 w-3.5" />}
                {selectedCustomer ? "Change" : "Select Customer"}
              </Button>
            </div>
          </div>

          {selectedCustomer ? (
            <div className="rounded-lg bg-muted/40 px-3 py-2 text-sm flex items-center justify-between">
              <div>
                <p className="font-medium">{selectedCustomer.name}</p>
                <p className="text-xs text-muted-foreground">
                  {selectedCustomer.phone || selectedCustomer.email}
                </p>
              </div>
              {selectedCustomer.locksmithStatus === "approved" && (
                <Badge variant="secondary" className="text-[10px]">Locksmith</Badge>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                placeholder="Walk-in Customer"
                className="h-8 text-xs"
              />
              <Input
                value={walkInPhone}
                onChange={(e) => setWalkInPhone(e.target.value)}
                placeholder="Phone (optional)"
                className="h-8 text-xs"
              />
            </div>
          )}
        </div>

        {/* Cart Items */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 min-h-[180px]">
          {cart.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 text-center text-sm text-muted-foreground">
              <ShoppingBag className="h-8 w-8 mb-2 opacity-40" />
              <p>Cart is empty</p>
              <p className="text-xs">Click a product or scan a barcode</p>
            </div>
          ) : (
            cart.map((line) => (
              <div key={line.key} className="rounded-lg border p-2.5 space-y-2 bg-background">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-tight">{line.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {line.variantLabel ? `${line.variantLabel} • ` : ""}
                      {line.warrantyName !== "No Warranty" ? `${line.warrantyName} • ` : ""}
                      SKU: {line.sku}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeLine(line.key)}
                    className="text-muted-foreground hover:text-destructive shrink-0"
                    aria-label="Remove item"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {/* Editable Unit Price */}
                  <div className="flex items-center gap-1">
                    <span className="text-xs text-muted-foreground">Rs.</span>
                    <Input
                      type="number"
                      min={0}
                      step="1"
                      value={line.unitPrice}
                      onChange={(e) => updateUnitPrice(line.key, e.target.value)}
                      className="h-7 w-24 text-xs px-2 font-medium"
                      title="Edit unit price"
                    />
                    {line.priceEdited && (
                      <button
                        type="button"
                        onClick={() => resetUnitPrice(line.key)}
                        className="text-muted-foreground hover:text-foreground"
                        title={`Reset to default (${formatCurrency(line.defaultUnitPrice)})`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Quantity Controls */}
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => updateQuantity(line.key, -1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-7 text-center text-xs font-semibold">{line.quantity}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => updateQuantity(line.key, 1)}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>

                  <div className="text-right text-sm font-semibold min-w-[82px]">
                    {formatCurrency((line.unitPrice + line.warrantyPrice) * line.quantity)}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Totals + Payment */}
        <div className="border-t p-3 space-y-3 bg-muted/20">
          <div className="space-y-1.5 text-sm">
            <div className="flex justify-between text-muted-foreground">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Discount (Rs.)</span>
              <Input
                type="number"
                min={0}
                step="1"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                placeholder="0"
                className="h-7 w-28 text-right text-xs"
              />
            </div>
            <div className="flex justify-between text-base font-bold pt-1 border-t">
              <span>Grand Total</span>
              <span className="text-brand">{formatCurrency(grandTotal)}</span>
            </div>
          </div>

          {/* Payment Method */}
          <div className="grid grid-cols-4 gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={paymentMethod === "cash" ? "default" : "outline"}
              onClick={() => setPaymentMethod("cash")}
              className="gap-1 text-xs px-2"
            >
              <Banknote className="h-3.5 w-3.5" />
              Cash
            </Button>
            <Button
              type="button"
              size="sm"
              variant={paymentMethod === "card" ? "default" : "outline"}
              onClick={() => setPaymentMethod("card")}
              className="gap-1 text-xs px-2"
            >
              <CreditCard className="h-3.5 w-3.5" />
              Card
            </Button>
            <Button
              type="button"
              size="sm"
              variant={paymentMethod === "bank_transfer" ? "default" : "outline"}
              onClick={() => setPaymentMethod("bank_transfer")}
              className="gap-1 text-xs px-2"
            >
              <Landmark className="h-3.5 w-3.5" />
              Bank
            </Button>
            <Button
              type="button"
              size="sm"
              variant={paymentMethod === "split" ? "default" : "outline"}
              onClick={() => setPaymentMethod("split")}
              className="gap-1 text-xs px-2"
            >
              Split
            </Button>
          </div>

          {paymentMethod === "cash" && (
            <div className="rounded-lg border bg-background p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Cash Tendered (Rs.)</Label>
                <Input
                  type="number"
                  min={0}
                  step="1"
                  value={amountTenderedInput}
                  onChange={(e) => setAmountTenderedInput(e.target.value)}
                  placeholder={String(grandTotal)}
                  className="h-8 w-32 text-right text-sm font-semibold"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => setAmountTenderedInput(String(grandTotal))}
                >
                  Exact
                </Button>
                {[500, 1000, 2000, 5000].map((amt) => (
                  <Button
                    key={amt}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setAmountTenderedInput(String(amt))}
                  >
                    {amt}
                  </Button>
                ))}
              </div>
              <div className="flex justify-between text-xs font-semibold pt-1 border-t">
                <span>Change / Balance</span>
                <span className="text-green-600">{formatCurrency(changeAmount)}</span>
              </div>
            </div>
          )}

          {paymentMethod === "split" && (
            <div className="rounded-lg border bg-background p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Cash (Rs.)</Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-1.5 text-[10px]"
                    onClick={() => setSplitCashInput(String(Math.max(0, grandTotal - splitCardNum - splitBankNum)))}
                  >
                    Fill
                  </Button>
                  <Input
                    type="number"
                    min={0}
                    step="1"
                    value={splitCashInput}
                    onChange={(e) => setSplitCashInput(e.target.value)}
                    placeholder="0"
                    className="h-7 w-28 text-right text-xs font-semibold"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Card (Rs.)</Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-1.5 text-[10px]"
                    onClick={() => setSplitCardInput(String(Math.max(0, grandTotal - splitCashNum - splitBankNum)))}
                  >
                    Fill
                  </Button>
                  <Input
                    type="number"
                    min={0}
                    step="1"
                    value={splitCardInput}
                    onChange={(e) => setSplitCardInput(e.target.value)}
                    placeholder="0"
                    className="h-7 w-28 text-right text-xs font-semibold"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs">Bank Transfer (Rs.)</Label>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-1.5 text-[10px]"
                    onClick={() => setSplitBankInput(String(Math.max(0, grandTotal - splitCashNum - splitCardNum)))}
                  >
                    Fill
                  </Button>
                  <Input
                    type="number"
                    min={0}
                    step="1"
                    value={splitBankInput}
                    onChange={(e) => setSplitBankInput(e.target.value)}
                    placeholder="0"
                    className="h-7 w-28 text-right text-xs font-semibold"
                  />
                </div>
              </div>
              <div className="flex justify-between text-xs font-semibold pt-1 border-t">
                <span>{splitRemaining > 0 ? "Remaining" : "Change"}</span>
                <span className={splitRemaining > 0 ? "text-destructive" : "text-green-600"}>
                  {splitRemaining > 0 ? formatCurrency(splitRemaining) : formatCurrency(splitChange)}
                </span>
              </div>
            </div>
          )}

          {!selectedCustomer && (
            <Input
              value={walkInEmail}
              onChange={(e) => setWalkInEmail(e.target.value)}
              placeholder="Customer email for e-receipt (optional)"
              className="h-8 text-xs"
            />
          )}

          <div className="flex items-center justify-between gap-2">
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Order notes / Vehicle No (optional)"
              className="h-8 text-xs"
            />
          </div>

          {effectiveEmail && (
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={sendEmailReceipt}
                onChange={(e) => setSendEmailReceipt(e.target.checked)}
                className="h-3.5 w-3.5 accent-brand"
              />
              Send Email Receipt to {effectiveEmail}
            </label>
          )}

          <Button
            type="button"
            className="w-full h-11 text-base font-semibold"
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
          >
            {submitting ? "Processing..." : `Complete Sale • ${formatCurrency(grandTotal)}`}
          </Button>
        </div>
      </div>

      {/* VARIANT & WARRANTY PICKER MODAL */}
      {pickerProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-card p-5 shadow-lg space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">{pickerProduct.name}</h3>
                <p className="text-xs text-muted-foreground">Select options to add to cart</p>
              </div>
              <button type="button" onClick={() => setPickerProduct(null)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            {pickerProduct.variants.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs uppercase text-muted-foreground">Variation</Label>
                <div className="grid gap-1.5 max-h-48 overflow-y-auto">
                  {pickerProduct.variants.map((v) => {
                    const disabled = !pickerProduct.isService && !pickerProduct.allowBackorder && v.stock <= 0;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => setPickerVariantId(v.id)}
                        className={`flex items-center justify-between rounded-lg border p-2.5 text-left text-sm ${
                          pickerVariantId === v.id ? "border-brand bg-brand/5 font-medium" : ""
                        } ${disabled ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        <div>
                          <div>{v.label}</div>
                          <div className="text-xs text-muted-foreground">SKU: {v.sku}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-semibold">{formatCurrency(v.price)}</div>
                          {!pickerProduct.isService && (
                            <div className="text-xs text-muted-foreground">Stock: {v.stock}</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {pickerProduct.warranties.length > 0 && (
              <div className="space-y-2">
                <Label className="text-xs uppercase text-muted-foreground">Warranty</Label>
                <div className="grid gap-1.5">
                  {pickerProduct.allowNoWarranty && (
                    <button
                      type="button"
                      onClick={() => setPickerWarrantyId(null)}
                      className={`flex items-center justify-between rounded-lg border p-2 text-sm ${
                        pickerWarrantyId === null ? "border-brand bg-brand/5 font-medium" : ""
                      }`}
                    >
                      <span>No Warranty</span>
                      <span>Free</span>
                    </button>
                  )}
                  {pickerProduct.warranties.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setPickerWarrantyId(w.id)}
                      className={`flex items-center justify-between rounded-lg border p-2 text-sm ${
                        pickerWarrantyId === w.id ? "border-brand bg-brand/5 font-medium" : ""
                      }`}
                    >
                      <span>{w.name}</span>
                      <span>{Number(w.price) > 0 ? `+${formatCurrency(w.price)}` : "Included"}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setPickerProduct(null)}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => {
                  const chosenVariant =
                    pickerProduct.variants.find((v) => v.id === pickerVariantId) ?? null;
                  const chosenWarranty =
                    pickerProduct.warranties.find((w) => w.id === pickerWarrantyId) ?? null;
                  addLineToCart(pickerProduct, chosenVariant, chosenWarranty);
                  setPickerProduct(null);
                }}
              >
                Add to Cart
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER SEARCH MODAL */}
      {customerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border bg-card p-5 shadow-lg space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Select Registered Customer</h3>
              <button type="button" onClick={() => setCustomerModalOpen(false)}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>
            <Input
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search by name, phone, or email..."
              autoFocus
            />
            <div className="max-h-64 overflow-y-auto divide-y rounded-lg border">
              {loadingCustomers ? (
                <p className="p-4 text-center text-xs text-muted-foreground">Searching...</p>
              ) : customerResults.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">No customers found.</p>
              ) : (
                customerResults.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCustomer(c);
                      setCustomerModalOpen(false);
                    }}
                    className="w-full p-3 text-left hover:bg-muted/50 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-sm font-medium">{c.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {c.phone || "No phone"} • {c.email}
                      </p>
                    </div>
                    {c.locksmithStatus === "approved" && (
                      <Badge variant="secondary" className="text-[10px]">Locksmith</Badge>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 80MM THERMAL RECEIPT MODAL */}
      {completedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-xl border bg-card p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Sale Completed</h3>
              <button type="button" onClick={startNewSale}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            </div>

            {/* 80mm Receipt Preview + Print Target */}
            <div className="max-h-[60vh] overflow-y-auto rounded-lg border bg-white p-3 text-black">
              <div id="pos-receipt-print" className="mx-auto w-full max-w-[72mm] font-mono text-[12px] leading-snug text-black">
                <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                  <p className="text-base font-bold tracking-wider">KEY LANKA</p>
                  <p className="text-[10px]">No. 620, High Level Road,</p>
                  <p className="text-[10px]">Wijerama, Nugegoda</p>
                  <p className="text-[10px]">Tel: 011 2 812 789 / 076 5 662 666</p>
                </div>

                <div className="border-b border-dashed border-black pb-2 mb-2 text-[11px] space-y-0.5">
                  <div className="flex justify-between">
                    <span>Receipt:</span>
                    <span className="font-bold">{formatOrderNumber(completedOrder.id)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Date:</span>
                    <span>{new Date(completedOrder.createdAt).toLocaleString("en-LK")}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Customer:</span>
                    <span>{completedOrder.shippingName}</span>
                  </div>
                  {completedOrder.shippingPhone && completedOrder.shippingPhone !== "-" && (
                    <div className="flex justify-between">
                      <span>Phone:</span>
                      <span>{completedOrder.shippingPhone}</span>
                    </div>
                  )}
                </div>

                <div className="border-b border-dashed border-black pb-2 mb-2">
                  <div className="flex justify-between font-bold text-[11px] border-b border-black pb-1 mb-1">
                    <span>ITEM</span>
                    <span>AMOUNT</span>
                  </div>
                  <div className="space-y-1.5">
                    {completedOrder.items.map((item) => {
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
                  {Number(completedOrder.discount) > 0 && (
                    <div className="flex justify-between">
                      <span>Discount:</span>
                      <span>-{Number(completedOrder.discount).toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-sm font-bold">
                    <span>TOTAL:</span>
                    <span>Rs. {Number(completedOrder.total).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Payment:</span>
                    <span className="uppercase">{completedOrder.paymentMethod.replace("_", " ")}</span>
                  </div>
                  {Array.isArray(completedOrder.paymentBreakdown) &&
                    completedOrder.paymentBreakdown.map((part, idx) => (
                      <div key={idx} className="flex justify-between pl-2 text-[10px]">
                        <span className="capitalize">{part.method.replace("_", " ")}:</span>
                        <span>Rs. {Number(part.amount).toFixed(2)}</span>
                      </div>
                    ))}
                  {completedOrder.amountTendered != null && (
                    <div className="flex justify-between">
                      <span>Tendered:</span>
                      <span>Rs. {Number(completedOrder.amountTendered).toFixed(2)}</span>
                    </div>
                  )}
                  {completedOrder.changeAmount != null && (
                    <div className="flex justify-between font-bold">
                      <span>Change:</span>
                      <span>Rs. {Number(completedOrder.changeAmount).toFixed(2)}</span>
                    </div>
                  )}
                </div>

                {completedOrder.notes && (
                  <div className="text-[10px] border-b border-dashed border-black pb-2 mb-2">
                    Note: {completedOrder.notes}
                  </div>
                )}

                <div className="text-center text-[10px] pt-1">
                  <p className="font-bold">Thank you for your business!</p>
                  <p>www.keylanka.lk</p>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button type="button" className="flex-1 gap-2" onClick={printThermalReceipt}>
                <Printer className="h-4 w-4" />
                Print 80mm Receipt
              </Button>
              <Button type="button" variant="outline" onClick={startNewSale}>
                New Sale
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
