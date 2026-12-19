import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { experiments, experimentRuns, experimentSteps, masteryRecords, knowledgeNodes } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { getActiveOrDemoUser, getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const slug = searchParams.get("experiment");
    const runIdParam = searchParams.get("id");
    const limit = Math.min(30, Math.max(1, Number(searchParams.get("limit") || 15)));

    const user = await getCurrentUser();
    if (!user) return runIdParam ? NextResponse.json({ error: "请登录后恢复实验记录" }, { status: 401 }) : NextResponse.json({ runs: [] });

    if (runIdParam) {
      const runId = Number(runIdParam);
      if (!Number.isSafeInteger(runId) || runId < 1) return NextResponse.json({ error: "实验记录 ID 无效" }, { status: 400 });
      const row = (await db
        .select({ run: experimentRuns, experimentSlug: experiments.slug, experimentName: experiments.name })
        .from(experimentRuns)
        .innerJoin(experiments, eq(experimentRuns.experimentId, experiments.id))
        .where(and(eq(experimentRuns.id, runId), eq(experimentRuns.userId, user.id)))
        .limit(1))[0];
      if (!row) return NextResponse.json({ error: "未找到该账户下的实验记录" }, { status: 404 });
      return NextResponse.json({ run: { ...row.run, experimentSlug: row.experimentSlug, experimentName: row.experimentName } });
    }

    const filters = [eq(experimentRuns.userId, user.id)];
    if (slug) filters.push(eq(experiments.slug, slug));
    const rows = await db
      .select({
        run: experimentRuns,
        experimentSlug: experiments.slug,
        experimentName: experiments.name,
      })
      .from(experimentRuns)
      .innerJoin(experiments, eq(experimentRuns.experimentId, experiments.id))
      .where(and(...filters))
      .orderBy(desc(experimentRuns.createdAt))
      .limit(limit);

    return NextResponse.json({
      runs: rows.map((r) => ({ ...r.run, experimentSlug: r.experimentSlug, experimentName: r.experimentName })),
    });
  } catch (err) {
    console.error("[GET /api/experiments/runs]", err);
    return NextResponse.json({ error: "加载实验记录失败" }, { status: 500 });
  }
}

const createRunSchema = z.object({
  experimentSlug: z.string().min(1),
  title: z.string().min(1).max(120).optional(),
  mode: z.string().default("educational_sim"),
  inputJson: z.record(z.string(), z.unknown()).default({}),
  configJson: z.record(z.string(), z.unknown()).default({}),
  outputJson: z.record(z.string(), z.unknown()).default({}),
  metricsJson: z.record(z.string(), z.unknown()).default({}),
  durationMs: z.number().int().min(0).default(0),
  relatedNodeSlug: z.string().optional(),
  steps: z
    .array(
      z.object({
        stepIndex: z.number().int(),
        stepName: z.string(),
        status: z.string().default("completed"),
        score: z.number().optional(),
        durationMs: z.number().int().default(0),
        inputJson: z.record(z.string(), z.unknown()).optional(),
        outputJson: z.record(z.string(), z.unknown()).optional(),
        errorMessage: z.string().optional(),
      })
    )
    .optional()
    .default([]),
});

export async function POST(req: Request) {
  try {
    const parsed = createRunSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "实验参数无效" }, { status: 400 });
    const d = parsed.data;

    const exp = (await db.select().from(experiments).where(eq(experiments.slug, d.experimentSlug)).limit(1))[0];
    if (!exp) return NextResponse.json({ error: "实验类型不存在" }, { status: 404 });

    const authUser = await getCurrentUser();
    const { user: fallbackUser } = await getActiveOrDemoUser(true);
    const activeUser = authUser ?? fallbackUser;

    const [created] = await db
      .insert(experimentRuns)
      .values({
        experimentId: exp.id,
        userId: activeUser?.id ?? null,
        title: d.title || `${exp.name} · ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}`,
        mode: d.mode,
        inputJson: d.inputJson,
        configJson: d.configJson,
        outputJson: d.outputJson,
        metricsJson: d.metricsJson,
        durationMs: d.durationMs,
        status: "completed",
      })
      .returning();

    if (d.steps.length > 0) {
      await db.insert(experimentSteps).values(
        d.steps.slice(0, 20).map((s) => ({
          runId: created.id,
          stepIndex: s.stepIndex,
          stepName: s.stepName,
          status: s.status,
          score: s.score ?? null,
          durationMs: s.durationMs,
          inputJson: s.inputJson ?? {},
          outputJson: s.outputJson ?? {},
          errorMessage: s.errorMessage ?? null,
        }))
      );
    }

    // Mark labCompleted on logged-in user's mastery record if requested
    if (authUser && d.relatedNodeSlug) {
      const node = (await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.slug, d.relatedNodeSlug)).limit(1))[0];
      if (node) {
        const cur = (
          await db
            .select()
            .from(masteryRecords)
            .where(and(eq(masteryRecords.userId, authUser.id), eq(masteryRecords.nodeId, node.id)))
            .limit(1)
        )[0];
        if (cur) {
          const nextLevel = cur.level === "unlearned" || cur.level === "aware" ? "understood" : cur.level;
          await db
            .update(masteryRecords)
            .set({ labCompleted: true, level: nextLevel, score: Math.max(cur.score, 72), updatedAt: new Date() })
            .where(eq(masteryRecords.id, cur.id));
        } else {
          await db.insert(masteryRecords).values({
            userId: authUser.id,
            nodeId: node.id,
            level: "understood",
            score: 72,
            labCompleted: true,
            nextReviewAt: new Date(Date.now() + 3 * 86400 * 1000),
          });
        }
      }
    }

    return NextResponse.json({ run: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/experiments/runs]", err);
    return NextResponse.json({ error: "保存实验记录失败" }, { status: 500 });
  }
}
