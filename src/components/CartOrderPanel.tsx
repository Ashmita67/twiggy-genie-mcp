"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChefHat,
  Clock,
  Loader2,
  PackageCheck,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";
import {
  ORDER_LIFECYCLE,
  type CartData,
  type OrderLifecycleStep,
  type OrderTrackData,
  type PreviewState,
} from "@/components/types";

interface CartOrderPanelProps {
  hasSession: boolean;
  cart: CartData | null;
  cartLoading: boolean;
  cartError: string | null;
  onRefreshCart: () => void;
  preview: PreviewState | null;
  order: OrderTrackData | null;
  orderLoading: boolean;
  orderError: string | null;
  onCancelOrder: (orderId: string) => Promise<void>;
  isCancelling: boolean;
  onQuickPrompt: (prompt: string) => void;
  isChatStreaming: boolean;
}

const STEP_LABELS: Record<OrderLifecycleStep, { label: string; short: string }> = {
  PLACED: { label: "Placed", short: "PLACED" },
  ACCEPTED: { label: "Accepted", short: "ACCEPTED" },
  PREPARING: { label: "Preparing", short: "PREPARING" },
  OUT_FOR_DELIVERY: { label: "Out for Delivery", short: "OUT" },
  DELIVERED: { label: "Delivered", short: "DONE" },
};

function stepIcon(step: OrderLifecycleStep) {
  switch (step) {
    case "PLACED":
      return ShoppingBag;
    case "ACCEPTED":
      return CheckCircle2;
    case "PREPARING":
      return ChefHat;
    case "OUT_FOR_DELIVERY":
      return Truck;
    case "DELIVERED":
      return PackageCheck;
  }
}

