import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  knowledgeDomains,
  knowledgeTopics,
  knowledgeNodes,
  knowledgeVersions,
  knowledgeChunks,
  masteryRecords,
} from "@/db/schema";
import { eq, asc, desc, sql } from "drizzle-orm";
import { getActiveOrDemoUser, getCurrentUser, isAdminOrEditor, recordAudit } from "@/lib/auth";
import { slugify } from "@/lib/utils";
import { computeTextEmbedding } from "@/lib/search-utils";
import type { NodeStructuredContent } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const domain = searchParams.get("domain");
    const difficulty = searchParams.get("difficulty");
    const includeAllStatus = searchParams.get("all") === "1";

    const currentUser = await getCurrentUser();
    const canSeeDrafts = includeAllStatus && isAdminOrEditor(currentUser);
    const { user: viewUser } = await getActiveOrDemoUser(true);

    const [domains, topics, nodes, masteries] = await Promise.all([
      db.select().from(knowledgeDomains).orderBy(asc(knowledgeDomains.sortOrder)),
      db.select().from(knowledgeTopics).orderBy(asc(knowledgeTopics.sortOrder)),
      db
        .select({
          id: knowledgeNodes.id,
          domainId: knowledgeNodes.domainId,
          topicId: knowledgeNodes.topicId,
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          enTitle: knowledgeNodes.enTitle,
          aliases: knowledgeNodes.aliases,
          summary: knowledgeNodes.summary,
          difficulty: knowledgeNodes.difficulty,
          estimatedMinutes: knowledgeNodes.estimatedMinutes,
          status: knowledgeNodes.status,
          isOutdated: knowledgeNodes.isOutdated,
          techVersion: knowledgeNodes.techVersion,
          isCore: knowledgeNodes.isCore,
          hasLab: knowledgeNodes.hasLab,
          labRoute: knowledgeNodes.labRoute,
          tags: knowledgeNodes.tags,
          viewCount: knowledgeNodes.viewCount,
          currentVersion: knowledgeNodes.currentVersion,
          updatedAt: knowledgeNodes.updatedAt,
          visualizationType: sql<string>`${knowledgeNodes.contentJson}->'visualization'->>'widgetType'`,
          coreDefinition: sql<string>`${knowledgeNodes.contentJson}->'basics'->>'what'`,
          architecturePreview: sql<string>`${knowledgeNodes.contentJson}->'principle'->>'architecture'`,
          formulaPreview: sql<string | null>`${knowledgeNodes.contentJson}->'principle'->'formulas'->0->>'latex'`,
          domainSlug: knowledgeDomains.slug,
          domainName: knowledgeDomains.name,
          domainColor: knowledgeDomains.color,
          topicSlug: knowledgeTopics.slug,
          topicName: knowledgeTopics.name,
        })
        .from(knowledgeNodes)
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .innerJoin(knowledgeTopics, eq(knowledgeNodes.topicId, knowledgeTopics.id))
        .orderBy(asc(knowledgeDomains.sortOrder), desc(knowledgeNodes.isCore), asc(knowledgeNodes.id)),
      viewUser
        ? db.select().from(masteryRecords).where(eq(masteryRecords.userId, viewUser.id))
        : Promise.resolve([]),
    ]);

    const masteryMap = new Map(masteries.map((m) => [m.nodeId, m]));

    const filtered = nodes
      .filter((n) => (canSeeDrafts ? true : n.status === "published"))
      .filter((n) => (!domain ? true : n.domainSlug === domain))
      .filter((n) => (!difficulty ? true : n.difficulty === difficulty))
      .map((n) => ({
        ...n,
        masteryLevel: masteryMap.get(n.id)?.level ?? "unlearned",
        masteryScore: masteryMap.get(n.id)?.score ?? 0,
      }));

    return NextResponse.json({ domains, topics, nodes: filtered, total: filtered.length });
  } catch (err) {
    console.error("[GET /api/knowledge]", err);
    return NextResponse.json({ error: "加载知识库失败" }, { status: 500 });
  }
}

