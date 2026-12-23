"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { X, Send, Bot, Loader2, BookOpen, Trash2, Sparkles } from "lucide-react";
import { useApp } from "./providers";
import { RichMarkdown } from "./math-text";

interface ChatMsg {
  role: "user" | "assistant";
  content: string;
  citations?: { slug: string; title: string; section: string; score: number }[];
  engine?: string;
}

const DEPTH_OPTIONS = [
  { id: "beginner", label: "零基础" },
  { id: "junior", label: "初级开发" },
  { id: "mid", label: "中级 AI" },
  { id: "senior", label: "高级架构" },
] as const;

const MODE_OPTIONS = [
  { id: "explain", label: "概念解释" },
  { id: "formula", label: "公式推导" },
  { id: "debug", label: "错误排查" },
  { id: "compare", label: "选型咨询" },
  { id: "socratic", label: "苏格拉底" },
  { id: "interview", label: "模拟面试" },
] as const;

export function AssistantDrawer() {
  const {
    assistantOpen,
    setAssistantOpen,
    assistantContext,
    pendingPrompt,
    clearPendingPrompt,
  } = useApp();

  const [depth, setDepth] = useState<"beginner" | "junior" | "mid" | "senior">("mid");
  const [mode, setMode] = useState<"explain" | "formula" | "debug" | "compare" | "socratic" | "interview">("explain");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: "assistant",
      content:
        "你好，我是 **AI Nexus 智能学习助手**。我会自动感知你当前浏览的知识点或实验上下文，优先基于站内知识库进行 **RAG 检索** 并标注引用来源。\n\n试试切换上方「讲解深度」与「互动模式」（如苏格拉底提问、公式推导、错误排查）。",
    },
  ]);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const sendMessage = useCallback(
    async (text: string, overrideMode?: typeof mode) => {
      const trimmed = text.trim();
      if (!trimmed || loading) return;
      const activeMode = overrideMode ?? mode;
      if (overrideMode) setMode(overrideMode);
      setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
      setInput("");
      setLoading(true);
      try {
        const res = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            sessionId: sessionId ?? undefined,
            depthLevel: depth,
            mode: activeMode,
            contextType: assistantContext.type,
            contextSlug: assistantContext.slug,
            contextSnippet: assistantContext.snippet || "",
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setMessages((prev) => [...prev, { role: "assistant", content: `请求失败：${data.error || "请稍后重试"}` }]);
          return;
        }
        if (data.sessionId) setSessionId(data.sessionId);
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.reply, citations: data.citations || [], engine: data.engine },
        ]);
      } catch {
        setMessages((prev) => [...prev, { role: "assistant", content: "网络异常，未能连接到学习助手服务。" }]);
      } finally {
        setLoading(false);
      }
    },
    [loading, mode, sessionId, depth, assistantContext]
  );

  useEffect(() => {
    if (!assistantOpen || !pendingPrompt || loading) return;
    const prompt = pendingPrompt;
    const timer = window.setTimeout(() => {
      void sendMessage(prompt.text, prompt.mode);
      clearPendingPrompt();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [assistantOpen, pendingPrompt, clearPendingPrompt, loading, sendMessage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  if (!assistantOpen) return null;

  /* §22 上下文感知快捷动作：按页面类型提供不同能力，动作直接驱动真实 RAG/LLM 引擎 */
  const CONTEXT_ACTIONS: Record<string, { label: string; mode?: "explain" | "formula" | "debug" | "compare" | "socratic" | "interview"; prompt: string }[]> = {
    knowledge: [
      { label: "解释概念", mode: "explain", prompt: `请用直观例子讲清 ${assistantContext.title || "当前知识点"} 的核心概念。` },
      { label: "类比讲解", mode: "explain", prompt: `用一个生活中的类比讲清 ${assistantContext.title || "当前知识点"}，再回到严格定义。` },
      { label: "原理推导", mode: "formula", prompt: `请一步步推导 ${assistantContext.title || "当前知识点"} 的核心公式与复杂度。` },
    ],
    lab: [
      { label: "解释参数", mode: "explain", prompt: `解释当前实验 ${assistantContext.title || ""} 中各参数的含义与取值影响。` },
      { label: "分析结果", mode: "debug", prompt: `基于当前实验结果分析：结果是否符合预期？偏差可能来自哪里？` },
      { label: "实验建议", mode: "socratic", prompt: `基于当前实验参数与结果，提出 2-3 个值得尝试的对照实验并说明验证目标。` },
    ],
    code: [
      { label: "分析错误", mode: "debug", prompt: `帮我分析当前代码中的报错或潜在问题，给出定位思路。` },
      { label: "分阶段提示", mode: "socratic", prompt: `不要直接给答案，针对当前代码任务给我分阶段提示，一步步引导我完成。` },
      { label: "代码审查", mode: "debug", prompt: `请审查当前代码：指出正确性问题、可读性问题与可以优化的点。` },
    ],
    project: [
      { label: "业务分析", mode: "explain", prompt: `帮我分析当前项目任务的业务背景、真实诉求与验收要点。` },
      { label: "架构指导", mode: "compare", prompt: `针对当前项目任务，给出可选架构方案与权衡（含风险与实施成本）。` },
      { label: "故障定位", mode: "debug", prompt: `当前项目出现故障，请按日志、调用链、配置、数据状态的顺序带我定位问题。` },
    ],
    interview: [
      { label: "动态追问", mode: "interview", prompt: `就我刚才的回答继续追问，深入考察我的理解深度。` },
      { label: "回答评价", mode: "interview", prompt: `从技术准确性、完整性、表达逻辑三个维度评价我的上一回答，并给出改进点。` },
      { label: "表达优化", mode: "interview", prompt: `帮我把回答组织成更有结构的表达：结论先行，分点展开，控制时长。` },
    ],
    paths: [
      { label: "路线规划", mode: "explain", prompt: `根据我的目标，帮我规划接下来 4 周的学习顺序并说明理由。` },
      { label: "薄弱点分析", mode: "socratic", prompt: `基于我的学习记录，指出最可能的知识盲区并给出补强顺序。` },
    ],
    home: [
      { label: "学习计划", mode: "explain", prompt: `根据我的学习目标和当前进度，帮我生成今日可执行的学习计划。` },
      { label: "知识盲区", mode: "socratic", prompt: `分析我当前学习记录中的薄弱点，按优先级给出复习建议。` },
      { label: "复习建议", mode: "explain", prompt: `根据遗忘曲线和我的学习记录，给出今天的复习清单。` },
    ],
    train: [
      { label: "出题训练", mode: "interview", prompt: `围绕我最近学习的知识点出 3 道由浅入深的口述题，并给出评分要点。` },
      { label: "错题讲解", mode: "explain", prompt: `讲解我最近答错的题目涉及的知识盲区，用例子补强。` },
    ],
    compare: [
      { label: "推荐依据", mode: "compare", prompt: `解释当前技术选型的推荐依据与适用边界，哪些约束变化会改变结论？` },
      { label: "架构差异", mode: "compare", prompt: `对比候选方案的架构差异、实施成本与技术风险。` },
    ],
    graph: [
      { label: "学习路径", mode: "explain", prompt: `基于当前知识图谱，给我一条从当前节点到目标能力的最短学习路径。` },
      { label: "前置梳理", mode: "explain", prompt: `梳理当前知识点的前置依赖，哪些必须先掌握？` },
    ],
    profile: [
      { label: "学习计划", mode: "explain", prompt: `根据我的学习记录和掌握度，帮我制定下一步学习计划。` },
      { label: "复习建议", mode: "explain", prompt: `根据遗忘曲线和我的学习记录，给出今天的复习清单。` },
    ],
    labs: [
      { label: "选实验", mode: "explain", prompt: `根据我的学习目标，推荐我应该先做哪个实验，为什么？` },
    ],
    global: [
      { label: "学习计划", mode: "explain", prompt: "根据我的学习目标和当前进度，帮我生成今日可执行的学习计划。" },
      { label: "知识盲区", mode: "socratic", prompt: "分析我当前学习记录中的薄弱点，按优先级给出复习建议。" },
      { label: "选型咨询", mode: "compare", prompt: "我有一个业务场景需要技术选型，帮我列出决策维度和候选方案。" },
    ],
  };

  const actions = CONTEXT_ACTIONS[assistantContext.type] ?? CONTEXT_ACTIONS.global;
  const quickPrompts = assistantContext.title
    ? [
        `用直观例子讲清 ${assistantContext.title}`,
        `${assistantContext.title} 的核心公式与复杂度`,
        `围绕 ${assistantContext.title} 对我发起苏格拉底追问`,
      ]
    : [
        "GQA 和 MLA 相比 MHA 省了多少 KV Cache？",
        "MCP 和 Function Calling 有什么区别？",
        "RAG 和 LoRA 微调应该怎么选？",
      ];

  return (
    <aside id="assistant-drawer" aria-label="AI 智能学习助手" className="nx-drawer fixed right-0 top-16 z-[60] flex h-[calc(100vh-4rem)] w-full max-w-[440px] flex-col border-l border-[var(--border-strong)]">
      <div className="flex items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[var(--accent)] text-white shrink-0">
            <Bot className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xs font-semibold text-[var(--text-primary)]">AI 智能学习助手 · RAG</h2>
            <p className="truncate text-[10.5px] text-[var(--text-muted)]">
              {assistantContext.title ? `当前上下文：${assistantContext.title}` : "全局知识库上下文"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            title="新建对话"
            onClick={() => {
              setSessionId(null);
              setMessages([messages[0]]);
            }}
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setAssistantOpen(false)}
            aria-label="关闭 AI 助手"
            className="rounded p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="space-y-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/60 px-4 py-2.5">
        <div className="flex items-center gap-1">
          <span className="text-[10.5px] text-[var(--text-muted)] w-9 shrink-0">深度</span>
          <div className="flex flex-1 gap-1">
            {DEPTH_OPTIONS.map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDepth(d.id)}
                aria-pressed={depth === d.id}
                className={`flex-1 rounded px-1.5 py-1 text-[10.5px] font-medium transition-colors ${
                  depth === d.id
                    ? "bg-[var(--accent)] text-white"
                    : "border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <span className="text-[10.5px] text-[var(--text-muted)] w-9 shrink-0">模式</span>
          <div className="flex flex-1 flex-wrap gap-1">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                aria-pressed={mode === m.id}
                className={`rounded px-2 py-0.5 text-[10.5px] transition-colors ${
                  mode === m.id
                    ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium border border-[var(--accent)]/40"
                    : "border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[92%] rounded-lg px-3 py-2.5 text-xs ${
                m.role === "user"
                  ? "bg-[var(--accent)] text-white"
                  : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
              }`}
            >
              {m.role === "user" ? (
                <p className="whitespace-pre-wrap leading-relaxed text-[13px]">{m.content}</p>
              ) : (
                <>
                  <RichMarkdown content={m.content} className="text-[12.5px] [&_p]:text-[12.5px] [&_li]:text-[12.5px]" />
                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-2.5 border-t border-[var(--border-default)] pt-2">
                      <p className="mb-1 text-[10px] font-medium text-[var(--text-muted)] flex items-center gap-1">
                        <BookOpen className="h-3 w-3" /> 引用来源（点击跳转）：
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {m.citations.map((c, ci) => (
                          <Link
                            key={`${c.slug}-${ci}`}
                            href={`/knowledge/${c.slug}`}
                            onClick={() => setAssistantOpen(false)}
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--accent-text)] hover:border-[var(--accent)]"
                          >
                            <span className="font-mono font-semibold">[{ci + 1}]</span>
                            <span className="max-w-[140px] truncate">{c.title}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-muted)] w-fit">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" /> 正在检索知识库并组织回答...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] p-3 space-y-2">
        {/* §22 页面级快捷动作：随上下文切换 */}
        <div className="flex flex-wrap gap-1">
          <span className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2 py-1 text-[10px] font-medium text-[var(--accent-text)]">
            {assistantContext.title ? `上下文：${assistantContext.title}` : "全局上下文"}
          </span>
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => sendMessage(a.prompt, a.mode)}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)]/40 px-2.5 py-1 text-[10.5px] font-medium text-[var(--accent-text)] hover:border-[var(--accent)] disabled:opacity-50"
            >
              <Sparkles className="h-2.5 w-2.5 shrink-0" />
              {a.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {quickPrompts.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => sendMessage(qp)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] max-w-full truncate"
            >
              <Sparkles className="h-2.5 w-2.5 shrink-0 text-[var(--accent)]" />
              <span className="truncate">{qp}</span>
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="flex items-end gap-2"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                sendMessage(input);
              }
            }}
            placeholder="提问概念、公式、代码报错或架构选型（Enter 发送）..."
            className="flex-1 resize-none rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 shrink-0"
            aria-label="发送消息"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </aside>
  );
}
