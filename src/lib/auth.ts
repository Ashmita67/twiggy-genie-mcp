import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { and, eq, gt, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { authTokens, users, type User } from "@/db/schema";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export const SESSION_COOKIE_NAME = "twiggy_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface EvalUserProfile {
  diet: Diet;
  allergens: string[];
  city: string;
  budget: number;
}

export interface SafeUser {
  id: string;
  email: string | null;
  name: string | null;
  address: string;
  diet: Diet;
  allergens: string[];
  city: string | null;
  budget: number | null;
  isEval: boolean;
  createdAt: Date;
}

export interface VerifiedAuth {
  user: User;
  tokenId: string;
}

export interface RequestAuth extends VerifiedAuth {
  rawToken: string;
  source: "bearer" | "cookie";
}

export function normalizeDiet(input: string): Diet {
  const normalized = input.trim().toLowerCase();
  if (normalized === "non-veg") return "nonveg";
  if (
    normalized === "veg" ||
    normalized === "jain" ||
    normalized === "eggetarian" ||
    normalized === "nonveg"
  ) {
    return normalized;
  }
  return "veg";
}

export function normalizeAllergens(input: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    const cleaned = item.trim().toLowerCase();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}

export function toSafeUser(user: User): SafeUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    address: user.address,
    diet: user.diet,
    allergens: user.allergens,
    city: user.city,
    budget: user.budget,
    isEval: user.isEval,
    createdAt: user.createdAt,
  };
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, keyBuf.length);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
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

export function extractCookieToken(
  cookieHeader: string | null | undefined,
  name: string = SESSION_COOKIE_NAME
): string | null {
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(";");
  for (const pair of pairs) {
    const idx = pair.indexOf("=");
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      const value = pair.slice(idx + 1).trim();
      if (!value) return null;
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

export function setSessionCookie(
  response: NextResponse,
  rawToken: string,
  maxAgeSeconds: number = SESSION_TTL_SECONDS
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function createTokenForUser(
  userId: string,
  options?: { ttlSeconds?: number }
): Promise<string> {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = options?.ttlSeconds
    ? new Date(Date.now() + options.ttlSeconds * 1000)
    : null;

  await db.insert(authTokens).values({
    userId,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

export async function revokeTokenByRaw(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db
    .update(authTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(authTokens.tokenHash, tokenHash), isNull(authTokens.revokedAt)));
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

  const normalizedAllergens = normalizeAllergens(profile.allergens);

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

export async function verifyRequestAuth(
  request: Request
): Promise<RequestAuth | null> {
  const authHeader = request.headers.get("authorization");
  if (authHeader && /^Bearer\s+/i.test(authHeader.trim())) {
    const rawToken = extractBearerToken(authHeader);
    if (!rawToken) return null;
    const verified = await verifyBearerToken(rawToken);
    if (!verified) return null;
    return { ...verified, rawToken, source: "bearer" };
  }

  const cookieToken = extractCookieToken(request.headers.get("cookie"));
  if (!cookieToken) return null;
  const verified = await verifyBearerToken(cookieToken);
  if (!verified) return null;
  return { ...verified, rawToken: cookieToken, source: "cookie" };
}

export async function getServerSessionUser(): Promise<SafeUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;
  const verified = await verifyBearerToken(rawToken);
  if (!verified) return null;
  return toSafeUser(verified.user);
}
