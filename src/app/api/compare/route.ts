import { NextResponse } from "next/server";
import { db } from "@/db";
import { techComparisons } from "@/db/schema";
import { asc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const comparisons = await db.select().from(techComparisons).orderBy(asc(techComparisons.sortOrder));
    return NextResponse.json({ comparisons });
  } catch (err) {
    console.error("[GET /api/compare]", err);
    return NextResponse.json({ error: "加载技术选型数据失败" }, { status: 500 });
  }
}
