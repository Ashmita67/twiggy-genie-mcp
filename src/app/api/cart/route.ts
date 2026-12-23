import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyBearerToken } from "@/lib/auth";
import {
  addToCart,
  removeCartItem,
  updateCartItem,
  viewCart,
} from "@/lib/commerce";
import { GuardrailError } from "@/lib/guardrails";

const addItemSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().positive().default(1),
  notes: z.string().nullable().optional(),
});

const updateItemSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().min(0),
  notes: z.string().nullable().optional(),
});

const removeItemSchema = z.object({
  dishId: z.string().min(1),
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
  const auth = await verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const cart = await viewCart(auth.user);
    return NextResponse.json(cart);
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(request: NextRequest) {
  const auth = await verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = addItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  try {
    const cart = await addToCart(auth.user, parsed.data);
    return NextResponse.json(cart);
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateItemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", details: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  try {
    const cart = await updateCartItem(auth.user, parsed.data);
    return NextResponse.json(cart);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const queryDishId = request.nextUrl.searchParams.get("dishId");
  let dishId = queryDishId;

  if (!dishId) {
    try {
      const body = await request.json();
      const parsed = removeItemSchema.safeParse(body);
      if (parsed.success) dishId = parsed.data.dishId;
    } catch {
      // handled below
    }
  }

  if (!dishId) {
    return NextResponse.json(
      { error: "dishId is required" },
      { status: 400 }
    );
  }

  try {
    const cart = await removeCartItem(auth.user, dishId);
    return NextResponse.json(cart);
  } catch (err) {
    return handleError(err);
  }
}
