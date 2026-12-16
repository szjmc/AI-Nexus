import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { knowledgeChunks, knowledgeNodes, chatSessions, chatMessages, modelConfigs } from "@/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";
import { computeTextEmbedding, cosineSimilarity, expandQueryTerms } from "@/lib/search-utils";
import { decryptSecret } from "@/lib/crypto";

export const dynamic = "force-dynamic";

const DEPTH_LABELS: Record<string, string> = {
  beginner: "零基础入门（通俗类比 + 避开复杂符号）",
  junior: "初级开发工程师（清晰概念 + 工程调用）",
  mid: "中级 AI 工程师（原理机制 + 选型权衡）",
  senior: "高级算法与架构工程师（公式/复杂度/生产故障与压测）",
};

const chatSchema = z.object({
  message: z.string().min(1, "请输入问题").max(4000),
  sessionId: z.number().int().positive().optional(),
  depthLevel: z.enum(["beginner", "junior", "mid", "senior"]).default("mid"),
  mode: z.enum(["explain", "formula", "debug", "compare", "socratic", "interview"]).default("explain"),
  contextType: z.string().max(40).default("global"),
  contextSlug: z.string().max(120).optional().nullable(),
  contextSnippet: z.string().max(1200).optional().default(""),
});

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ sessions: [], messages: [] });
    const { searchParams } = new URL(req.url);
    const sid = Number(searchParams.get("sessionId") || 0);
    const sessions = await db.select().from(chatSessions).where(eq(chatSessions.userId, user.id)).orderBy(desc(chatSessions.updatedAt)).limit(15);
    const messages = sid
      ? await db.select().from(chatMessages).where(eq(chatMessages.sessionId, sid)).orderBy(chatMessages.createdAt)
      : [];
    return NextResponse.json({ sessions, messages });
  } catch (err) {
    console.error("[GET /api/assistant]", err);
    return NextResponse.json({ error: "加载对话失败" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const parsed = chatSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数无效" }, { status: 400 });
    const d = parsed.data;
    const user = await getCurrentUser();

    // 1. RAG retrieve top 4 knowledge chunks from PostgreSQL
    const expanded = expandQueryTerms(`${d.message} ${d.contextSlug || ""}`);
    const qVec = computeTextEmbedding(expanded.join(" "), 48, "nexus-kb-v1");
    const rows = await db
      .select({
        chunk: knowledgeChunks,
        slug: knowledgeNodes.slug,
        title: knowledgeNodes.title,
        enTitle: knowledgeNodes.enTitle,
        contentJson: knowledgeNodes.contentJson,
      })
      .from(knowledgeChunks)
      .innerJoin(knowledgeNodes, eq(knowledgeChunks.nodeId, knowledgeNodes.id))
      .where(eq(knowledgeNodes.status, "published"));

    const ranked = rows
      .map((r) => {
        const sem = cosineSimilarity(qVec, r.chunk.embeddingJson || []);
        const textL = `${r.title} ${r.enTitle} ${r.chunk.content}`.toLowerCase();
        let kwBonus = 0;
        for (const t of expanded) {
          if (t.length >= 2 && textL.includes(t)) kwBonus += 0.14;
        }
        const ctxBonus = d.contextSlug && r.slug === d.contextSlug ? 0.35 : 0;
        return { ...r, score: Number((sem + Math.min(0.6, kwBonus) + ctxBonus).toFixed(3)) };
      })
      .sort((a, b) => b.score - a.score);

    // Deduplicate top chunks across nodes while keeping up to 2 from primary match
    const topChunks: typeof ranked = [];
    const seenNode = new Map<string, number>();
    for (const r of ranked) {
      const cnt = seenNode.get(r.slug) ?? 0;
      if (cnt >= (r.slug === d.contextSlug ? 2 : 1)) continue;
      topChunks.push(r);
      seenNode.set(r.slug, cnt + 1);
      if (topChunks.length >= 4) break;
    }

    const citations = topChunks.map((c) => ({
      slug: c.slug,
      title: c.title,
      section: c.chunk.sectionTitle,
      score: c.score,
    }));

    // 2. Check for live OpenAI-compatible config (user-saved or env OPENAI_API_KEY)
    let apiUrl = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1";
    let apiKey = process.env.OPENAI_API_KEY || "";
    let modelName = process.env.OPENAI_MODEL || "gpt-4o-mini";

    if (user) {
      const cfg = (
        await db.select().from(modelConfigs).where(and(eq(modelConfigs.userId, user.id), eq(modelConfigs.isDefault, true))).limit(1)
      )[0];
      if (cfg && cfg.apiKeyEncrypted) {
        apiKey = decryptSecret(cfg.apiKeyEncrypted);
        apiUrl = cfg.baseUrl || apiUrl;
        modelName = cfg.modelName || modelName;
      }
    }

    let reply = "";
    let engine = "nexus_rag_grounded";

    if (apiKey && /^https?:\/\//.test(apiUrl)) {
      try {
        const evidenceBlock = topChunks
          .map((c, i) => `[${i + 1}] 《${c.title} · ${c.chunk.sectionTitle}》\n${c.chunk.content}`)
          .join("\n\n");
        const sys = `你是 AI Nexus 平台的 AI 智能学习助手。当前讲解深度：${DEPTH_LABELS[d.depthLevel]}；互动模式：${d.mode}。
请优先依据下方平台知识库检索结果用中文回答（保留标准英文术语），并在关键结论处使用 [1][2] 标注引用。不得编造未证实的模型参数或论文。
${d.contextSnippet ? `\n【用户当前页面上下文】\n${d.contextSnippet}` : ""}
\n【平台知识库检索片段】\n${evidenceBlock}`;

        const resp = await fetch(`${apiUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: modelName,
            temperature: 0.3,
            max_tokens: 1000,
            messages: [
              { role: "system", content: sys },
              { role: "user", content: d.message },
            ],
          }),
          signal: AbortSignal.timeout(18000),
        });
        if (resp.ok) {
          const json = await resp.json();
          const txt = json?.choices?.[0]?.message?.content;
          if (typeof txt === "string" && txt.trim()) {
            reply = txt.trim();
            engine = `live_llm:${modelName}`;
          }
        }
      } catch {
        // Gracefully fall back to grounded RAG synthesizer
      }
    }

    if (!reply) {
      const primary = topChunks[0];
      const depthIntro =
        d.depthLevel === "beginner"
          ? "**入门视角**：先抓直观直觉——"
          : d.depthLevel === "senior"
          ? "**架构/算法进阶视角**：重点关注复杂度、显存/带宽瓶颈与生产权衡——"
          : "**工程实践视角**：";

      if (d.mode === "socratic" && primary) {
        const q0 = primary.contentJson?.interview?.[0];
        reply = `我们围绕 **《${primary.title}》** [1] 用苏格拉底式提问来逐步拆解你的问题：\n\n1. **核心追问**：${q0?.question || `在引入 ${primary.title} 之前，系统最突出的瓶颈是什么？`}\n2. **引导提示**：${primary.contentJson?.basics?.whyCreated || primary.chunk.content.slice(0, 140)} [1]\n3. **下一步思考**：如果你在生产环境中部署它，当输入规模翻 10 倍时哪一项资源（显存 / 延迟 / 成本）会最先告急？\n\n请先写出你的判断，我再逐点补充标准推导与反例！`;
      } else if (d.mode === "formula" && primary && primary.contentJson?.principle?.formulas?.[0]) {
        const f = primary.contentJson.principle.formulas[0];
        reply = `以下是 **《${primary.title}》** [1] 的核心公式推导要点：\n\n**${f.label}**\n\n$$${f.latex}$$\n\n- **计算实例**：${f.example}\n- **实际用途**：${f.usage}\n- **复杂度参考**：时间 \`${primary.contentJson.principle.complexity.time}\` · 空间 \`${primary.contentJson.principle.complexity.space}\` [1]\n\n${topChunks[1] ? `相关延伸可参考 **《${topChunks[1].title}》** [2]。` : ""}`;
      } else if (d.mode === "debug") {
        const ts = primary?.contentJson?.practice?.troubleshooting?.[0];
        reply = `针对你的排查问题「${d.message.slice(0, 60)}」，结合平台知识库给出优先排障路径：\n\n${
          ts
            ? `1. **典型现象**：${ts.symptom} [1]\n2. **常见根因**：${ts.cause}\n3. **建议修复**：${ts.fix}\n`
            : `1. **定位分层**：先判断是输入/数据分布问题、超参/精度问题，还是底层显存/网络超时问题 [1]。\n2. **最小复现**：用固定单条样本与低温（T=0）剥离随机性。\n`
        }\n${d.contextSnippet ? `> 已读取当前上下文片段：\`${d.contextSnippet.slice(0, 100)}...\`` : ""}\n\n${
          topChunks.slice(1, 3).map((c, i) => `- **关联排查文档**：《${c.title}》— ${c.chunk.sectionTitle} [${i + 2}]`).join("\n")
        }`;
      } else if (primary) {
        const points = topChunks
          .map((c, i) => `**${i + 1}. 《${c.title}》· ${c.chunk.sectionTitle}** [${i + 1}]\n${c.chunk.content.slice(0, 260)}${c.chunk.content.length > 260 ? "..." : ""}`)
          .join("\n\n");
        const bestPractice = primary.contentJson?.practice?.bestPractices?.[0];
        reply = `${depthIntro}${primary.contentJson?.basics?.what || primary.chunk.content.slice(0, 200)} [1]\n\n${points}\n\n${
          bestPractice ? `**工程关键建议**：${bestPractice} [1]` : ""
        }\n\n> 当前运行在 **AI Nexus 本地知识库 RAG 检索合成模式**（100% 依据站内已验证知识点，无编造）。如需接入外部实时大模型，请在「个人学习中心 → 模型配置」中添加加密 API Key。`;
      } else {
        reply = `暂未在当前知识库检索到高相关条目。建议换用标准英文术语（如 \`GQA\`、\`RRF\`、\`LoRA\`、\`MCP\`、\`PagedAttention\`）或直接浏览「AI 知识库」13 大领域目录。`;
      }
    }

    // 3. Persist conversation for logged-in users
    let sessionId = d.sessionId ?? null;
    if (user) {
      if (!sessionId) {
        const [created] = await db
          .insert(chatSessions)
          .values({
            userId: user.id,
            title: d.message.slice(0, 40),
            contextType: d.contextType,
            contextSlug: d.contextSlug ?? null,
            depthLevel: d.depthLevel,
          })
          .returning();
        sessionId = created.id;
      } else {
        await db.update(chatSessions).set({ updatedAt: new Date(), depthLevel: d.depthLevel }).where(eq(chatSessions.id, sessionId));
      }
      await db.insert(chatMessages).values([
        { sessionId, role: "user", content: d.message, citationsJson: [] },
        { sessionId, role: "assistant", content: reply, citationsJson: citations },
      ]);
    }

    return NextResponse.json({ sessionId, reply, citations, engine });
  } catch (err) {
    console.error("[POST /api/assistant]", err);
    return NextResponse.json({ error: "AI 助手响应异常" }, { status: 500 });
  }
}
