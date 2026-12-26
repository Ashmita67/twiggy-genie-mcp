"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CloudSun,
  Flame,
  IndianRupee,
  Loader2,
  LogOut,
  MessageSquare,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  UserCircle2,
} from "lucide-react";
import { CartOrderPanel } from "@/components/CartOrderPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { getLiveContext, type LiveContext } from "@/lib/context";
import {
  ORDER_LIFECYCLE,
  type CartData,
  type ChatMessage,
  type Diet,
  type OrderTrackData,
  type PreviewState,
  type SimulatedOrderStatus,
  type ToolTrace,
  type UserProfile,
} from "@/components/types";

function chatStorageKey(userId: string): string {
  return `twiggy_genie_chat_${userId}`;
}

function orderStatusStorageKey(userId: string): string {
  return `twiggy_genie_announced_status_${userId}`;
}

interface OrderStatusStreamEvent {
  orderId: string;
  status: SimulatedOrderStatus;
  restaurantName: string;
  etaMinutes: number;
  updatedAt: string;
}

function isTerminalOrderStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  const upper = status.toUpperCase();
  return upper === "DELIVERED" || upper === "CANCELLED";
}

function formatOrderStatusMessage(event: OrderStatusStreamEvent): string {
  const shortId = event.orderId.slice(0, 8);
  const restaurant = event.restaurantName || "your restaurant";
  if (event.status === "DELIVERED" || event.status === "CANCELLED") {
    return `Order #${shortId} from ${restaurant} is now ${event.status}`;
  }
  const etaPart =
    event.etaMinutes > 0 ? ` (ETA ~${event.etaMinutes} min)` : "";
  return `Order #${shortId} from ${restaurant} is now ${event.status}${etaPart}`;
}

interface OrdersListResponse {
  orders?: Array<{
    id: string;
    status: string;
    simulatedStatus?: string;
  }>;
  usualOrder?: {
    topDish?: {
      name: string;
      restaurantName: string;
    };
  } | null;
}

interface AuthUser {
  id: string;
  name: string | null;
  email: string | null;
  address: string;
  city: string | null;
  diet: Diet;
  allergens: string[];
  budget: number | null;
}

const DIET_BADGES: Record<Diet, string> = {
  jain: "bg-emerald-100 text-emerald-800 border-emerald-200",
  veg: "bg-green-100 text-green-800 border-green-200",
  eggetarian: "bg-amber-100 text-amber-800 border-amber-200",
  nonveg: "bg-rose-100 text-rose-800 border-rose-200",
};

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function parsePreviewFromResult(result: unknown): PreviewState | null {
  if (!result || typeof result !== "object") return null;
  const r = result as Record<string, unknown>;
  const confirmationId =
    typeof r.confirmation_id === "string"
      ? r.confirmation_id
      : typeof r.confirmationId === "string"
        ? r.confirmationId
        : null;
  if (!confirmationId) return null;

  return {
    confirmationId,
    expiresAt: typeof r.expires_at === "string" ? r.expires_at : undefined,
    requiresHighValueAck: Boolean(
      r.requires_high_value_ack ?? r.requiresHighValueAck
    ),
    highValueThreshold:
      typeof r.high_value_threshold === "number"
        ? r.high_value_threshold
        : undefined,
    totalAmount:
      typeof r.totalAmount === "number" ? r.totalAmount : undefined,
    etaMinutes: typeof r.etaMinutes === "number" ? r.etaMinutes : undefined,
  };
}

function parseOrderIdFromResult(result: unknown): string | null {
  if (!result || typeof result !== "object") return null;
  const r = result as Record<string, unknown>;
  if (typeof r.id === "string" && r.id.length > 0) return r.id;
  if (typeof r.orderId === "string" && r.orderId.length > 0) return r.orderId;
  if (typeof r.order_id === "string" && r.order_id.length > 0) return r.order_id;
  return null;
}

