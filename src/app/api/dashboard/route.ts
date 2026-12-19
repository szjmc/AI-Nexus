import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  knowledgeDomains,
  knowledgeNodes,
  knowledgeRelations,
  learningPaths,
  learningPathNodes,
  learningRecords,
  masteryRecords,
  projects,
  techComparisons,
  codeTemplates,
  experimentRuns,
  experiments,
  assessmentRecords,
  questionBank,
} from "@/db/schema";
import { eq, asc, desc, sql } from "drizzle-orm";
import { getActiveOrDemoUser } from "@/lib/auth";
import { MASTERY_META } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    // The home dashboard opts out of the seeded demo profile, while existing dashboard consumers keep their current preview behavior.
    const personalOnly = new URL(req.url).searchParams.get("personalOnly") === "1";
    const { user, isDemoPreview } = await getActiveOrDemoUser(!personalOnly);

    const [
      domains,
      nodes,
      relCountRow,
      cmpCountRow,
      prjList,
      tplCountRow,
      paths,
      pathNodes,
      masteries,
      recentLearning,
      runCountRow,
      activeExperiments,
      allLearningRecords,
      assessmentRows,
    ] = await Promise.all([
      db.select().from(knowledgeDomains).orderBy(asc(knowledgeDomains.sortOrder)),
      db
        .select({
          id: knowledgeNodes.id,
          domainId: knowledgeNodes.domainId,
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          summary: knowledgeNodes.summary,
          difficulty: knowledgeNodes.difficulty,
          estimatedMinutes: knowledgeNodes.estimatedMinutes,
          isCore: knowledgeNodes.isCore,
          tags: knowledgeNodes.tags,
          hasLab: knowledgeNodes.hasLab,
          labRoute: knowledgeNodes.labRoute,
          viewCount: knowledgeNodes.viewCount,
          domainName: knowledgeDomains.name,
          domainSlug: knowledgeDomains.slug,
          domainColor: knowledgeDomains.color,
        })
        .from(knowledgeNodes)
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .where(eq(knowledgeNodes.status, "published")),
      db.select({ count: sql<number>`count(*)::int` }).from(knowledgeRelations),
      db.select({ count: sql<number>`count(*)::int` }).from(techComparisons),
      db.select({ id: projects.id, slug: projects.slug, code: projects.code, title: projects.title, industry: projects.industry, difficulty: projects.difficulty }).from(projects).orderBy(asc(projects.sortOrder)),
      db.select({ count: sql<number>`count(*)::int` }).from(codeTemplates),
      db.select().from(learningPaths).orderBy(asc(learningPaths.sortOrder)),
      db.select().from(learningPathNodes),
      user ? db.select().from(masteryRecords).where(eq(masteryRecords.userId, user.id)) : Promise.resolve([]),
      user
        ? db
            .select({
              record: learningRecords,
              slug: knowledgeNodes.slug,
              title: knowledgeNodes.title,
              domainName: knowledgeDomains.name,
            })
            .from(learningRecords)
            .innerJoin(knowledgeNodes, eq(learningRecords.nodeId, knowledgeNodes.id))
            .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
            .where(eq(learningRecords.userId, user.id))
            .orderBy(desc(learningRecords.updatedAt))
            .limit(6)
        : Promise.resolve([]),
      db.select({ count: sql<number>`count(*)::int` }).from(experimentRuns),
      db
        .select({ slug: experiments.slug, name: experiments.name, category: experiments.category, description: experiments.description })
        .from(experiments)
        .where(eq(experiments.isActive, true))
        .orderBy(asc(experiments.createdAt)),
      user
        ? db.select({ durationSeconds: learningRecords.durationSeconds }).from(learningRecords).where(eq(learningRecords.userId, user.id))
        : Promise.resolve([]),
      user
        ? db
            .select({ domainSlug: questionBank.domainSlug, score: assessmentRecords.score })
            .from(assessmentRecords)
            .innerJoin(questionBank, eq(assessmentRecords.questionId, questionBank.id))
            .where(eq(assessmentRecords.userId, user.id))
        : Promise.resolve([]),
    ]);

    const masteryMap = new Map(masteries.map((m) => [m.nodeId, m]));
    const now = Date.now();

    const domainPanorama = domains.map((d) => {
      const dNodes = nodes.filter((n) => n.domainId === d.id);
      const learned = dNodes.filter((n) => {
        const m = masteryMap.get(n.id);
        return m && m.level !== "unlearned";
      }).length;
      const avgScore =
        dNodes.length > 0
          ? Math.round(dNodes.reduce((s, n) => s + (masteryMap.get(n.id)?.score ?? 0), 0) / dNodes.length)
          : 0;
      return {
        ...d,
        nodeCount: dNodes.length,
        learnedCount: learned,
        avgScore,
        tags: Array.from(new Set(dNodes.flatMap((n) => n.tags ?? []))).filter(Boolean).slice(0, 4),
        sampleNodes: dNodes
          .sort((a, b) => Number(b.isCore) - Number(a.isCore))
          .slice(0, 4)
          .map((n) => ({ slug: n.slug, title: n.title, tags: n.tags ?? [] })),
      };
    });

    const radarGroups = [
      { key: "math_ml", label: "数学与 ML", slugs: ["math", "ml"] },
      { key: "dl_llm", label: "DL 与 LLM", slugs: ["dl", "llm"] },
      { key: "train", label: "微调与压缩", slugs: ["training", "prompt"] },
      { key: "rag", label: "RAG 检索", slugs: ["rag", "nl2sql"] },
      { key: "agent", label: "Agent / MCP", slugs: ["agent", "mcp"] },
      { key: "ops", label: "推理与 Ops", slugs: ["inference", "llmops", "multimodal"] },
    ];
    // Capability scores come only from submitted assessment answers. Learning completion is not a score,
    // and unassessed axes stay null instead of being rendered as zero.
    const radar = radarGroups.map((g) => {
      const groupAssessments = assessmentRows.filter((record) => g.slugs.includes(record.domainSlug));
      const score = groupAssessments.length
        ? Math.round(groupAssessments.reduce((sum, record) => sum + record.score, 0) / groupAssessments.length)
        : null;
      return { subject: g.label, score, fullMark: 100, assessmentCount: groupAssessments.length };
    });

    const dueReviews = nodes
      .map((n) => {
        const m = masteryMap.get(n.id);
        if (!m || !m.nextReviewAt) return null;
        if (new Date(m.nextReviewAt).getTime() <= now) {
          return {
            slug: n.slug,
            title: n.title,
            domainName: n.domainName,
            level: m.level,
            levelLabel: MASTERY_META[m.level]?.label ?? m.level,
            nextReviewAt: m.nextReviewAt,
          };
        }
        return null;
      })
      .filter(Boolean)
      .slice(0, 6);

    const pathSummaries = paths.slice(0, 4).map((p) => {
      const pns = pathNodes.filter((pn) => pn.pathId === p.id);
      const done = pns.filter((pn) => {
        const m = masteryMap.get(pn.nodeId);
        return m && (MASTERY_META[m.level]?.rank ?? 0) >= 2;
      }).length;
      return {
        ...p,
        totalNodes: pns.length,
        doneNodes: done,
        progressPct: pns.length > 0 ? Math.round((done / pns.length) * 100) : 0,
      };
    });

    const learnedTotal = masteries.filter((m) => m.level !== "unlearned").length;
    const masteredTotal = masteries.filter((m) => (MASTERY_META[m.level]?.rank ?? 0) >= 3).length;
    const totalMinutes = Math.round(allLearningRecords.reduce((sum, record) => sum + record.durationSeconds, 0) / 60);

    const hotTopics = [...nodes]
      .sort((a, b) => Number(b.isCore) - Number(a.isCore) || b.viewCount - a.viewCount)
      .slice(0, 6)
      .map((node) => ({
        slug: node.slug,
        title: node.title,
        enTitle: node.enTitle,
        summary: node.summary,
        difficulty: node.difficulty,
        estimatedMinutes: node.estimatedMinutes,
        domainName: node.domainName,
        domainSlug: node.domainSlug,
        hasLab: node.hasLab,
        viewCount: node.viewCount,
        tags: node.tags ?? [],
      }));

    return NextResponse.json({
      isDemoPreview,
      userDisplayName: user?.displayName ?? null,
      targetRole: user?.targetRole ?? (personalOnly ? null : "AI 应用开发工程师"),
      counts: {
        domains: domains.length,
        nodes: nodes.length,
        relations: relCountRow[0]?.count ?? 0,
        comparisons: cmpCountRow[0]?.count ?? 0,
        projects: prjList.length,
        codeTemplates: tplCountRow[0]?.count ?? 0,
        learningPaths: paths.length,
        experimentRuns: runCountRow[0]?.count ?? 0,
        labs: activeExperiments.length,
      },
      experiments: activeExperiments,
      progress: {
        learnedTotal,
        masteredTotal,
        totalNodes: nodes.length,
        completionPct: nodes.length > 0 ? Math.round((learnedTotal / nodes.length) * 100) : 0,
        recentMinutes: totalMinutes,
      },
      domainPanorama,
      radar,
      dueReviews,
      recommendedPaths: pathSummaries,
      recentLearning: recentLearning.map((r) => ({
        slug: r.slug,
        title: r.title,
        domainName: r.domainName,
        action: r.record.action,
        progressPercent: r.record.progressPercent,
        updatedAt: r.record.updatedAt,
      })),
      hotTopics,
    });
  } catch (err) {
    console.error("[GET /api/dashboard]", err);
    return NextResponse.json({ error: "加载首页工作台失败" }, { status: 500 });
  }
}
