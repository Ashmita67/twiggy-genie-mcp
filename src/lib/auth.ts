import crypto from "node:crypto";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { authTokens, users, type User } from "@/db/schema";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export interface EvalUserProfile {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

export interface VerifiedAuth {
  user: User;
  tokenId: string;
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export function extractBearerToken(
  authorizationHeader: string | null | undefined
): string | null {
  if (!authorizationHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

export async function createEvalUserWithToken(
  profile: EvalUserProfile,
  options?: { ttlSeconds?: number }
): Promise<{ token: string; user: User }> {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = options?.ttlSeconds
    ? new Date(Date.now() + options.ttlSeconds * 1000)
    : null;

  const normalizedAllergens = profile.allergens
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean);

  const user = await db.transaction(async (tx) => {
    const [createdUser] = await tx
      .insert(users)
      .values({
        diet: profile.diet,
        allergens: normalizedAllergens,
        city: profile.city.trim(),
        budget: Math.round(profile.budget),
        isEval: true,
      })
      .returning();

    await tx.insert(authTokens).values({
      userId: createdUser.id,
      tokenHash,
      expiresAt,
    });

    return createdUser;
  });

  return { token: rawToken, user };
}

export async function verifyBearerToken(
  tokenOrAuthHeader: string | null | undefined
): Promise<VerifiedAuth | null> {
  if (!tokenOrAuthHeader) return null;

  const rawToken =
    extractBearerToken(tokenOrAuthHeader) ?? tokenOrAuthHeader.trim();
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      tokenId: authTokens.id,
      user: users,
    })
    .from(authTokens)
    .innerJoin(users, eq(authTokens.userId, users.id))
    .where(
      and(
        eq(authTokens.tokenHash, tokenHash),
        isNull(authTokens.revokedAt),
        or(isNull(authTokens.expiresAt), gt(authTokens.expiresAt, now))
      )
    )
    .limit(1);

  const match = rows[0];
  if (!match) return null;

  return {
    tokenId: match.tokenId,
    user: match.user,
  };
}
