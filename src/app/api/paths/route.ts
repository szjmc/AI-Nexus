import { NextResponse } from "next/server";
import { db } from "@/db";
import { learningPaths, learningPathNodes, knowledgeNodes, knowledgeDomains, masteryRecords } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { getActiveOrDemoUser } from "@/lib/auth";
import { MASTERY_META } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user, isDemoPreview } = await getActiveOrDemoUser(true);
    const [paths, pathNodes, masteries] = await Promise.all([
      db.select().from(learningPaths).orderBy(asc(learningPaths.sortOrder)),
      db
        .select({
          pn: learningPathNodes,
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          difficulty: knowledgeNodes.difficulty,
          estimatedMinutes: knowledgeNodes.estimatedMinutes,
          hasLab: knowledgeNodes.hasLab,
          labRoute: knowledgeNodes.labRoute,
          domainName: knowledgeDomains.name,
        })
        .from(learningPathNodes)
        .innerJoin(knowledgeNodes, eq(learningPathNodes.nodeId, knowledgeNodes.id))
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .orderBy(asc(learningPathNodes.stageOrder), asc(learningPathNodes.nodeOrder)),
      user ? db.select().from(masteryRecords).where(eq(masteryRecords.userId, user.id)) : Promise.resolve([]),
    ]);

    const mMap = new Map(masteries.map((m) => [m.nodeId, m]));

    const result = paths.map((p) => {
      const items = pathNodes.filter((x) => x.pn.pathId === p.id);
      const stagesMap = new Map<string, { stageName: string; stageOrder: number; nodes: unknown[] }>();
      let doneCount = 0;
      for (const it of items) {
        const m = mMap.get(it.pn.nodeId);
        const level = m?.level ?? "unlearned";
        if ((MASTERY_META[level]?.rank ?? 0) >= 2) doneCount++;
        if (!stagesMap.has(it.pn.stageName)) {
          stagesMap.set(it.pn.stageName, { stageName: it.pn.stageName, stageOrder: it.pn.stageOrder, nodes: [] });
        }
        stagesMap.get(it.pn.stageName)!.nodes.push({
          nodeId: it.pn.nodeId,
          slug: it.slug,
          title: it.title,
          enTitle: it.enTitle,
          difficulty: it.difficulty,
          estimatedMinutes: it.estimatedMinutes,
          hasLab: it.hasLab,
          labRoute: it.labRoute,
          domainName: it.domainName,
          isRequired: it.pn.isRequired,
          masteryLevel: level,
          quizPassed: m?.quizPassed ?? false,
          labCompleted: m?.labCompleted ?? false,
        });
      }
      return {
        ...p,
        totalNodes: items.length,
        doneNodes: doneCount,
        progressPct: items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0,
        stages: Array.from(stagesMap.values()).sort((a, b) => a.stageOrder - b.stageOrder),
      };
    });

    return NextResponse.json({ paths: result, isDemoPreview });
  } catch (err) {
    console.error("[GET /api/paths]", err);
    return NextResponse.json({ error: "加载学习路线失败" }, { status: 500 });
  }
}
