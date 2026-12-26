import { asc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { restaurants } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await db
      .selectDistinct({ city: restaurants.city })
      .from(restaurants)
      .orderBy(asc(restaurants.city));

    const cities = rows
      .map((r) => r.city?.trim())
      .filter((c): c is string => Boolean(c));

    return NextResponse.json({ cities }, { status: 200 });
  } catch (err) {
    console.error("Failed to fetch cities:", err);
    return NextResponse.json(
      { error: "Failed to fetch cities." },
      { status: 500 }
    );
  }
}
