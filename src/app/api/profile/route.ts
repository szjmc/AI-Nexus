import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  bookmarks,
  notes,
  modelConfigs,
  masteryRecords,
  assessmentRecords,
  questionBank,
  knowledgeNodes,
  knowledgeDomains,
  users,
  experimentRuns,
  experiments,
} from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { getActiveOrDemoUser, getCurrentUser, recordAudit } from "@/lib/auth";
import { encryptSecret, decryptSecret, maskApiKey } from "@/lib/crypto";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user, isDemoPreview } = await getActiveOrDemoUser(true);
    if (!user) return NextResponse.json({ user: null, isDemoPreview: false });

    const [bms, userNotes, configs, masteries, wrongRows, runs] = await Promise.all([
      db.select().from(bookmarks).where(eq(bookmarks.userId, user.id)).orderBy(desc(bookmarks.createdAt)),
      db
        .select({ note: notes, nodeSlug: knowledgeNodes.slug, nodeTitle: knowledgeNodes.title })
        .from(notes)
        .leftJoin(knowledgeNodes, eq(notes.nodeId, knowledgeNodes.id))
        .where(eq(notes.userId, user.id))
        .orderBy(desc(notes.updatedAt)),
      isDemoPreview
        ? Promise.resolve([])
        : db.select().from(modelConfigs).where(eq(modelConfigs.userId, user.id)).orderBy(desc(modelConfigs.updatedAt)),
      db
        .select({
          m: masteryRecords,
          slug: knowledgeNodes.slug,
          title: knowledgeNodes.title,
          domainName: knowledgeDomains.name,
          domainSlug: knowledgeDomains.slug,
        })
        .from(masteryRecords)
        .innerJoin(knowledgeNodes, eq(masteryRecords.nodeId, knowledgeNodes.id))
        .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
        .where(eq(masteryRecords.userId, user.id))
        .orderBy(desc(masteryRecords.updatedAt)),
      db
        .select({ rec: assessmentRecords, prompt: questionBank.prompt, standardAnswer: questionBank.standardAnswer, domainSlug: questionBank.domainSlug })
        .from(assessmentRecords)
        .innerJoin(questionBank, eq(assessmentRecords.questionId, questionBank.id))
        .where(and(eq(assessmentRecords.userId, user.id), eq(assessmentRecords.isWrongBook, true)))
        .orderBy(desc(assessmentRecords.createdAt))
        .limit(30),
      db
        .select({ run: experimentRuns, expName: experiments.name, expSlug: experiments.slug })
        .from(experimentRuns)
        .innerJoin(experiments, eq(experimentRuns.experimentId, experiments.id))
        .where(eq(experimentRuns.userId, user.id))
        .orderBy(desc(experimentRuns.createdAt))
        .limit(12),
    ]);

    return NextResponse.json({
      user,
      isDemoPreview,
      bookmarks: bms,
      notes: userNotes.map((x) => ({ ...x.note, nodeSlug: x.nodeSlug, nodeTitle: x.nodeTitle })),
      modelConfigs: configs.map((c) => ({
        id: c.id,
        name: c.name,
        provider: c.provider,
        baseUrl: c.baseUrl,
        modelName: c.modelName,
        isDefault: c.isDefault,
        maxTokens: c.maxTokens,
        temperature: c.temperature,
        maskedKey: c.apiKeyEncrypted ? maskApiKey(decryptSecret(c.apiKeyEncrypted)) : "",
      })),
      masteries: masteries.map((x) => ({ ...x.m, slug: x.slug, title: x.title, domainName: x.domainName, domainSlug: x.domainSlug })),
      wrongBook: wrongRows.map((x) => ({ ...x.rec, prompt: x.prompt, standardAnswer: x.standardAnswer, domainSlug: x.domainSlug })),
      experimentRuns: runs.map((x) => ({ ...x.run, expName: x.expName, expSlug: x.expSlug })),
    });
  } catch (err) {
    console.error("[GET /api/profile]", err);
    return NextResponse.json({ error: "加载个人中心失败" }, { status: 500 });
  }
}

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggle_bookmark"),
    targetType: z.string().default("node"),
    targetId: z.string().min(1),
    title: z.string().min(1).max(160),
    route: z.string().min(1).max(200),
  }),
  z.object({
    action: z.literal("save_note"),
    id: z.number().int().positive().optional(),
    nodeSlug: z.string().optional(),
    title: z.string().min(1).max(120),
    content: z.string().min(1).max(8000),
  }),
  z.object({ action: z.literal("delete_note"), id: z.number().int().positive() }),
  z.object({
    action: z.literal("save_model_config"),
    name: z.string().min(1).max(80),
    provider: z.string().default("openai_compatible"),
    baseUrl: z.string().url("请输入有效的 Base URL"),
    modelName: z.string().min(1).max(80),
    apiKey: z.string().min(4, "请输入 API Key"),
    isDefault: z.boolean().default(true),
  }),
  z.object({ action: z.literal("delete_model_config"), id: z.number().int().positive() }),
  z.object({
    action: z.literal("update_profile"),
    displayName: z.string().min(1).max(60),
    targetRole: z.string().max(60),
    dailyGoalMinutes: z.number().int().min(10).max(480),
    bio: z.string().max(300).optional().default(""),
  }),
]);

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
    const parsed = actionSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    const d = parsed.data;

    if (d.action === "toggle_bookmark") {
      const existing = await db
        .select()
        .from(bookmarks)
        .where(and(eq(bookmarks.userId, user.id), eq(bookmarks.targetType, d.targetType), eq(bookmarks.targetId, d.targetId)))
        .limit(1);
      if (existing[0]) {
        await db.delete(bookmarks).where(eq(bookmarks.id, existing[0].id));
        return NextResponse.json({ bookmarked: false });
      }
      await db.insert(bookmarks).values({ userId: user.id, targetType: d.targetType, targetId: d.targetId, title: d.title, route: d.route });
      return NextResponse.json({ bookmarked: true });
    }

    if (d.action === "save_note") {
      let nodeId: number | null = null;
      if (d.nodeSlug) {
        const n = (await db.select({ id: knowledgeNodes.id }).from(knowledgeNodes).where(eq(knowledgeNodes.slug, d.nodeSlug)).limit(1))[0];
        nodeId = n?.id ?? null;
      }
      if (d.id) {
        const [updated] = await db
          .update(notes)
          .set({ title: d.title, content: d.content, updatedAt: new Date() })
          .where(and(eq(notes.id, d.id), eq(notes.userId, user.id)))
          .returning();
        return NextResponse.json({ note: updated });
      }
      const [created] = await db.insert(notes).values({ userId: user.id, nodeId, title: d.title, content: d.content }).returning();
      return NextResponse.json({ note: created }, { status: 201 });
    }

    if (d.action === "delete_note") {
      await db.delete(notes).where(and(eq(notes.id, d.id), eq(notes.userId, user.id)));
      return NextResponse.json({ ok: true });
    }

    if (d.action === "save_model_config") {
      if (d.isDefault) {
        await db.update(modelConfigs).set({ isDefault: false }).where(eq(modelConfigs.userId, user.id));
      }
      const [created] = await db
        .insert(modelConfigs)
        .values({
          userId: user.id,
          name: d.name,
          provider: d.provider,
          baseUrl: d.baseUrl,
          modelName: d.modelName,
          apiKeyEncrypted: encryptSecret(d.apiKey),
          isDefault: d.isDefault,
        })
        .returning({ id: modelConfigs.id, name: modelConfigs.name, modelName: modelConfigs.modelName });
      await recordAudit(user.id, "model_config:create", "model_config", created.id, { provider: d.provider, modelName: d.modelName });
      return NextResponse.json({ config: created }, { status: 201 });
    }

    if (d.action === "delete_model_config") {
      await db.delete(modelConfigs).where(and(eq(modelConfigs.id, d.id), eq(modelConfigs.userId, user.id)));
      return NextResponse.json({ ok: true });
    }

    if (d.action === "update_profile") {
      await db
        .update(users)
        .set({ displayName: d.displayName, targetRole: d.targetRole, dailyGoalMinutes: d.dailyGoalMinutes, bio: d.bio, updatedAt: new Date() })
        .where(eq(users.id, user.id));
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[POST /api/profile]", err);
    return NextResponse.json({ error: "操作失败" }, { status: 500 });
  }
}
