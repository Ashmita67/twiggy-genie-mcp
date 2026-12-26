import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  extractCookieToken,
  revokeTokenByRaw,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  const cookieToken = extractCookieToken(request.headers.get("cookie"));
  if (cookieToken) {
    try {
      await revokeTokenByRaw(cookieToken);
    } catch (err) {
      console.error("Failed to revoke session token on logout:", err);
    }
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  clearSessionCookie(response);
  return response;
}
