import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { authTokens, users } from "@/db/schema";
import {
  generateRawToken,
  hashPassword,
  hashToken,
  normalizeAllergens,
  normalizeDiet,
  setSessionCookie,
  toSafeUser,
} from "@/lib/auth";

const dietInputSchema = z.enum(["veg", "nonveg", "non-veg", "jain", "eggetarian"]);

const signupSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().email("Valid email is required").max(254),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  address: z.string().trim().max(500).default(""),
  city: z.string().trim().max(120).optional(),
  diet: dietInputSchema.default("veg"),
  allergens: z.array(z.string()).default([]),
  budget: z.coerce.number().int().min(0).max(100000).default(800),
});

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  return e.code === "23505" || e.cause?.code === "23505";
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = signupSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid signup payload",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();

  try {
    const existing = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const rawToken = generateRawToken();
    const tokenHash = hashToken(rawToken);
    const normalizedDiet = normalizeDiet(parsed.data.diet);
    const normalizedAllergens = normalizeAllergens(parsed.data.allergens);
    const city = parsed.data.city?.trim() || "Bengaluru";

    const createdUser = await db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({
          name: parsed.data.name,
          email,
          passwordHash,
          address: parsed.data.address,
          city,
          diet: normalizedDiet,
          allergens: normalizedAllergens,
          budget: parsed.data.budget,
          isEval: false,
        })
        .returning();

      await tx.insert(authTokens).values({
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
      });

      return user;
    });

    const response = NextResponse.json(
      { user: toSafeUser(createdUser) },
      { status: 201 }
    );
    setSessionCookie(response, rawToken);
    return response;
  } catch (err) {
    if (isUniqueViolation(err)) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }
    console.error("Signup error:", err);
    return NextResponse.json(
      { error: "Failed to create account." },
      { status: 500 }
    );
  }
}
