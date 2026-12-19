import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  knowledgeNodes,
  knowledgeDomains,
  knowledgeTopics,
  knowledgeRelations,
  masteryRecords,
  learningRecords,
  learningPaths,
  learningPathNodes,
} from "@/db/schema";
import { eq, asc, isNull, or, sql } from "drizzle-orm";
import { getActiveOrDemoUser, getCurrentUser, isAdminOrEditor, recordAudit } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user } = await getActiveOrDemoUser(true);
    const [domains, nodes, relations, paths, pathNodes, masteries, learning, domainStatusCounts, topics, topicDomainMismatches] = await Promise.all([
      db.select().from(knowledgeDomains).orderBy(asc(knowledgeDomains.sortOrder)),
      db
        .select({
          id: knowledgeNodes.id,
          domainId: knowledgeNodes.domainId,
          topicId: knowledgeNodes.topicId,
          topicDomainId: knowledgeTopics.domainId,
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          aliases: knowledgeNodes.aliases,
          tags: knowledgeNodes.tags,
          summary: knowledgeNodes.summary,
          coreConcept: sql<string>`COALESCE(${knowledgeNodes.contentJson}->'basics'->>'what', '')`,
          problemSolved: sql<string>`COALESCE(${knowledgeNodes.contentJson}->'basics'->>'problemSolved', '')`,
          principleMechanism: sql<string>`COALESCE(${knowledgeNodes.contentJson}->'principle'->>'mechanism', '')`,
          engineeringApplications: sql<string[]>`COALESCE(${knowledgeNodes.contentJson}->'practice'->'suitable', '[]'::jsonb)`,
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
        .leftJoin(knowledgeTopics, eq(knowledgeNodes.topicId, knowledgeTopics.id))
        .where(eq(knowledgeNodes.status, "published"))
        .orderBy(asc(knowledgeDomains.sortOrder), asc(knowledgeNodes.id)),
      db.select().from(knowledgeRelations),
      db.select({ id: learningPaths.id, slug: learningPaths.slug, title: learningPaths.title }).from(learningPaths).orderBy(asc(learningPaths.sortOrder)),
      db.select().from(learningPathNodes).orderBy(asc(learningPathNodes.pathId), asc(learningPathNodes.stageOrder), asc(learningPathNodes.nodeOrder)),
      user ? db.select().from(masteryRecords).where(eq(masteryRecords.userId, user.id)) : Promise.resolve([]),
      user ? db.select().from(learningRecords).where(eq(learningRecords.userId, user.id)) : Promise.resolve([]),
      db.select({ domainId: knowledgeNodes.domainId, status: knowledgeNodes.status, count: sql<number>`count(*)::int` })
        .from(knowledgeNodes)
        .groupBy(knowledgeNodes.domainId, knowledgeNodes.status),
      db.select({ id: knowledgeTopics.id }).from(knowledgeTopics),
      db.select({
        nodeId: knowledgeNodes.id,
        slug: knowledgeNodes.slug,
        domainId: knowledgeNodes.domainId,
        topicId: knowledgeNodes.topicId,
        topicDomainId: knowledgeTopics.domainId,
      })
        .from(knowledgeNodes)
        .leftJoin(knowledgeTopics, eq(knowledgeNodes.topicId, knowledgeTopics.id))
        .where(or(isNull(knowledgeTopics.id), sql`${knowledgeNodes.domainId} <> ${knowledgeTopics.domainId}`)),
    ]);

    const masteryMap = new Map(masteries.map((mastery) => [mastery.nodeId, mastery]));
    const learningMap = new Map(learning.map((record) => [record.nodeId, record]));
    const publishedNodeIds = new Set(nodes.map((node) => node.id));
    const pathNodeMap: Record<string, number[]> = {};
    for (const path of paths) pathNodeMap[path.slug] = [];
    const pathIdToSlug = new Map(paths.map((path) => [path.id, path.slug]));
    for (const pathNode of pathNodes) {
      const slug = pathIdToSlug.get(pathNode.pathId);
      if (slug && publishedNodeIds.has(pathNode.nodeId)) pathNodeMap[slug].push(pathNode.nodeId);
    }
    const danglingRelations = relations.filter((relation) => !publishedNodeIds.has(relation.sourceNodeId) || !publishedNodeIds.has(relation.targetNodeId));
    if (danglingRelations.length > 0) {
      const examples = danglingRelations.slice(0, 5).map((relation) => `${relation.id}(${relation.sourceNodeId}→${relation.targetNodeId})`);
      const message = `图谱关系完整性校验失败：${danglingRelations.length} 条数据库关系指向未发布或不存在的节点；关系未被静默丢弃。${examples.join("；")}`;
      console.error("[GET /api/graph]", message);
      return NextResponse.json({ error: message }, { status: 500 });
    }
    const visibleRelations = relations;
    const databaseNodeCount = domainStatusCounts.reduce((sum, row) => sum + row.count, 0);
    const publishedDatabaseNodeCount = domainStatusCounts.reduce((sum, row) => sum + (row.status === "published" ? row.count : 0), 0);
    if (publishedDatabaseNodeCount !== nodes.length) {
      const message = `图谱数据完整性校验失败：数据库有 ${publishedDatabaseNodeCount} 个已发布节点，API 仅能关联出 ${nodes.length} 个；未匹配节点未被静默丢弃。`;
      console.error("[GET /api/graph]", message);
      return NextResponse.json({ error: message }, { status: 500 });
    }
    if (topicDomainMismatches.length > 0) {
      const examples = topicDomainMismatches.slice(0, 5).map((node) => `${node.slug}(domain=${node.domainId}, topic=${node.topicId}, topicDomain=${node.topicDomainId})`);
      const message = `图谱领域归属校验失败：${topicDomainMismatches.length} 个节点的主题与领域不一致。${examples.join("；")}`;
      console.error("[GET /api/graph]", message);
      return NextResponse.json({ error: message }, { status: 500 });
    }
    const diagnostics = process.env.NODE_ENV === "development" ? {
      database: {
        domainCount: domains.length,
        topicCount: topics.length,
        nodeCount: databaseNodeCount,
        publishedNodeCount: publishedDatabaseNodeCount,
        relationCount: relations.length,
        domainNodeStatusCounts: domainStatusCounts,
        topicDomainMismatches,
      },
      api: {
        domainCount: domains.length,
        nodeCount: nodes.length,
        relationCount: visibleRelations.length,
      },
    } : undefined;

    return NextResponse.json({
      domains,
      nodes: nodes.map((node) => {
        const mastery = masteryMap.get(node.id);
        const learningRecord = learningMap.get(node.id);
        return {
          ...node,
          masteryLevel: mastery?.level ?? "unlearned",
          masteryScore: mastery?.score ?? 0,
          quizPassed: mastery?.quizPassed ?? false,
          labCompleted: mastery?.labCompleted ?? false,
          taskCompleted: mastery?.taskCompleted ?? false,
          lastStudiedAt: learningRecord?.updatedAt?.toISOString() ?? null,
        };
      }),
      relations: visibleRelations,
      paths,
      pathNodeMap,
      ...(diagnostics ? { diagnostics } : {}),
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
