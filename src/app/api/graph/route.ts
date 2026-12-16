import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  knowledgeNodes,
  knowledgeDomains,
  knowledgeRelations,
  masteryRecords,
  learningPaths,
  learningPathNodes,
} from "@/db/schema";
import { eq, asc } from "drizzle-orm";
import { getActiveOrDemoUser, getCurrentUser, isAdminOrEditor, recordAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user } = await getActiveOrDemoUser(true);
    const [domains, nodes, relations, paths, pathNodes, masteries] = await Promise.all([
      db.select().from(knowledgeDomains).orderBy(asc(knowledgeDomains.sortOrder)),
      db
        .select({
          id: knowledgeNodes.id,
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          summary: knowledgeNodes.summary,
          difficulty: knowledgeNodes.difficulty,
          estimatedMinutes: knowledgeNodes.estimatedMinutes,
          isCore: knowledgeNodes.isCore,
          hasLab: knowledgeNodes.hasLab,
          labRoute: knowledgeNodes.labRoute,
          domainSlug: knowledgeDomains.slug,
          domainName: knowledgeDomains.name,
          domainColor: knowledgeDomains.color,
          domainOrder: knowledgeDomains.sortOrder,
        })
        .from(knowledgeNodes)
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .where(eq(knowledgeNodes.status, "published"))
        .orderBy(asc(knowledgeDomains.sortOrder), asc(knowledgeNodes.id)),
      db.select().from(knowledgeRelations),
      db.select({ id: learningPaths.id, slug: learningPaths.slug, title: learningPaths.title }).from(learningPaths).orderBy(asc(learningPaths.sortOrder)),
      db.select().from(learningPathNodes),
      user ? db.select().from(masteryRecords).where(eq(masteryRecords.userId, user.id)) : Promise.resolve([]),
    ]);

    const masteryMap = new Map(masteries.map((m) => [m.nodeId, m.level]));
    const pathNodeMap: Record<string, number[]> = {};
    for (const p of paths) pathNodeMap[p.slug] = [];
    const pathIdToSlug = new Map(paths.map((p) => [p.id, p.slug]));
    for (const pn of pathNodes) {
      const s = pathIdToSlug.get(pn.pathId);
      if (s) pathNodeMap[s].push(pn.nodeId);
    }

    return NextResponse.json({
      domains,
      nodes: nodes.map((n) => ({ ...n, masteryLevel: masteryMap.get(n.id) ?? "unlearned" })),
      relations,
      paths,
      pathNodeMap,
    });
  } catch (err) {
    console.error("[GET /api/graph]", err);
    return NextResponse.json({ error: "加载知识图谱失败" }, { status: 500 });
  }
}

const addRelSchema = z.object({
  sourceNodeId: z.number().int().positive(),
  targetNodeId: z.number().int().positive(),
  relationType: z.enum(["prerequisite", "next", "component", "evolution", "alternative", "comparison", "framework", "application", "dependency"]),
  description: z.string().max(240).optional().default(""),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!isAdminOrEditor(user)) return NextResponse.json({ error: "需要编辑权限" }, { status: 403 });
    const parsed = addRelSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "参数无效" }, { status: 400 });
    if (parsed.data.sourceNodeId === parsed.data.targetNodeId) {
      return NextResponse.json({ error: "不能创建指向自身的知识关系" }, { status: 400 });
    }
    const [created] = await db.insert(knowledgeRelations).values(parsed.data).onConflictDoNothing().returning();
    await recordAudit(user!.id, "graph:add_relation", "knowledge_relation", created?.id ?? "dup", parsed.data);
    return NextResponse.json({ relation: created ?? null });
  } catch (err) {
    console.error("[POST /api/graph]", err);
    return NextResponse.json({ error: "添加关系失败" }, { status: 500 });
  }
}