function formatExpiry(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function CartOrderPanel({
  hasSession,
  cart,
  cartLoading,
  cartError,
  onRefreshCart,
  preview,
  order,
  orderLoading,
  orderError,
  onCancelOrder,
  isCancelling,
  onQuickPrompt,
  isChatStreaming,
}: CartOrderPanelProps) {
  const [highValueChecked, setHighValueChecked] = useState(false);

  const items = cart?.items ?? [];
  const hasCartItems = items.length > 0;
  const canCancelOrder =
    order &&
    order.simulatedStatus !== "OUT_FOR_DELIVERY" &&
    order.simulatedStatus !== "DELIVERED" &&
    order.simulatedStatus !== "CANCELLED";

  const activeStepIndex =
    order && order.simulatedStatus !== "CANCELLED"
      ? ORDER_LIFECYCLE.indexOf(order.simulatedStatus)
      : -1;

  const handleConfirmOrder = () => {
    if (!preview) return;
    if (preview.requiresHighValueAck) {
      onQuickPrompt(
        `Yes, I confirm placing this high-value order (> ₹2,000) with confirmation_id ${preview.confirmationId} and acknowledge_high_value: true.`
      );
      setHighValueChecked(false);
    } else {
      onQuickPrompt(
        `Yes, please place the order using confirmation_id ${preview.confirmationId}.`
      );
    }
  };

  return (
    <aside
      aria-label="Live Cart and Order Tracker"
      className="flex flex-col gap-4 lg:h-[calc(100vh-110px)] lg:overflow-y-auto lg:pr-1"
    >
      {/* Live Cart Card */}
      <div className="rounded-2xl border border-stone-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-stone-100 bg-[#FFFDF9] px-4 py-3 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-stone-900">Live Cart</h2>
              <p className="text-[11px] text-stone-500">
                Synced from <code className="font-mono">GET /api/cart</code>
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!hasSession || cartLoading}
            onClick={onRefreshCart}
            title="Refresh cart"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:border-orange-300 hover:text-orange-700 disabled:opacity-40"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${cartLoading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="p-4">
          {!hasSession ? (
            <p className="py-6 text-center text-xs text-stone-400">
              Start a session to inspect your isolated cart.
            </p>
          ) : cartError ? (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {cartError}
            </div>
          ) : !hasCartItems ? (
            <div className="flex flex-col items-center justify-center py-7 text-center">
              <ShoppingBag
                className="mb-2 h-8 w-8 text-stone-300"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-stone-600">
                Your cart is empty
              </p>
              <p className="mt-0.5 text-xs text-stone-400">
                Ask Genie to find dishes and add them here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart?.restaurant && (
                <div className="flex items-start justify-between gap-2 rounded-xl border border-stone-100 bg-[#FAF7F2] px-3 py-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Store
                        className="h-3.5 w-3.5 shrink-0 text-orange-600"
                        aria-hidden="true"
                      />
                      <span className="truncate text-sm font-semibold text-stone-900">
                        {cart.restaurant.name}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-stone-500">
                      {cart.restaurant.cuisine} • {cart.restaurant.city}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        cart.restaurant.isOpen
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-red-100 text-red-800"
                      }`}
                    >
                      {cart.restaurant.isOpen ? "OPEN" : "CLOSED"}
                    </span>
                    {cart.etaMinutes > 0 && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-stone-200/70 px-2 py-0.5 text-[10px] font-medium text-stone-700">
                        <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                        {cart.etaMinutes}m
                      </span>
                    )}
                  </div>
                </div>
              )}

              <ul className="divide-y divide-stone-100">
                {items.map((item) => (
                  <li
                    key={item.dishId}
                    className="flex items-start justify-between gap-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                            item.vegType === "veg"
                              ? "bg-emerald-600"
                              : item.vegType === "egg"
                                ? "bg-amber-500"
                                : "bg-rose-600"
                          }`}
                          title={item.jainFriendly ? "Jain-friendly" : item.vegType}
                        />
                        <span className="truncate text-sm font-medium text-stone-900">
                          {item.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-stone-500">
                        <span>
                          ₹{item.unitPrice} × {item.quantity}
                        </span>
                        {item.jainFriendly && (
                          <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700">
                            Jain
                          </span>
                        )}
                        {item.notes && (
                          <span className="italic text-stone-400">
                            “{item.notes}”
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-sm font-semibold text-stone-900">
                      ₹{item.lineTotal}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-1.5 rounded-xl bg-stone-50 p-3 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal</span>
                  <span>₹{cart?.subtotal ?? 0}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Delivery fee</span>
                  <span>₹{cart?.deliveryFee ?? 0}</span>
                </div>
                <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold text-stone-900">
                  <span>Total</span>
                  <span>₹{cart?.totalAmount ?? 0}</span>
                </div>
              </div>

              {cart?.requiresHighValueAck && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span>
                    High-value order (&gt; ₹2,000). Explicit approval is required
                    after preview before placing this order.
                  </span>
                </div>
              )}

              {!preview && (
                <button
                  type="button"
                  disabled={isChatStreaming}
                  onClick={() => onQuickPrompt("Preview my order")}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Preview Order to Get Confirmation ID
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Preview & Confirm Indicator */}
      {preview && (
        <div className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-orange-50/60 p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-200/80 text-amber-900">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-amber-950">
                  Preview &amp; Confirm Ready
                </h3>
                <p className="text-[11px] text-amber-800">
                  Single-use token
                  {formatExpiry(preview.expiresAt)
                    ? ` • expires ${formatExpiry(preview.expiresAt)}`
                    : " • 10-min TTL"}
                </p>
              </div>
            </div>
            {preview.totalAmount !== undefined && (
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-stone-900 shadow-xs ring-1 ring-amber-200">
                ₹{preview.totalAmount}
              </span>
            )}
          </div>

          <div className="mt-2.5 rounded-lg bg-white/80 px-2.5 py-1.5 font-mono text-[11px] text-stone-700 ring-1 ring-amber-200/70">
            confirmation_id:{" "}
            <span className="font-semibold text-stone-900 break-all">
              {preview.confirmationId}
            </span>
          </div>

          {preview.requiresHighValueAck && (
            <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-lg border border-amber-300 bg-white/80 p-2.5 text-xs text-amber-950">
              <input
                type="checkbox"
                checked={highValueChecked}
                onChange={(e) => setHighValueChecked(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 rounded accent-orange-600"
              />
              <span>
                I explicitly approve placing this high-value order exceeding ₹2,000.
              </span>
            </label>
          )}

          <button
            type="button"
            disabled={
              isChatStreaming ||
              (preview.requiresHighValueAck && !highValueChecked)
            }
            onClick={handleConfirmOrder}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            Confirm &amp; Place Order
          </button>
        </div>
      )}

      {/* Live Order Tracker */}
      <div className="rounded-2xl border border-stone-200/90 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-stone-100 bg-[#FFFDF9] px-4 py-3 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-100 text-orange-700">
              <Truck className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-stone-900">
                Order Tracker
              </h2>
              <p className="text-[11px] text-stone-500">
                {order &&
                order.simulatedStatus !== "DELIVERED" &&
                order.simulatedStatus !== "CANCELLED"
                  ? "Polling live every 5s"
                  : "Live order progress"}
              </p>
            </div>
          </div>

          {order && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                order.simulatedStatus === "CANCELLED"
                  ? "bg-red-100 text-red-800"
                  : order.simulatedStatus === "DELIVERED"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-orange-100 text-orange-800"
              }`}
            >
              {order.simulatedStatus.replaceAll("_", " ")}
            </span>
          )}
        </div>

        <div className="p-4">
          {orderError && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {orderError}
            </div>
          )}

          {orderLoading && !order ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin text-orange-500" />
              Loading order status…
            </div>
          ) : !order ? (
            <div className="flex flex-col items-center justify-center py-7 text-center">
              <Truck
                className="mb-2 h-8 w-8 text-stone-300"
                aria-hidden="true"
              />
              <p className="text-sm font-medium text-stone-600">
                No active order
              </p>
              <p className="mt-0.5 text-xs text-stone-400">
                Placed orders will appear here and auto-update every 5 seconds.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-stone-900">
                    {order.restaurant?.name ?? "Order"}
                  </p>
                  <p className="font-mono text-[10.5px] text-stone-400 truncate">
                    #{order.id.slice(0, 8)}
                  </p>
                </div>
                {order.simulatedStatus !== "CANCELLED" &&
                  order.simulatedStatus !== "DELIVERED" && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      ETA {order.remainingEtaMinutes} min
                    </span>
                  )}
              </div>

              {order.simulatedStatus === "CANCELLED" ? (
                <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800">
                  <Ban className="h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                  <span>This order has been cancelled.</span>
                </div>
              ) : (
                <ol className="space-y-2.5" aria-label="Order status lifecycle">
                  {ORDER_LIFECYCLE.map((step, index) => {
                    const completed = activeStepIndex >= index;
                    const current = activeStepIndex === index;
                    const Icon = stepIcon(step);
                    return (
                      <li key={step} className="flex items-center gap-3">
                        <span
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs transition ${
                            current
                              ? "border-orange-500 bg-orange-500 text-white shadow-sm ring-4 ring-orange-100"
                              : completed
                                ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                                : "border-stone-200 bg-stone-50 text-stone-400"
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span
                            className={`text-xs font-medium ${
                              current
                                ? "font-bold text-stone-900"
                                : completed
                                  ? "text-emerald-800"
                                  : "text-stone-400"
                            }`}
                          >
                            {STEP_LABELS[step].label}
                          </span>
                          <span className="font-mono text-[10px] text-stone-400">
                            {current ? "ACTIVE" : completed ? "DONE" : ""}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              {order.items.length > 0 && (
                <div className="rounded-xl bg-stone-50 p-3 text-xs">
                  <ul className="space-y-1 text-stone-700">
                    {order.items.map((item, idx) => (
                      <li
                        key={item.id ?? `${item.dishId}-${idx}`}
                        className="flex justify-between gap-2"
                      >
                        <span className="truncate">
                          {item.quantity}× {item.dishName}
                        </span>
                        <span className="shrink-0 font-medium">
                          ₹{item.unitPrice * item.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 flex justify-between border-t border-stone-200 pt-1.5 font-bold text-stone-900">
                    <span>Total Paid</span>
                    <span>₹{order.totalAmount}</span>
                  </div>
                </div>
              )}

              {canCancelOrder && (
                <button
                  type="button"
                  disabled={isCancelling}
                  onClick={() => onCancelOrder(order.id)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-3.5 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isCancelling ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      Cancelling…
                    </>
                  ) : (
                    <>
                      <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                      Cancel Order
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