const createNodeSchema = z.object({
  domainId: z.number().int().positive(),
  topicId: z.number().int().positive(),
  slug: z.string().min(2).max(100).optional(),
  title: z.string().min(2, "标题至少 2 个字").max(120),
  enTitle: z.string().max(120).optional().default(""),
  aliases: z.array(z.string()).optional().default([]),
  summary: z.string().min(10, "摘要至少 10 个字").max(600),
  difficulty: z.enum(["beginner", "intermediate", "advanced", "expert"]).default("intermediate"),
  estimatedMinutes: z.number().int().min(5).max(300).default(30),
  status: z.enum(["draft", "review", "published", "archived"]).default("draft"),
  techVersion: z.string().max(60).default("2025.1"),
  isCore: z.boolean().optional().default(false),
  tags: z.array(z.string()).optional().default([]),
  markdownBody: z.string().optional().default(""),
  what: z.string().optional(),
  mechanism: z.string().optional(),
  selectionCriteria: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!isAdminOrEditor(user)) {
      return NextResponse.json({ error: "需要管理员或编辑权限（可使用 admin@ainexus.dev 登录）" }, { status: 403 });
    }
    const body = await req.json();
    const parsed = createNodeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    }
    const d = parsed.data;
    const finalSlug = slugify(d.slug || d.enTitle || d.title);

    const dup = await db.select({ id: knowledgeNodes.id }).from(knowledgeNodes).where(eq(knowledgeNodes.slug, finalSlug)).limit(1);
    if (dup.length > 0) {
      return NextResponse.json({ error: `Slug "${finalSlug}" 已存在` }, { status: 409 });
    }

    const contentJson: NodeStructuredContent = {
      basics: {
        what: d.what || d.summary,
        whyCreated: "通过 AI Nexus 知识管理后台录入，请按 7 章节规范补充演进背景。",
        problemSolved: d.summary,
        beforeAlternative: "待补充前代替代方案。",
        relationsSummary: "可在知识图谱中维护前置依赖与关联技术。",
      },
      principle: {
        architecture: d.title,
        mechanism: d.mechanism || d.markdownBody || "待补充详细运行机制。",
        dataFlow: ["输入", "核心处理", "输出"],
        inputOutput: { input: "待补充", output: "待补充" },
        steps: ["准备输入与前置条件", "执行核心逻辑", "验证结果与指标"],
        complexity: { time: "待补充", space: "待补充", note: "请结合具体数据规模分析。" },
        formulas: [],
      },
      visualization: {
        widgetType: "pipeline_steps",
        title: `${d.title} 步骤推演`,
        caption: "通过 CMS 自动生成的标准步骤视图。",
        steps: [
          { title: "输入", detail: "准备符合规范的数据与上下文。" },
          { title: "核心处理", detail: d.summary },
          { title: "输出与校验", detail: "记录指标并做异常兜底。" },
        ],
      },
      code: {
        scratch: { title: "原理示例", env: "Python 3.11+", language: "python", code: "# 请在后台编辑补充核心手写实现\nprint('AI Nexus')", io: "待补充", explanation: "基础原理演示" },
        framework: { title: "框架示例", env: "Python 3.11+", language: "python", code: "# 请补充主流框架调用方式", io: "待补充", explanation: "框架集成演示" },
        enterprise: { title: "工程示例", env: "Python 3.11+", language: "python", code: "# 请补充异常处理、日志与校验", io: "待补充", explanation: "生产级封装骨架" },
      },
      practice: {
        suitable: ["请补充适用场景"],
        unsuitable: ["请补充不适用场景"],
        selectionCriteria: d.selectionCriteria || "请结合业务 SLA、延迟与成本评估。",
        alternatives: [],
        pros: ["已纳入 AI Nexus 结构化知识体系"],
        cons: ["待补充局限性"],
        bottlenecks: ["待补充性能瓶颈"],
        troubleshooting: [],
        bestPractices: ["保持文档与官方技术版本同步"],
      },
      interview: [
        {
          dimension: "what",
          dimensionLabel: "它是什么",
          question: `请简要介绍 ${d.title} 的核心原理与适用场景。`,
          standardAnswer: d.summary,
          projectExample: "请结合实际项目说明落地过程。",
          commonMistakes: ["忽略适用边界与工程成本"],
          scoringRubric: ["准确描述核心概念（50%）", "给出合理选型与落地依据（50%）"],
          followUps: [],
        },
      ],
      meta: { relatedSlugs: [], alternativeSlugs: [], verifiedNote: "由管理员通过知识内容管理后台创建。" },
    };

    const [created] = await db
      .insert(knowledgeNodes)
      .values({
        domainId: d.domainId,
        topicId: d.topicId,
        slug: finalSlug,
        title: d.title,
        enTitle: d.enTitle,
        aliases: d.aliases,
        summary: d.summary,
        difficulty: d.difficulty,
        estimatedMinutes: d.estimatedMinutes,
        status: d.status,
        techVersion: d.techVersion,
        isCore: d.isCore,
        tags: d.tags,
        contentJson,
        markdownBody: d.markdownBody,
        currentVersion: 1,
        authorId: user!.id,
      })
      .returning();

    await db.insert(knowledgeVersions).values({
      nodeId: created.id,
      versionNumber: 1,
      changeSummary: "CMS 新建知识点",
      title: created.title,
      summary: created.summary,
      contentJson,
      markdownBody: created.markdownBody,
      techVersion: created.techVersion,
      status: created.status,
      editorId: user!.id,
    });

    await db.insert(knowledgeChunks).values({
      nodeId: created.id,
      chunkIndex: 0,
      sectionTitle: "摘要与正文",
      content: `${created.title} (${created.enTitle})。${created.summary} ${created.markdownBody.slice(0, 800)}`,
      tokenCount: Math.ceil(created.summary.length * 0.9),
      keywords: d.tags,
      embeddingJson: computeTextEmbedding(`${created.title} ${created.enTitle} ${created.summary}`, 48, "nexus-kb-v1"),
    });

    await recordAudit(user!.id, "knowledge:create", "knowledge_node", created.slug, { title: created.title });
    return NextResponse.json({ node: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/knowledge]", err);
    return NextResponse.json({ error: "创建知识点失败" }, { status: 500 });
  }
}
