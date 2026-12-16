import { NextResponse } from "next/server";
import { db } from "@/db";
import { codeTemplates } from "@/db/schema";
import { asc } from "drizzle-orm";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const templates = await db.select().from(codeTemplates).orderBy(asc(codeTemplates.sortOrder));
    return NextResponse.json({ templates });
  } catch (err) {
    console.error("[GET /api/code/templates]", err);
    return NextResponse.json({ error: "加载代码模板失败" }, { status: 500 });
  }
}
