import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  createTokenForUser,
  hashPassword,
  normalizeAllergens,
  normalizeDiet,
  setSessionCookie,
  toSafeUser,
} from "@/lib/auth";

const DEMO_EMAIL = "demo@twiggygenie.local";

const dietInputSchema = z.enum(["veg", "nonveg", "non-veg", "jain", "eggetarian"]);

const demoPrefsSchema = z.object({
  city: z.string().trim().min(1).max(120).optional(),
  diet: dietInputSchema.optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.coerce.number().int().min(0).max(100000).optional(),
});

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  return e.code === "23505" || e.cause?.code === "23505";
}

export async function POST(request: NextRequest) {
  let rawBody: unknown = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = demoPrefsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid demo preferences",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const city = parsed.data.city || "Bengaluru";
  const diet = parsed.data.diet ? normalizeDiet(parsed.data.diet) : "veg";
  const allergens = parsed.data.allergens
    ? normalizeAllergens(parsed.data.allergens)
    : [];
  const budget = parsed.data.budget ?? 800;

  try {
    let [demoUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, DEMO_EMAIL))
      .limit(1);

    if (!demoUser) {
      try {
        const [created] = await db
          .insert(users)
          .values({
            email: DEMO_EMAIL,
            passwordHash: hashPassword(crypto.randomBytes(24).toString("hex")),
            name: "Demo Diner",
            address: `12th Main, ${city}`,
            city,
            diet,
            allergens,
            budget,
            isEval: false,
          })
          .returning();
        demoUser = created;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        const [raced] = await db
          .select()
          .from(users)
          .where(eq(users.email, DEMO_EMAIL))
          .limit(1);
        demoUser = raced;
      }
    } else {
      const [updated] = await db
        .update(users)
        .set({
          city,
          diet,
          allergens,
          budget,
        })
        .where(eq(users.id, demoUser.id))
        .returning();
      if (updated) demoUser = updated;
    }

    if (!demoUser) {
      return NextResponse.json(
        { error: "Could not initialize demo account." },
        { status: 500 }
      );
    }

    const rawToken = await createTokenForUser(demoUser.id, {
      ttlSeconds: 60 * 60 * 24 * 7,
    });

    const response = NextResponse.json(
      { user: toSafeUser(demoUser) },
      { status: 200 }
    );
    setSessionCookie(response, rawToken, 60 * 60 * 24 * 7);
    return response;
  } catch (err) {
    console.error("Demo login error:", err);
    return NextResponse.json(
      { error: "Failed to start demo session." },
      { status: 500 }
    );
  }
}
