import { NextResponse } from "next/server";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { knowledgeNodes, knowledgeSources } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const suppliedSlugs = [...new Set(params.getAll("slug").map((slug) => slug.trim()).filter(Boolean))];
    if (suppliedSlugs.length === 0) return NextResponse.json({ evidence: [] });
    if (suppliedSlugs.length > 50 || suppliedSlugs.some((slug) => slug.length > 100)) {
      return NextResponse.json({ error: "知识条目查询参数无效" }, { status: 400 });
    }

    const rows = await db
      .select({
        nodeSlug: knowledgeNodes.slug,
        nodeTitle: knowledgeNodes.title,
        title: knowledgeSources.title,
        url: knowledgeSources.url,
        sourceType: knowledgeSources.sourceType,
        publishedDate: knowledgeSources.publishedDate,
        notes: knowledgeSources.notes,
      })
      .from(knowledgeSources)
      .innerJoin(knowledgeNodes, eq(knowledgeSources.nodeId, knowledgeNodes.id))
      .where(and(inArray(knowledgeNodes.slug, suppliedSlugs), eq(knowledgeNodes.status, "published")))
      .orderBy(asc(knowledgeNodes.id), asc(knowledgeSources.id));

    return NextResponse.json({ evidence: rows });
  } catch (error) {
    console.error("[GET /api/knowledge/evidence]", error);
    return NextResponse.json({ error: "加载知识来源失败" }, { status: 500 });
  }
}
