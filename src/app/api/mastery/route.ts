import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { masteryRecords, learningRecords, knowledgeNodes } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";

const LEVEL_SCORE: Record<string, number> = {
  unlearned: 0,
  aware: 35,
  understood: 62,
  implementable: 80,
  production: 92,
  teachable: 98,
};

const LEVEL_INTERVAL_DAYS: Record<string, number> = {
  unlearned: 1,
  aware: 1,
  understood: 3,
  implementable: 7,
  production: 14,
  teachable: 30,
};

const schema = z.object({
  nodeSlug: z.string().min(1),
  level: z.enum(["unlearned", "aware", "understood", "implementable", "production", "teachable"]).optional(),
  action: z.enum(["read", "lab", "quiz", "note", "review"]).default("read"),
  durationSeconds: z.number().int().min(0).max(7200).optional().default(0),
  lastSection: z.string().max(40).optional(),
  quizPassed: z.boolean().optional(),
  labCompleted: z.boolean().optional(),
  taskCompleted: z.boolean().optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "请先登录以保存个人掌握度与学习进度" }, { status: 401 });
    }
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "参数无效" }, { status: 400 });
    const d = parsed.data;

    const node = (await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.slug, d.nodeSlug)).limit(1))[0];
    if (!node) return NextResponse.json({ error: "知识点不存在" }, { status: 404 });

    // Upsert learning record
    const existingRec = (
      await db
        .select()
        .from(learningRecords)
        .where(and(eq(learningRecords.userId, user.id), eq(learningRecords.nodeId, node.id)))
        .limit(1)
    )[0];

    if (existingRec) {
      await db
        .update(learningRecords)
        .set({
          action: d.action,
          durationSeconds: existingRec.durationSeconds + d.durationSeconds,
          lastSection: d.lastSection ?? existingRec.lastSection,
          progressPercent: d.level ? Math.max(existingRec.progressPercent, LEVEL_SCORE[d.level]) : Math.min(100, existingRec.progressPercent + 15),
          updatedAt: new Date(),
        })
        .where(eq(learningRecords.id, existingRec.id));
    } else {
      await db.insert(learningRecords).values({
        userId: user.id,
        nodeId: node.id,
        action: d.action,
        durationSeconds: Math.max(60, d.durationSeconds),
        progressPercent: d.level ? LEVEL_SCORE[d.level] : 25,
        lastSection: d.lastSection ?? "basics",
      });
    }

    // Upsert mastery record (only update level when explicitly provided or verified by quiz/lab/task)
    const cur = (
      await db
        .select()
        .from(masteryRecords)
        .where(and(eq(masteryRecords.userId, user.id), eq(masteryRecords.nodeId, node.id)))
        .limit(1)
    )[0];

    const quizPassed = d.quizPassed ?? cur?.quizPassed ?? false;
    const labCompleted = d.labCompleted ?? cur?.labCompleted ?? false;
    const taskCompleted = d.taskCompleted ?? cur?.taskCompleted ?? false;
    const targetLevel = d.level ?? cur?.level ?? "aware";
    const intervalDays = LEVEL_INTERVAL_DAYS[targetLevel] ?? 3;
    const reviewCount = (cur?.reviewCount ?? 0) + (d.action === "review" ? 1 : 0);
    const nextReviewAt = new Date(Date.now() + intervalDays * Math.max(1, reviewCount * 0.8) * 86400 * 1000);
    const score = Math.min(
      100,
      Math.max(
        LEVEL_SCORE[targetLevel] ?? 35,
        (quizPassed ? 25 : 0) + (labCompleted ? 25 : 0) + (taskCompleted ? 20 : 0) + 25
      )
    );

    let saved;
    if (cur) {
      [saved] = await db
        .update(masteryRecords)
        .set({ level: targetLevel, score, quizPassed, labCompleted, taskCompleted, reviewCount, nextReviewAt, updatedAt: new Date() })
        .where(eq(masteryRecords.id, cur.id))
        .returning();
    } else {
      [saved] = await db
        .insert(masteryRecords)
        .values({ userId: user.id, nodeId: node.id, level: targetLevel, score, quizPassed, labCompleted, taskCompleted, reviewCount: 1, nextReviewAt })
        .returning();
    }

    return NextResponse.json({ mastery: saved });
  } catch (err) {
    console.error("[POST /api/mastery]", err);
    return NextResponse.json({ error: "更新掌握度失败" }, { status: 500 });
  }
}
