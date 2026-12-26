import { NextRequest, NextResponse } from "next/server";
import { createTokenForUser, verifyRequestAuth } from "@/lib/auth";

export async function POST(request: NextRequest) {
  const auth = await verifyRequestAuth(request);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawToken = await createTokenForUser(auth.user.id);
    return NextResponse.json({ token: rawToken }, { status: 201 });
  } catch (err) {
    console.error("Failed to mint MCP token:", err);
    return NextResponse.json(
      { error: "Failed to generate Bearer token." },
      { status: 500 }
    );
  }
}
