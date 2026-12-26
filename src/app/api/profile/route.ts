import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import {
  normalizeAllergens,
  normalizeDiet,
  toSafeUser,
  verifyRequestAuth,
} from "@/lib/auth";

const dietInputSchema = z.enum(["veg", "nonveg", "non-veg", "jain", "eggetarian"]);

const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "Name cannot be empty").max(120).optional(),
  address: z.string().trim().max(500).optional(),
  city: z.string().trim().max(120).optional(),
  diet: dietInputSchema.optional(),
  allergens: z.array(z.string()).optional(),
  budget: z.coerce.number().int().min(0).max(100000).optional(),
});

export async function GET(request: NextRequest) {
  const auth = await verifyRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({ user: toSafeUser(auth.user) }, { status: 200 });
}

export async function PATCH(request: NextRequest) {
  const auth = await verifyRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid profile payload",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  const updates: Partial<typeof users.$inferInsert> = {};
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.address !== undefined) updates.address = parsed.data.address;
  if (parsed.data.city !== undefined) updates.city = parsed.data.city;
  if (parsed.data.diet !== undefined) {
    updates.diet = normalizeDiet(parsed.data.diet);
  }
  if (parsed.data.allergens !== undefined) {
    updates.allergens = normalizeAllergens(parsed.data.allergens);
  }
  if (parsed.data.budget !== undefined) updates.budget = parsed.data.budget;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ user: toSafeUser(auth.user) }, { status: 200 });
  }

  try {
    const [updated] = await db
      .update(users)
      .set(updates)
      .where(eq(users.id, auth.user.id))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user: toSafeUser(updated) }, { status: 200 });
  } catch (err) {
    console.error("Profile update error:", err);
    return NextResponse.json(
      { error: "Failed to update profile." },
      { status: 500 }
    );
  }
}
