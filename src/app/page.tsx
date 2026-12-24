"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare, ShoppingBag } from "lucide-react";
import { CartOrderPanel } from "@/components/CartOrderPanel";
import { ChatPanel } from "@/components/ChatPanel";
import { ProfileBar } from "@/components/ProfileBar";
import type {
  CartData,
  ChatMessage,
  GenieSession,
  OrderTrackData,
  PreviewState,
  ToolTrace,
  UserProfile,
} from "@/components/types";

const SESSION_STORAGE_KEY = "twiggy_genie_session_v1";
const ORDER_STORAGE_KEY = "twiggy_genie_active_order_v1";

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

export default function HomePage() {
  const [session, setSession] = useState<GenieSession | null>(null);
  const [isCreatingSession, setIsCreatingSession] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const [cart, setCart] = useState<CartData | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);

  const [preview, setPreview] = useState<PreviewState | null>(null);

  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderTrackData | null>(null);
  const [orderLoading, setOrderLoading] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const [mobileTab, setMobileTab] = useState<"chat" | "cart">("chat");

  // Restore saved session on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as GenieSession;
        if (parsed?.token && parsed?.profile?.city) {
          setSession(parsed);
        }
      }
      const savedOrderId = window.localStorage.getItem(ORDER_STORAGE_KEY);
      if (savedOrderId) {
        setActiveOrderId(savedOrderId);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const fetchCart = useCallback(async (token: string) => {
    setCartLoading(true);
    setCartError(null);
    try {
      const res = await fetch("/api/cart", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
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
  }, []);

  const fetchOrderTrack = useCallback(
    async (token: string, orderId: string, silent = false) => {
      if (!silent) setOrderLoading(true);
      setOrderError(null);
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/track`,
          {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store",
          }
        );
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
    []
  );

  // Sync cart whenever session changes
  useEffect(() => {
    if (!session?.token) return;
    void fetchCart(session.token);
  }, [session?.token, fetchCart]);

  // Poll active order every 5 seconds while in progress
  useEffect(() => {
    if (!session?.token || !activeOrderId) return;

    void fetchOrderTrack(session.token, activeOrderId, false);

    const terminal =
      order?.id === activeOrderId &&
      (order.simulatedStatus === "DELIVERED" ||
        order.simulatedStatus === "CANCELLED");

    if (terminal) return;

    const timer = window.setInterval(() => {
      void fetchOrderTrack(session.token, activeOrderId, true);
    }, 5000);

    return () => window.clearInterval(timer);
  }, [
    session?.token,
    activeOrderId,
    order?.id,
    order?.simulatedStatus,
    fetchOrderTrack,
  ]);

  const handleResetSession = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setSession(null);
    setSessionError(null);
    setMessages([]);
    setCart(null);
    setCartError(null);
    setPreview(null);
    setActiveOrderId(null);
    setOrder(null);
    setOrderError(null);
    try {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.localStorage.removeItem(ORDER_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleStartSession = useCallback(
    async (profile: UserProfile) => {
      setIsCreatingSession(true);
      setSessionError(null);
      try {
        const res = await fetch("/api/eval/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(profile),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as {
            message?: string;
            error?: string;
          };
          throw new Error(
            errBody.message || errBody.error || `HTTP ${res.status}`
          );
        }
        const data = (await res.json()) as { token?: string };
        if (!data.token) {
          throw new Error("Server did not return a Bearer token.");
        }

        handleResetSession();
        const nextSession: GenieSession = {
          token: data.token,
          profile,
          createdAt: new Date().toISOString(),
        };
        setSession(nextSession);
        try {
          window.localStorage.setItem(
            SESSION_STORAGE_KEY,
            JSON.stringify(nextSession)
          );
        } catch {
          // Ignore storage errors
        }
      } catch (err) {
        setSessionError(
          err instanceof Error ? err.message : "Failed to create session."
        );
      } finally {
        setIsCreatingSession(false);
      }
    },
    [handleResetSession]
  );

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!session?.token || isStreaming) return;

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
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.token}`,
          },
          body: JSON.stringify({ messages: historyPayload }),
          signal: controller.signal,
        });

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
                  try {
                    window.localStorage.setItem(ORDER_STORAGE_KEY, newOrderId);
                  } catch {
                    // Ignore storage errors
                  }
                  void fetchOrderTrack(session.token, newOrderId, false);
                }
              }

              if (
                !isError &&
                (toolName === "track_order" || toolName === "cancel_order")
              ) {
                const trackedId = parseOrderIdFromResult(event.result);
                if (trackedId) {
                  setActiveOrderId(trackedId);
                  void fetchOrderTrack(session.token, trackedId, false);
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
          void fetchCart(session.token);
        }
      }
    },
    [session?.token, isStreaming, messages, fetchCart, fetchOrderTrack]
  );

  const handleStopStreaming = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleCancelOrder = useCallback(
    async (orderId: string) => {
      if (!session?.token || isCancelling) return;
      setIsCancelling(true);
      setOrderError(null);
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderId)}/cancel`,
          {
            method: "POST",
            headers: { Authorization: `Bearer ${session.token}` },
          }
        );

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

        await fetchOrderTrack(session.token, orderId, false);
      } catch (err) {
        setOrderError(
          err instanceof Error ? err.message : "Could not cancel order."
        );
      } finally {
        setIsCancelling(false);
      }
    },
    [session?.token, isCancelling, handleSendMessage, fetchOrderTrack]
  );

  const cartCount = cart?.items?.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-stone-900">
      <ProfileBar
        session={session}
        onStartSession={handleStartSession}
        onResetSession={handleResetSession}
        isCreating={isCreatingSession}
        error={sessionError}
      />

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
            <ChatPanel
              profile={session?.profile ?? null}
              messages={messages}
              isStreaming={isStreaming}
              onSend={(text) => {
                setMobileTab("chat");
                void handleSendMessage(text);
              }}
              onStop={handleStopStreaming}
            />
          </div>

          <div className={mobileTab === "cart" ? "block" : "hidden lg:block"}>
            <CartOrderPanel
              hasSession={Boolean(session?.token)}
              cart={cart}
              cartLoading={cartLoading}
              cartError={cartError}
              onRefreshCart={() => {
                if (session?.token) void fetchCart(session.token);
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
