import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  createTokenForUser,
  hashPassword,
  setSessionCookie,
  toSafeUser,
} from "@/lib/auth";

const DEMO_EMAIL = "demo@twiggygenie.local";

function isUniqueViolation(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; cause?: { code?: unknown } };
  return e.code === "23505" || e.cause?.code === "23505";
}

export async function POST() {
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
            address: "12th Main, Indiranagar, Bengaluru",
            city: "Bengaluru",
            diet: "veg",
            allergens: [],
            budget: 800,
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
