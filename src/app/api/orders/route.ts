import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyRequestAuth } from "@/lib/auth";
import { listOrders, placeOrder, previewOrder } from "@/lib/commerce";
import { GuardrailError } from "@/lib/guardrails";
import { getUserOrderMemory } from "@/lib/preferences";

const previewSchema = z.object({
  action: z.literal("preview"),
  userLat: z.number().optional(),
  userLng: z.number().optional(),
});

const placeSchema = z.object({
  action: z.literal("place").optional(),
  confirmation_id: z.string().optional(),
  acknowledge_high_value: z.boolean().optional(),
  deliveryAddress: z.string().optional(),
  userLat: z.number().optional(),
  userLng: z.number().optional(),
});

function handleError(err: unknown) {
  if (err instanceof GuardrailError) {
    return NextResponse.json(
      { error: err.message, code: err.code, details: err.details },
      { status: err.statusCode }
    );
  }
  console.error("API error:", err);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

export async function GET(request: NextRequest) {
  const auth = await verifyRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const orderList = await listOrders(auth.user);
    const usualOrder = auth.user.isEval
      ? null
      : await getUserOrderMemory(auth.user.id).catch(() => null);
    return NextResponse.json({ orders: orderList, usualOrder });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await verifyRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  try {
    const isPreview =
      request.nextUrl.searchParams.get("preview") === "true" ||
      (typeof body === "object" &&
        body !== null &&
        "action" in body &&
        (body as { action?: unknown }).action === "preview");

    if (isPreview) {
      const parsed = previewSchema.safeParse(
        typeof body === "object" && body !== null
          ? { ...body, action: "preview" }
          : { action: "preview" }
      );
      if (!parsed.success) {
        return NextResponse.json(
          { error: "Invalid preview payload" },
          { status: 400 }
        );
      }
      const preview = await previewOrder(auth.user, {
        userLat: parsed.data.userLat,
        userLng: parsed.data.userLng,
      });
      return NextResponse.json(preview);
    }

    const parsed = placeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid order payload", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const order = await placeOrder(auth.user, {
      confirmationId: parsed.data.confirmation_id,
      acknowledgeHighValue: parsed.data.acknowledge_high_value,
      deliveryAddress: parsed.data.deliveryAddress,
      userLat: parsed.data.userLat,
      userLng: parsed.data.userLng,
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}
