import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { questionBank, assessmentRecords, interviewSessions, interviewEvaluations, knowledgeNodes, masteryRecords } from "@/db/schema";
import { desc, eq, and } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";
import { tokenizeBilingual } from "@/lib/search-utils";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const domain = searchParams.get("domain");
    const qType = searchParams.get("type");
    const dimension = searchParams.get("dimension");

    const user = await getCurrentUser();
    const [questions, assessments, sessions] = await Promise.all([
      db
        .select({
          q: questionBank,
          nodeSlug: knowledgeNodes.slug,
          nodeTitle: knowledgeNodes.title,
        })
        .from(questionBank)
        .leftJoin(knowledgeNodes, eq(questionBank.nodeId, knowledgeNodes.id)),
      user
        ? db.select().from(assessmentRecords).where(eq(assessmentRecords.userId, user.id)).orderBy(desc(assessmentRecords.createdAt)).limit(60)
        : Promise.resolve([]),
      user
        ? db.select().from(interviewSessions).where(eq(interviewSessions.userId, user.id)).orderBy(desc(interviewSessions.updatedAt)).limit(10)
        : Promise.resolve([]),
    ]);

    const filtered = questions
      .filter((x) => (!domain ? true : x.q.domainSlug === domain))
      .filter((x) => (!qType ? true : x.q.questionType === qType))
      .filter((x) => (!dimension ? true : x.q.dimension === dimension))
      .map((x) => ({ ...x.q, nodeSlug: x.nodeSlug, nodeTitle: x.nodeTitle }));

    return NextResponse.json({ questions: filtered, assessments, sessions });
  } catch (err) {
    console.error("[GET /api/interview]", err);
    return NextResponse.json({ error: "加载面试题库失败" }, { status: 500 });
  }
}

const submitSchema = z.object({
  mode: z.enum(["quiz", "open_eval", "remove_wrong"]),
  questionId: z.number().int().positive(),
  userAnswer: z.string().max(4000).optional().default(""),
  targetRole: z.string().max(80).optional(),
});

export async function POST(req: Request) {
  try {
    const parsed = submitSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "参数无效" }, { status: 400 });
    const d = parsed.data;
    const user = await getCurrentUser();

    if (d.mode === "remove_wrong") {
      if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
      await db
        .update(assessmentRecords)
        .set({ isWrongBook: false })
        .where(and(eq(assessmentRecords.userId, user.id), eq(assessmentRecords.questionId, d.questionId)));
      return NextResponse.json({ ok: true });
    }

    const q = (await db.select().from(questionBank).where(eq(questionBank.id, d.questionId)).limit(1))[0];
    if (!q) return NextResponse.json({ error: "题目不存在" }, { status: 404 });

    let isCorrect = false;
    let score = 0;
    let feedback = "";

    if (q.questionType === "choice" || d.mode === "quiz") {
      const chosen = d.userAnswer.trim().toUpperCase().slice(0, 1);
      isCorrect = chosen === q.correctAnswer.trim().toUpperCase();
      score = isCorrect ? 100 : 0;
      feedback = isCorrect ? `回答正确！${q.standardAnswer}` : `回答有误，正确选项为 ${q.correctAnswer}。解析：${q.standardAnswer}`;
    } else {
      // Deterministic rubric-based semantic keyword coverage evaluation
      const refTokens = new Set(tokenizeBilingual(`${q.standardAnswer} ${q.scoringRubric.join(" ")}`).filter((t) => t.length >= 2));
      const ansTokens = new Set(tokenizeBilingual(d.userAnswer).filter((t) => t.length >= 2));
      let hits = 0;
      for (const t of refTokens) if (ansTokens.has(t)) hits++;
      const coverage = refTokens.size > 0 ? hits / Math.min(refTokens.size, 32) : 0;
      const lenBonus = Math.min(0.2, d.userAnswer.trim().length / 450);
      score = d.userAnswer.trim().length < 10 ? 15 : Math.min(96, Math.round((coverage * 0.8 + lenBonus) * 100));
      isCorrect = score >= 65;
      feedback =
        score >= 80
          ? `要点覆盖充分（教学规则估算 ${score} 分）。建议补充具体量化公式或线上故障排查细节以冲刺高分。`
          : score >= 60
          ? `核心方向正确（教学规则估算 ${score} 分），但部分关键术语/权衡维度遗漏，请对照下方评分标准与递进追问完善。`
          : `回答偏简略或遗漏核心要点（教学规则估算 ${score} 分），建议先阅读标准回答并重答一次。`;
    }

    if (user) {
      await db.insert(assessmentRecords).values({
        userId: user.id,
        questionId: q.id,
        userAnswer: d.userAnswer,
        isCorrect,
        score,
        feedback,
        isWrongBook: !isCorrect,
      });

      if (d.mode === "open_eval") {
        const [sess] = await db
          .insert(interviewSessions)
          .values({
            userId: user.id,
            targetRole: d.targetRole || user.targetRole || "AI 应用开发工程师",
            topicFocus: q.domainSlug,
            difficulty: q.difficulty,
            status: "completed",
            overallScore: score,
            transcriptJson: [
              { role: "interviewer", text: q.prompt },
              { role: "candidate", text: d.userAnswer },
            ],
          })
          .returning();

        await db.insert(interviewEvaluations).values({
          sessionId: sess.id,
          questionId: q.id,
          score,
          dimensionScoresJson: { principle: score, depth: Math.max(40, score - 5), practice: Math.min(98, score + 3) },
          strengths: isCorrect ? "准确命中核心知识点关键词与逻辑方向。" : "已尝试围绕问题展开思考。",
          weaknesses: isCorrect ? "可进一步结合真实量化指标与权衡边界。" : "缺少关键原理细节与工程落地取舍。",
          followUpPrompt: q.followUpsJson[0]?.q ?? "",
        });
      }

      // Sync mastery quizPassed flag if correct
      if (isCorrect && q.nodeId) {
        const cur = (
          await db.select().from(masteryRecords).where(and(eq(masteryRecords.userId, user.id), eq(masteryRecords.nodeId, q.nodeId))).limit(1)
        )[0];
        if (cur) {
          const nextLvl = cur.level === "unlearned" || cur.level === "aware" ? "understood" : cur.level;
          await db.update(masteryRecords).set({ quizPassed: true, level: nextLvl, score: Math.max(cur.score, 75), updatedAt: new Date() }).where(eq(masteryRecords.id, cur.id));
        } else {
          await db.insert(masteryRecords).values({
            userId: user.id,
            nodeId: q.nodeId,
            level: "understood",
            score: 75,
            quizPassed: true,
            nextReviewAt: new Date(Date.now() + 3 * 86400 * 1000),
          });
        }
      }
    }

    return NextResponse.json({
      isCorrect,
      score,
      feedback,
      correctAnswer: q.correctAnswer,
      standardAnswer: q.standardAnswer,
      projectExample: q.projectExample,
      commonMistakes: q.commonMistakes,
      scoringRubric: q.scoringRubric,
      followUps: q.followUpsJson,
      savedToProfile: Boolean(user),
    });
  } catch (err) {
    console.error("[POST /api/interview]", err);
    return NextResponse.json({ error: "评估提交失败" }, { status: 500 });
  }
}
