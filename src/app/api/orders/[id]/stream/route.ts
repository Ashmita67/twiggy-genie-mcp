import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orders } from "@/db/schema";
import { verifyRequestAuth } from "@/lib/auth";
import { trackOrder, type SimulatedOrderStatus } from "@/lib/commerce";
import { GuardrailError } from "@/lib/guardrails";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const POLL_INTERVAL_MS = 4000;
const HEARTBEAT_INTERVAL_MS = 15000;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isTerminalStatus(status: SimulatedOrderStatus): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}

interface OrderStreamPayload {
  orderId: string;
  status: SimulatedOrderStatus;
  restaurantName: string;
  etaMinutes: number;
  updatedAt: string;
}

function buildPayload(
  tracking: Awaited<ReturnType<typeof trackOrder>>
): OrderStreamPayload {
  return {
    orderId: tracking.id,
    status: tracking.simulatedStatus,
    restaurantName: tracking.restaurant?.name ?? tracking.restaurantId,
    etaMinutes: tracking.remainingEtaMinutes,
    updatedAt: new Date().toISOString(),
  };
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await verifyRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: orderId } = await context.params;

  if (!UUID_REGEX.test(orderId)) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const [existing] = await db
    .select({ id: orders.id, userId: orders.userId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  if (existing.userId !== auth.user.id) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let initialTracking: Awaited<ReturnType<typeof trackOrder>>;
  try {
    initialTracking = await trackOrder(auth.user, orderId);
  } catch (err) {
    if (err instanceof GuardrailError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    console.error("Order stream init error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let polling = false;
      let lastStatus: SimulatedOrderStatus = initialTracking.simulatedStatus;
      let pollTimer: ReturnType<typeof setInterval> | null = null;
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

      const cleanup = () => {
        if (closed) return;
        closed = true;
        if (pollTimer) {
          clearInterval(pollTimer);
          pollTimer = null;
        }
        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        request.signal.removeEventListener("abort", cleanup);
        try {
          controller.close();
        } catch {
          // Stream may already be closed
        }
      };
      cleanupFn = cleanup;

      const sendRaw = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const sendStatus = (payload: OrderStreamPayload) => {
        sendRaw(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);
      };

      if (request.signal.aborted) {
        cleanup();
        return;
      }

      request.signal.addEventListener("abort", cleanup);

      // Immediately push the initial status event
      sendStatus(buildPayload(initialTracking));

      if (isTerminalStatus(initialTracking.simulatedStatus)) {
        cleanup();
        return;
      }

      heartbeatTimer = setInterval(() => {
        sendRaw(": keep-alive\n\n");
      }, HEARTBEAT_INTERVAL_MS);

      pollTimer = setInterval(() => {
        if (closed || polling) return;
        polling = true;
        void (async () => {
          try {
            const latest = await trackOrder(auth.user, orderId);
            if (closed) return;

            if (latest.simulatedStatus !== lastStatus) {
              lastStatus = latest.simulatedStatus;
              sendStatus(buildPayload(latest));
            }

            if (isTerminalStatus(latest.simulatedStatus)) {
              cleanup();
            }
          } catch (err) {
            if (err instanceof GuardrailError && err.statusCode === 404) {
              cleanup();
            } else {
              console.error("Order stream poll error:", err);
            }
          } finally {
            polling = false;
          }
        })();
      }, POLL_INTERVAL_MS);
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
