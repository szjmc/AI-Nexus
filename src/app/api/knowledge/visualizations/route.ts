import { NextResponse } from "next/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { knowledgeNodes } from "@/db/schema";
import type { NodeStructuredContent } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const slugs = [...new Set(params.getAll("slug").map((slug) => slug.trim()).filter(Boolean))];
    if (slugs.length === 0) return NextResponse.json({ visualizations: [] });
    if (slugs.length > 50 || slugs.some((slug) => slug.length > 100)) {
      return NextResponse.json({ error: "知识条目查询参数无效" }, { status: 400 });
    }

    const rows = await db
      .select({
        slug: knowledgeNodes.slug,
        title: knowledgeNodes.title,
        visualization: sql<NodeStructuredContent["visualization"] | null>`${knowledgeNodes.contentJson}->'visualization'`,
      })
      .from(knowledgeNodes)
      .where(and(inArray(knowledgeNodes.slug, slugs), eq(knowledgeNodes.status, "published")))
      .orderBy(asc(knowledgeNodes.id));

    return NextResponse.json({ visualizations: rows.filter((row) => row.visualization) });
  } catch (error) {
    console.error("[GET /api/knowledge/visualizations]", error);
    return NextResponse.json({ error: "加载知识可视化失败" }, { status: 500 });
  }
}
