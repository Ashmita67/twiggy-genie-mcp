import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createEvalUserWithToken } from "@/lib/auth";

const evalTokenRequestSchema = z.object({
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string()).default([]),
  city: z.string().trim().min(1),
  budget: z.number().nonnegative(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = evalTokenRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid request payload",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  try {
    const { token } = await createEvalUserWithToken(parsed.data);
    return NextResponse.json({ token }, { status: 200 });
  } catch (err) {
    console.error("Failed to create eval token:", err);
    return NextResponse.json(
      { error: "Failed to create eval token" },
      { status: 500 }
    );
  }
}
