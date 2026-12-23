"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Compass,
  Cpu,
  GraduationCap,
  History,
  Layers3,
  Play,
  RefreshCw,
  Search,
  Target,
  Wrench,
} from "lucide-react";
import { z } from "zod";
import { useApp } from "@/components/providers";
import { Alert, Badge, Button, CardSection, EmptyState, LoadingState, Progress } from "@/components/ui";
import { questionSchema, sessionsFromJournal, type Question } from "@/lib/interview/training";
import { emptyJournal, type LearningJournal } from "@/lib/learning/model";
import { readJournal, subscribeJournal } from "@/lib/learning/store";
import { vault } from "@/runtime/storage";

/* ---------- 页面目标（§17）：把知识测验 / 面试题库 / 专项训练 / 错题复习
   汇总为「单题沉浸式训练」入口。所有计数来自真实题库与本机学习事件，
   规则评分与真实 AI 评价严格区分，不冒充。 ---------- */

interface WrongItem {
  question: Question;
  answeredAt: number;
  missing: string[];
}

interface CategoryStat {
  id: string;
  label: string;
  hint: string;
  count: number;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: "accent" | "neutral" | "success";
}

export default function TrainPage() {
  const { user, setAssistantContext, setAssistantOpen } = useApp();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [journal, setJournal] = useState<LearningJournal>(emptyJournal);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState("正在加载题库…");
  const [llmReady, setLlmReady] = useState<boolean | null>(null);

  useEffect(() => {
    setAssistantContext({ type: "train", title: "能力训练中心" });
    const timer = window.setTimeout(() => {
      void readJournal()
        .then(setJournal)
        .catch(() => setSource((s) => s));
    }, 0);
    const off = subscribeJournal(() => {
      void readJournal().then(setJournal).catch(() => undefined);
    });
    return () => { window.clearTimeout(timer); off(); };
  }, [setAssistantContext]);

  // 题库：平台题库优先，失败时用本机缓存（与训练页同一缓存键，不建第二套数据源）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/interview", { cache: "no-store" });
        if (!res.ok) throw Error("bad");
        const data = await res.json();
        const parsed = z.array(questionSchema).parse(data.questions);
        if (!cancelled) { setQuestions(parsed); setSource("平台题库"); }
        try { await vault<Question[]>("interview-question-bank-v1", () => parsed); } catch { /* 缓存失败不影响使用 */ }
      } catch {
        try {
          const cached = z.array(questionSchema).parse(await vault<Question[]>("interview-question-bank-v1"));
          if (!cancelled) { setQuestions(cached); setSource("本机缓存题库（可能不是最新）"); }
        } catch {
          if (!cancelled) setSource("题库不可用：请联网加载一次，或稍后重试");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 真实 AI 模式可用性：取决于用户是否配置了自有 LLM（Real Runtime），平台不代管 GPU 推理
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: { modelConfigs?: unknown[] }) => {
        if (!cancelled) setLlmReady(Boolean(d.modelConfigs && d.modelConfigs.length > 0));
      })
      .catch(() => { if (!cancelled) setLlmReady(false); });
    return () => { cancelled = true; };
  }, [user]);
  // 未登录视作未配置；渲染期派生，避免 effect 内同步 setState
  const llmConfigured = user ? llmReady === true : false;

  /* 错题：来自本机学习事件中真实提交过的回答（规则模式结果），不虚构评分 */
  const wrongItems = useMemo<WrongItem[]>(() => {
    const out: WrongItem[] = [];
    for (const s of sessionsFromJournal(journal)) {
      for (const q of s.questions) {
        const sub = s.submissions[String(q.id)];
        if (!sub) continue;
        const ev = sub.evaluation;
        const wrong = ev.kind === "choice" ? !ev.correct : ev.missing.length > 0;
        if (wrong) {
          out.push({
            question: q,
            answeredAt: typeof s.startedAt === "number" ? s.startedAt : Date.parse(String(s.startedAt)) || 0,
            missing: ev.kind === "coverage" ? ev.missing : [],
          });
        }
      }
    }
    // 同题只保留最近一次
    const byId = new Map<number, WrongItem>();
    for (const item of out.sort((a, b) => b.answeredAt - a.answeredAt)) {
      if (!byId.has(item.question.id)) byId.set(item.question.id, item);
    }
    return [...byId.values()].slice(0, 8);
  }, [journal]);

  const sessions = useMemo(() => sessionsFromJournal(journal), [journal]);
  const submittedCount = sessions.reduce((n, s) => n + Object.keys(s.submissions).length, 0);

  const categoryStats = useMemo<CategoryStat[]>(() => {
    const byKind = (k: string) => questions.filter((q) => q.questionType === k).length;
    const byDim = (d: string) => questions.filter((q) => q.dimension === d).length;
    return [
      {
        id: "choice",
        label: "基础知识测验",
        hint: "选择题 · 即时判分 · 快速自检",
        count: byKind("choice"),
        href: "/interview?kind=choice&autoStart=1",
        icon: CheckCircle2,
        tone: "success",
      },
      {
        id: "why",
        label: "原理理解口述",
        hint: "为什么这样设计 · 开放题 · 规则要点匹配",
        count: byDim("why"),
        href: "/interview?dimension=why&autoStart=1",
        icon: BrainCircuit,
        tone: "accent",
      },
      {
        id: "how",
        label: "算法与实现",
        hint: "怎么做 · 步骤 / 代码 / 复杂度",
        count: byDim("how"),
        href: "/interview?dimension=how&autoStart=1",
        icon: Wrench,
        tone: "neutral",
      },
      {
        id: "when",
        label: "工程场景题",
        hint: "何时使用 / 不使用 · 选型与权衡",
        count: byDim("when"),
        href: "/interview?dimension=when&autoStart=1",
        icon: Layers3,
        tone: "neutral",
      },
    ];
  }, [questions]);

  const wrongHref = useMemo(() => {
    if (!wrongItems.length) return "/interview";
    return `/interview?practiceIds=${wrongItems.map((w) => w.question.id).join(",")}&autoStart=1`;
  }, [wrongItems]);

  return (
    <div className="mx-auto max-w-[1100px] px-4 py-8 lg:px-6">
      <header className="border-b border-[var(--border-default)] pb-6">
        <p className="text-xs font-semibold tracking-widest text-[var(--accent-text)]">CAPABILITY TRAINING</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">能力训练</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">
          单题沉浸式训练：一次只面对一个问题，答完立即得到反馈与追问，再进入下一题。
          训练结果写入本机学习事件作为证据；<strong className="font-medium text-[var(--text-primary)]">规则评分不等于真实能力评价</strong>，能力分数仅在标注的评价模式下产生。
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
          <Badge tone="neutral">题库来源：{source}</Badge>
          {questions.length > 0 && <Badge tone="accent">共 {questions.length} 题</Badge>}
          <Badge tone="neutral">已记录作答 {submittedCount} 次</Badge>
          <Badge tone={wrongItems.length ? "warning" : "neutral"}>错题 {wrongItems.length} 道</Badge>
        </div>
      </header>

      {loading ? (
        <LoadingState label="正在读取题库与学习记录…" />
      ) : questions.length === 0 ? (
        <div className="mt-8">
          <Alert tone="warning">
            <p className="font-semibold">题库暂时不可用</p>
            <p className="mt-1.5">发生了什么：无法从平台服务加载题目，本机也没有可用缓存。</p>
            <p className="mt-1">可能原因：平台内容服务未启动，或首次使用尚未联网。</p>
            <p className="mt-1">可以如何处理：确认服务运行后刷新本页；题库加载成功后会自动缓存到本机，之后可离线训练。</p>
            <Button className="mt-3" variant="outline" size="sm" onClick={() => window.location.reload()}>
              <RefreshCw className="h-3.5 w-3.5" /> 重新加载
            </Button>
          </Alert>
        </div>
      ) : (
        <>
          {/* 训练类型：每类直达沉浸式单题流程 */}
          <div className="mt-8">
            <CardSection
              title="选择训练类型"
              description="从真实题库按维度划分；点击后直接进入单题训练，不做长列表问卷"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                {categoryStats.map((c) => {
                  const Icon = c.icon;
                  const disabled = c.count === 0;
                  return (
                    <Link
                      key={c.id}
                      href={c.href}
                      aria-disabled={disabled}
                      className={`group rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors ${
                        disabled ? "pointer-events-none opacity-50" : "hover:border-[var(--accent)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${
                          c.tone === "accent" ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" :
                          c.tone === "success" ? "bg-[var(--success-soft)] text-[var(--success)]" :
                          "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        }`}>
                          <Icon className="h-4 w-4" />
                        </span>
                        <Badge tone={c.tone === "accent" ? "accent" : c.tone === "success" ? "success" : "neutral"}>
                          {c.count} 题
                        </Badge>
                      </div>
                      <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{c.label}</h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">{c.hint}</p>
                      <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
                        开始训练 <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>
                    </Link>
                  );
                })}
              </div>
            </CardSection>
          </div>

          {/* 错题重练 */}
          <div className="mt-8">
            <CardSection
              title="错题重练"
              description="来自你本机学习事件中真实答错或要点未命中的题目；没有记录就没有错题，不生成假数据"
              action={
                wrongItems.length > 0 ? (
                  <Link href={wrongHref}>
                    <Button size="sm">
                      重练 {wrongItems.length} 题 <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                ) : undefined
              }
            >
              {wrongItems.length > 0 ? (
                <ul className="space-y-2">
                  {wrongItems.slice(0, 4).map((w) => (
                    <li key={w.question.id}>
                      <Link
                        href={`/interview?practiceIds=${w.question.id}&autoStart=1`}
                        className="group flex items-start gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 transition-colors hover:border-[var(--accent)]"
                      >
                        <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium leading-relaxed text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">
                            {w.question.prompt}
                          </span>
                          <span className="mt-1 block text-[10.5px] text-[var(--text-muted)]">
                            {w.question.domainSlug} · {w.question.questionType === "choice" ? "选择题" : "开放题"}
                            {w.missing.length > 0 && ` · 上次未命中要点：${w.missing.slice(0, 2).join("、")}`}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title="暂无错题"
                  hint="完成训练后，答错或要点未命中的题目会自动进入这里。错题只来自你真实提交过的回答。"
                  action={<Link href="/interview"><Button variant="outline" size="sm">去做第一组训练</Button></Link>}
                />
              )}
            </CardSection>
          </div>

          {/* 模拟面试：规则模式 / 真实 AI 模式（严格区分，§18） */}
          <div className="mt-8">
            <CardSection title="AI 模拟面试" description="两种模式的评价来源不同，请按标注选择">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <GraduationCap className="h-4 w-4 text-[var(--accent-text)]" /> 规则模式（默认）
                    </h3>
                    <Badge tone="neutral">本地规则</Badge>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    使用题库内置的<strong className="font-medium text-[var(--text-secondary)]">预设追问树与评分要点</strong>：
                    逐题作答 → 要点匹配 → 展开参考答案与追问。离线可用，结果可复算。
                    <strong className="font-medium text-[var(--warning)]">评价为规则匹配，不是对语义正确性的判断。</strong>
                  </p>
                  <Link href="/interview?kind=open&autoStart=1" className="mt-3 inline-block">
                    <Button size="sm" variant="outline">开始规则模式面试 <ArrowRight className="h-3.5 w-3.5" /></Button>
                  </Link>
                </div>

                <div className={`rounded-lg border p-4 ${llmConfigured ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/25" : "border-[var(--border-default)] bg-[var(--bg-surface)]"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <Bot className="h-4 w-4 text-[var(--accent-text)]" /> 真实 AI 模式
                    </h3>
                    <Badge tone={llmConfigured ? "accent" : "warning"}>{llmConfigured ? "已连接自有模型" : "需配置运行环境"}</Badge>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    由你在 Real Runtime 中配置的<strong className="font-medium text-[var(--text-secondary)]">自有 LLM API</strong> 根据回答动态生成追问与评价，
                    引擎标识会如实显示为 live_llm。平台不代管 GPU 推理，也不会把你的 API Key 用于除你配置的服务商之外的请求。
                  </p>
                  {llmConfigured ? (
                    <Link href="/interview?kind=open&autoStart=1&mode=ai" className="mt-3 inline-block">
                      <Button size="sm">开始真实 AI 面试 <ArrowRight className="h-3.5 w-3.5" /></Button>
                    </Link>
                  ) : (
                    <div className="mt-3">
                      <Link href="/profile/settings">
                        <Button size="sm" variant="outline">
                          <Cpu className="h-3.5 w-3.5" /> 去配置模型 API
                        </Button>
                      </Link>
                      <p className="mt-2 text-[10.5px] text-[var(--text-muted)]">
                        {user ? "尚未检测到默认模型配置；配置并测试连接后即可启用。" : "登录后可在「我的学习 → 运行环境设置」中配置。"}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </CardSection>
          </div>

          {/* 训练记录摘要 + 常用入口 */}
          <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
              <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                <History className="h-3.5 w-3.5 text-[var(--accent-text)]" /> 我的训练记录（本机）
              </h2>
              {sessions.length > 0 ? (
                <>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1">
                      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                        <span>已开 {sessions.length} 个训练会话</span>
                        <span>已提交 {submittedCount} 次作答</span>
                      </div>
                      <Progress className="mt-1.5" value={Math.min(100, (submittedCount / Math.max(1, sessions.length * 5)) * 100)} />
                      <p className="mt-1.5 text-[10.5px] text-[var(--text-muted)]">
                        进度条仅反映作答量，不代表能力评分。能力掌握度在「我的学习」中按证据展示。
                      </p>
                    </div>
                  </div>
                  <Link href="/interview" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline">
                    查看全部训练与历史 <ArrowRight className="h-3 w-3" />
                  </Link>
                </>
              ) : (
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  还没有训练记录。选择上方任一训练类型开始第一题；每题作答会真实写入本机学习事件。
                </p>
              )}
            </section>

            <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
              <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                <Compass className="h-3.5 w-3.5 text-[var(--accent-text)]" /> 相关学习空间
              </h2>
              <ul className="mt-3 space-y-1.5">
                {[
                  { href: "/knowledge", label: "知识探索：系统学习后回来验证", icon: Search },
                  { href: "/labs", label: "交互实验：亲手算一遍再口述", icon: Play },
                  { href: "/projects", label: "工程实战：项目答辩与故障演练", icon: Wrench },
                  { href: "/profile", label: "我的学习：掌握度与错题复习", icon: Target },
                ].map((l) => {
                  const Icon = l.icon;
                  return (
                    <li key={l.href}>
                      <Link href={l.href} className="group flex items-center gap-2.5 rounded-md border border-[var(--border-default)] px-3 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]">
                        <Icon className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                        {l.label}
                        <ArrowRight className="ml-auto h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                onClick={() => setAssistantOpen(true)}
                className="mt-3 flex w-full items-center gap-2 rounded-md border border-dashed border-[var(--border-strong)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
              >
                <Bot className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                让 AI 导师根据我的薄弱点出训练建议
              </button>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