export default function AppWorkspacePage() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatHydratedForUserId, setChatHydratedForUserId] = useState<
    string | null
  >(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [cart, setCart] = useState<CartData | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

  const [preview, setPreview] = useState<PreviewState | null>(null);

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderTrackData | null>(null);
  const [usualOrder, setUsualOrder] = useState<{
    dishName: string;
    restaurantName: string;
  } | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const lastAnnouncedStatusRef = useRef<Record<string, SimulatedOrderStatus>>(
    {}
  );

  const [mobileTab, setMobileTab] = useState<"chat" | "cart">("chat");
  const [liveContext, setLiveContext] = useState<LiveContext | null>(null);

  // Authenticate via HttpOnly session cookie
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/profile", { cache: "no-store" });
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          router.replace("/login");
          return;
        }
        const data = (await res.json()) as { user: AuthUser };
        if (active) {
          setUser(data.user);
        }
      } catch {
        if (active) router.replace("/login");
      } finally {
        if (active) setAuthLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [router]);

  // Load IST time-of-day and weather context for chat pill & suggestions
  useEffect(() => {
    if (!user) return;
    let active = true;
    void getLiveContext(user.city || "Bengaluru").then((ctx) => {
      if (active) setLiveContext(ctx);
    });
    return () => {
      active = false;
    };
  }, [user]);

  // Restore saved chat messages for this user
  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = window.localStorage.getItem(chatStorageKey(user.id));
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed)) {
          setMessages(
            parsed.map((m) => ({
              ...m,
              isStreaming: false,
            }))
          );
        }
      }
      const savedStatuses = window.localStorage.getItem(
        orderStatusStorageKey(user.id)
      );
      if (savedStatuses) {
        const parsedStatuses = JSON.parse(savedStatuses) as Record<
          string,
          SimulatedOrderStatus
        >;
        if (parsedStatuses && typeof parsedStatuses === "object") {
          lastAnnouncedStatusRef.current = parsedStatuses;
        }
      } else {
        lastAnnouncedStatusRef.current = {};
      }
    } catch {
      // Ignore storage errors
    } finally {
      setChatHydratedForUserId(user.id);
    }
  }, [user?.id]);

  // Persist chat messages per user whenever they update
  useEffect(() => {
    if (!user?.id || chatHydratedForUserId !== user.id) return;
    try {
      window.localStorage.setItem(
        chatStorageKey(user.id),
        JSON.stringify(messages)
      );
    } catch {
      // Ignore storage errors
    }
  }, [user?.id, chatHydratedForUserId, messages]);

  const fetchCart = useCallback(async () => {
    setCartLoading(true);
    setCartError(null);
    try {
      const res = await fetch("/api/cart", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/login");
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as {
          message?: string;
          error?: string;
        };
        throw new Error(body.message || body.error || `Failed (${res.status})`);
      }
      const data = (await res.json()) as CartData;
      setCart(data);
      if (!data.items || data.items.length === 0) {
        setPreview(null);
      }
    } catch (err) {
      setCartError(
        err instanceof Error ? err.message : "Could not load cart."
      );
    } finally {
      setCartLoading(false);
    }
  }, [router]);

  const fetchOrderTrack = useCallback(
    async (orderId: string, silent = false) => {
      if (!silent) setOrderLoading(true);
      setOrderError(null);
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/track`,
          { cache: "no-store" }
        );
        if (res.status === 401) {
          router.replace("/login");
          return;
        }
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          throw new Error(
            body.message || body.error || `Track failed (${res.status})`
          );
        }
        const data = (await res.json()) as OrderTrackData;
        setOrder(data);
      } catch (err) {
        setOrderError(
          err instanceof Error ? err.message : "Could not track order."
        );
      } finally {
        if (!silent) setOrderLoading(false);
      }
    },
    [router]
  );

  // Sync cart and active order from Postgres once authenticated
  useEffect(() => {
    if (!user) return;
    void fetchCart();

    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/orders", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as OrdersListResponse;
        if (!active || !Array.isArray(data.orders)) return;

        const latestActive = data.orders.find((o) => {
          const sim = o.simulatedStatus?.toUpperCase();
          const raw = o.status?.toLowerCase();
          return (
            sim !== "DELIVERED" &&
            sim !== "CANCELLED" &&
            raw !== "delivered" &&
            raw !== "cancelled"
          );
        });

        setActiveOrderId(latestActive?.id ?? null);
        if (!latestActive) {
          setOrder(null);
        }

        if (data.usualOrder?.topDish?.name) {
          setUsualOrder({
            dishName: data.usualOrder.topDish.name,
            restaurantName: data.usualOrder.topDish.restaurantName,
          });
        } else {
          setUsualOrder(null);
        }
      } catch {
        // Ignore transient order list errors
      }
    })();

    return () => {
      active = false;
    };
  }, [user, fetchCart]);

  // Stream live order status updates via SSE for the active non-terminal order
  const activeOrderIsTerminal =
    order?.id === activeOrderId && isTerminalOrderStatus(order.simulatedStatus);

  useEffect(() => {
    if (!user?.id || !activeOrderId || chatHydratedForUserId !== user.id) {
      return;
    }

    void fetchOrderTrack(activeOrderId, false);

    if (activeOrderIsTerminal) return;

    const eventSource = new EventSource(
      `/api/orders/${encodeURIComponent(activeOrderId)}/stream`
    );

    const handleStatusEvent = (rawEvent: MessageEvent<string>) => {
      let payload: OrderStatusStreamEvent;
      try {
        payload = JSON.parse(rawEvent.data) as OrderStatusStreamEvent;
      } catch {
        return;
      }

      if (!payload?.orderId || !payload?.status) return;

      // Update the right-hand Order Tracker immediately
      setOrder((prev) => {
        if (!prev || prev.id !== payload.orderId) return prev;
        const currentStepIndex =
          payload.status === "CANCELLED"
            ? -1
            : ORDER_LIFECYCLE.indexOf(payload.status);
        return {
          ...prev,
          status:
            payload.status === "CANCELLED"
              ? "cancelled"
              : payload.status.toLowerCase(),
          simulatedStatus: payload.status,
          remainingEtaMinutes: payload.etaMinutes,
          timeline: ORDER_LIFECYCLE.map((step, index) => ({
            step,
            completed: currentStepIndex >= index,
            current: currentStepIndex === index,
          })),
        };
      });

      // Keep full order details (items/restaurant/timestamps) in sync
      void fetchOrderTrack(payload.orderId, true);

      // Append a status transition bubble only if this status wasn't already announced
      const previousStatus = lastAnnouncedStatusRef.current[payload.orderId];
      if (previousStatus !== payload.status) {
        lastAnnouncedStatusRef.current = {
          ...lastAnnouncedStatusRef.current,
          [payload.orderId]: payload.status,
        };
        try {
          window.localStorage.setItem(
            orderStatusStorageKey(user.id),
            JSON.stringify(lastAnnouncedStatusRef.current)
          );
        } catch {
          // Ignore storage errors
        }

        const statusMessage: ChatMessage = {
          id: createId(),
          role: "assistant",
          content: formatOrderStatusMessage(payload),
          traces: [],
        };
        setMessages((prev) => [...prev, statusMessage]);
      }

      if (isTerminalOrderStatus(payload.status)) {
        eventSource.close();
      }
    };

    eventSource.addEventListener("status", handleStatusEvent);

    return () => {
      eventSource.removeEventListener("status", handleStatusEvent);
      eventSource.close();
    };
  }, [
    user?.id,
    activeOrderId,
    chatHydratedForUserId,
    activeOrderIsTerminal,
    fetchOrderTrack,
  ]);

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    abortRef.current?.abort();
    abortRef.current = null;
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Ignore network errors
    } finally {
      router.push("/login");
      router.refresh();
    }
  }, [router]);

  const handleClearChat = useCallback(() => {
    if (!user?.id || isStreaming) return;
    setMessages([]);
    try {
      window.localStorage.removeItem(chatStorageKey(user.id));
    } catch {
      // Ignore storage errors
    }
  }, [user?.id, isStreaming]);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!user || isStreaming) return;

      const userMessage: ChatMessage = {
        id: createId(),
        role: "user",
        content: text,
        traces: [],
      };
      const assistantId = createId();
      const assistantPlaceholder: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: "",
        traces: [],
        isStreaming: true,
      };

      const historyPayload = [...messages, userMessage].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMessage, assistantPlaceholder]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      const updateAssistant = (
        updater: (current: ChatMessage) => ChatMessage
      ) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? updater(m) : m))
        );
      };

      let shouldRefreshCart = false;

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: historyPayload }),
          signal: controller.signal,
        });

        if (res.status === 401) {
          router.replace("/login");
          return;
        }

        if (!res.ok || !res.body) {
          const errBody = (await res.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          throw new Error(
            errBody.message || errBody.error || `Chat failed (${res.status})`
          );
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!line) continue;

            let event: Record<string, unknown>;
            try {
              event = JSON.parse(line.slice(6)) as Record<string, unknown>;
            } catch {
              continue;
            }

            if (event.type === "text-delta" && typeof event.text === "string") {
              updateAssistant((m) => ({
                ...m,
                content: m.content + event.text,
              }));
            } else if (
              event.type === "tool-call" &&
              typeof event.toolCallId === "string" &&
              typeof event.toolName === "string"
            ) {
              const newTrace: ToolTrace = {
                toolCallId: event.toolCallId,
                toolName: event.toolName,
                args: event.args,
                status: "pending",
              };
              updateAssistant((m) => ({
                ...m,
                traces: [...m.traces, newTrace],
              }));
            } else if (
              event.type === "tool-result" &&
              typeof event.toolCallId === "string" &&
              typeof event.toolName === "string"
            ) {
              const isError = event.isError === true;
              const toolName = event.toolName;
              updateAssistant((m) => ({
                ...m,
                traces: m.traces.map((t) =>
                  t.toolCallId === event.toolCallId
                    ? {
                        ...t,
                        status: isError ? "error" : "success",
                        result: event.result,
                        errorCode:
                          typeof event.errorCode === "string"
                            ? event.errorCode
                            : undefined,
                        errorMessage:
                          typeof event.errorMessage === "string"
                            ? event.errorMessage
                            : undefined,
                      }
                    : t
                ),
              }));

              if (
                toolName === "add_to_cart" ||
                toolName === "view_cart" ||
                toolName === "preview_order" ||
                toolName === "place_order"
              ) {
                shouldRefreshCart = true;
              }

              if (!isError && toolName === "add_to_cart") {
                setPreview(null);
              }

              if (!isError && toolName === "preview_order") {
                const parsedPreview = parsePreviewFromResult(event.result);
                if (parsedPreview) {
                  setPreview(parsedPreview);
                }
              }

              if (!isError && toolName === "place_order") {
                const newOrderId = parseOrderIdFromResult(event.result);
                setPreview(null);
                if (newOrderId) {
                  setActiveOrderId(newOrderId);
                  void fetchOrderTrack(newOrderId, false);
                }
              }

              if (
                !isError &&
                (toolName === "track_order" || toolName === "cancel_order")
              ) {
                const trackedId = parseOrderIdFromResult(event.result);
                if (trackedId) {
                  setActiveOrderId(trackedId);
                  void fetchOrderTrack(trackedId, false);
                }
              }
            } else if (
              event.type === "tool-error" &&
              typeof event.toolCallId === "string"
            ) {
              updateAssistant((m) => ({
                ...m,
                traces: m.traces.map((t) =>
                  t.toolCallId === event.toolCallId
                    ? {
                        ...t,
                        status: "error",
                        errorCode: "TOOL_ERROR",
                        errorMessage:
                          typeof event.errorMessage === "string"
                            ? event.errorMessage
                            : "Tool execution error.",
                      }
                    : t
                ),
              }));
            } else if (
              event.type === "error" &&
              typeof event.message === "string"
            ) {
              updateAssistant((m) => ({
                ...m,
                error: event.message as string,
              }));
            }
          }
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          updateAssistant((m) => ({
            ...m,
            error:
              err instanceof Error ? err.message : "Streaming request failed.",
          }));
        }
      } finally {
        updateAssistant((m) => ({ ...m, isStreaming: false }));
        setIsStreaming(false);
        abortRef.current = null;
        if (shouldRefreshCart) {
          void fetchCart();
        }
      }
    },
    [user, isStreaming, messages, router, fetchCart, fetchOrderTrack]
  );

  const handleStopStreaming = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleCancelOrder = useCallback(
    async (orderId: string) => {
      if (!user || isCancelling) return;
      setIsCancelling(true);
      setOrderError(null);
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/cancel`,
          { method: "POST" }
        );

        if (res.status === 401) {
          router.replace("/login");
          return;
        }

        if (res.status === 404 || res.status === 405) {
          setIsCancelling(false);
          setMobileTab("chat");
          void handleSendMessage(`Cancel order ${orderId}`);
          return;
        }

        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          throw new Error(
            body.message || body.error || `Cancel failed (${res.status})`
          );
        }

        await fetchOrderTrack(orderId, false);
      } catch (err) {
        setOrderError(
          err instanceof Error ? err.message : "Could not cancel order."
        );
      } finally {
        setIsCancelling(false);
      }
    },
    [user, isCancelling, router, handleSendMessage, fetchOrderTrack]
  );

  const cartCount = cart?.items?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF7F2] text-sm text-stone-500">
        <Loader2
          className="mr-2 h-4 w-4 animate-spin text-[#E05A2B]"
          aria-hidden="true"
        />
        Loading Twiggy Genie…
      </div>
    );
  }

  if (!user) return null;

  const chatProfile: UserProfile = {
    diet: user.diet,
    allergens: user.allergens,
    city: user.city || "Bengaluru",
    budget: user.budget ?? 800,
  };

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900">
      <header className="sticky top-0 z-20 border-b border-stone-200/80 bg-[#FFFDF9]/95 backdrop-blur-sm">
        <div className="mx-auto max-w-[1600px] px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#E85D2A] to-[#C84317] text-white shadow-sm">
                <Flame className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h1 className="text-base font-bold tracking-tight text-stone-900">
                    Twiggy Genie
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-orange-700 ring-1 ring-orange-200/80">
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    MCP Agent
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  Guardrail-enforced food ordering over Streamable HTTP MCP
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5 rounded-full border border-stone-200 bg-stone-50/90 px-3 py-1.5 text-xs text-stone-700">
                <span className="font-medium text-stone-900">
                  {user.name || user.email || "Guest"}
                </span>
                <span className="text-stone-300">•</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                    DIET_BADGES[user.diet]
                  }`}
                >
                  {user.diet === "nonveg" ? "Non-Veg" : user.diet}
                </span>
                <span className="text-stone-300">•</span>
                <span className="inline-flex items-center gap-0.5 font-medium">
                  <IndianRupee
                    className="h-3 w-3 text-stone-500"
                    aria-hidden="true"
                  />
                  {user.budget ?? 800}
                </span>
                {user.allergens.length > 0 && (
                  <>
                    <span className="text-stone-300">•</span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700 ring-1 ring-red-200/80">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      No {user.allergens.join(", ")}
                    </span>
                  </>
                )}
              </div>

              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-800"
              >
                <UserCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Profile
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center gap-1.5 rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-600 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Log Out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] px-4 py-4 sm:px-6">
        {/* Mobile Tab Switcher */}
        <div className="mb-3 grid grid-cols-2 gap-1.5 rounded-xl border border-stone-200 bg-white p-1 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileTab("chat")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              mobileTab === "chat"
                ? "bg-[#E05A2B] text-white shadow-xs"
                : "text-stone-600 hover:bg-stone-50"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Genie Chat
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("cart")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
              mobileTab === "cart"
                ? "bg-[#E05A2B] text-white shadow-xs"
                : "text-stone-600 hover:bg-stone-50"
            }`}
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            Cart &amp; Order
            {cartCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                  mobileTab === "cart"
                    ? "bg-white text-orange-700"
                    : "bg-orange-100 text-orange-800"
                }`}
              >
                {cartCount}
              </span>
            )}
          </button>
        </div>

        {/* Split-Screen Desktop Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
          <div className={mobileTab === "chat" ? "block" : "hidden lg:block"}>
            {liveContext && (
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-[#FFFDF9] px-3 py-1.5 text-xs text-stone-700 shadow-2xs">
                <div className="inline-flex items-center gap-1.5">
                  <CloudSun
                    className="h-3.5 w-3.5 text-[#E05A2B]"
                    aria-hidden="true"
                  />
                  <span className="font-medium capitalize">
                    {liveContext.tempC !== null && liveContext.weatherCondition
                      ? `${liveContext.tempC}°C • ${liveContext.weatherCondition} • ${liveContext.timeOfDay}`
                      : `${liveContext.timeOfDay} • ${liveContext.istTime}`}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isStreaming}
                  onClick={() => {
                    setMobileTab("chat");
                    void handleSendMessage("Suggest something for right now");
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-medium text-orange-800 transition hover:border-orange-300 hover:bg-orange-100 disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  Suggest something for right now
                </button>
              </div>
            )}
            <ChatPanel
              profile={chatProfile}
              messages={messages}
              isStreaming={isStreaming}
              onSend={(text) => {
                setMobileTab("chat");
                void handleSendMessage(text);
              }}
              onStop={handleStopStreaming}
              onClearChat={handleClearChat}
              usualOrder={usualOrder}
            />
          </div>

          <div className={mobileTab === "cart" ? "block" : "hidden lg:block"}>
            <CartOrderPanel
              hasSession={Boolean(user)}
              cart={cart}
              cartLoading={cartLoading}
              cartError={cartError}
              onRefreshCart={() => {
                void fetchCart();
              }}
              preview={preview}
              order={order}
              orderLoading={orderLoading}
              orderError={orderError}
              onCancelOrder={handleCancelOrder}
              isCancelling={isCancelling}
              onQuickPrompt={(prompt) => {
                setMobileTab("chat");
                void handleSendMessage(prompt);
              }}
              isChatStreaming={isStreaming}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
