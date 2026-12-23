import { NextRequest, NextResponse } from "next/server";
import { verifyBearerToken } from "@/lib/auth";
import { GuardrailError } from "@/lib/guardrails";
import { searchRestaurants } from "@/lib/commerce";
import { z } from "zod";

const dietSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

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

function parseOptionalNumber(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function GET(request: NextRequest) {
  const auth = await verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sp = request.nextUrl.searchParams;
    const rawDiet = sp.get("diet");
    const parsedDiet = rawDiet ? dietSchema.safeParse(rawDiet) : null;
    if (parsedDiet && !parsedDiet.success) {
      return NextResponse.json({ error: "Invalid diet filter" }, { status: 400 });
    }

    const results = await searchRestaurants({
      city: sp.get("city") ?? auth.user.city ?? undefined,
      query: sp.get("q") ?? sp.get("query") ?? undefined,
      cuisine: sp.get("cuisine") ?? undefined,
      diet: parsedDiet?.data ?? auth.user.diet,
      maxPrice: parseOptionalNumber(sp.get("maxPrice")),
      minRating: parseOptionalNumber(sp.get("minRating")),
      maxEta: parseOptionalNumber(sp.get("maxEta")),
      userLat: parseOptionalNumber(sp.get("lat")),
      userLng: parseOptionalNumber(sp.get("lng")),
      openOnly: sp.get("openOnly") === "true",
      limit: parseOptionalNumber(sp.get("limit")),
    });

    return NextResponse.json({ restaurants: results });
  } catch (err) {
    return handleError(err);
  }
}
