"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  Atom,
  BrainCircuit,
  ChartNoAxesCombined,
  Check,
  Clock3,
  Cpu,
  Database,
  FlaskConical,
  History,
  Layers3,
  Network,
  Play,
  Sparkles,
  Workflow,
  Zap,
} from "lucide-react";
import { LabPreview } from "@/components/home/lab-previews";
import { useApp } from "@/components/providers";
import { formatRelativeDate } from "@/lib/utils";

const LABS = [
  {
    slug: "transformer",
    number: "01",
    title: "Transformer",
    chineseTitle: "Transformer 原理实验室",
    category: "foundation",
    summary: "从 Tokenizer、Embedding 到多头 Attention 与自回归 Decode，逐层检查真实张量。",
    focus: "Attention 热力图 · Q/K/V · Decode",
    mode: "本地教学模型 · 数值矩阵计算",
    icon: Cpu,
    related: "transformer",
  },
  {
    slug: "vector",
    number: "02",
    title: "Embedding & Search",
    chineseTitle: "Embedding 与向量检索",
    category: "foundation",
    summary: "在向量空间检查投影、相似度与 HNSW 搜索路径；演示向量会明确标记为教学模拟。",
    focus: "PCA 空间 · Top-K · HNSW",
    mode: "教学向量模型 · PCA / 检索为真实计算",
    icon: Network,
    related: "hnsw-vector-index",
  },
  {
    slug: "ml",
    number: "07",
    title: "Neural Networks & ML",
    chineseTitle: "神经网络与机器学习",
    category: "foundation",
    summary: "编辑二维样本，运行 MLP 反向传播，观察决策边界、优化轨迹与聚类。",
    focus: "决策边界 · Backprop · K-Means",
    mode: "浏览器端教学模型 · 本地真实计算",
    icon: BrainCircuit,
    related: "backprop-activations",
  },
  {
    slug: "rag",
    number: "03",
    title: "RAG Pipeline",
    chineseTitle: "RAG 全链路实验室",
    category: "applications",
    summary: "导入文档，调整切片与检索策略，对比召回、融合、重排与引用。",
    focus: "Chunking → Hybrid → RRF → Context",
    mode: "本地检索计算 · 抽取式教学生成",
    icon: Database,
    related: "hybrid-retrieval-rrf",
  },
  {
    slug: "workflow",
    number: "04",
    title: "Agent Workflow",
    chineseTitle: "Agent 工作流实验室",
    category: "applications",
    summary: "搭建节点图，逐节点观察输入、输出、分支、工具调用与审批状态。",
    focus: "可编辑画布 · 执行轨迹 · Checkpoint",
    mode: "本地 Runtime · 外部连接器显式标记",
    icon: Workflow,
    related: "agent",
  },
  {
    slug: "finetune",
    number: "05",
    title: "Fine-tuning",
    chineseTitle: "模型微调实验室",
    category: "engineering",
    summary: "比较 Full FT、LoRA 与 QLoRA 的可训练参数、显存构成和训练计划。",
    focus: "LoRA Rank · VRAM · Loss 曲线",
    mode: "结构公式计算 · Loss 为教学模拟",
    icon: Layers3,
    related: "lora-qlora",
  },
  {
    slug: "inference",
    number: "06",
    title: "Inference & Serving",
    chineseTitle: "模型推理与部署实验室",
    category: "engineering",
    summary: "调整请求与缓存配置，检查 KV Cache、PagedAttention、吞吐和延迟估算。",
    focus: "KV Cache · Continuous Batching · TPS",
    mode: "结构公式计算 · 延迟为理论估算",
    icon: Zap,
    related: "kv-cache",
  },
] as const;

type Lab = (typeof LABS)[number];
type LabCategory = Lab["category"];

const CATEGORY_META: Record<LabCategory, { title: string; eyebrow: string; description: string; icon: typeof Atom }> = {
  foundation: {
    title: "基础原理",
    eyebrow: "FOUNDATIONS",
    description: "从表示、注意力到学习过程，先看清算法如何计算。",
    icon: Atom,
  },
  applications: {
    title: "AI 应用",
    eyebrow: "AI APPLICATIONS",
    description: "将检索与 Agent 组件组合起来，逐步观察真实工作流。",
    icon: Workflow,
  },
  engineering: {
    title: "模型工程",
    eyebrow: "MODEL ENGINEERING",
    description: "用可解释的结构公式探索训练、推理与部署的工程边界。",
    icon: ChartNoAxesCombined,
  },
};

const CATEGORIES: LabCategory[] = ["foundation", "applications", "engineering"];
const RECOMMENDED = [
  { slug: "transformer", label: "从原理开始", detail: "先观察 Token 如何变成 Attention 权重。" },
  { slug: "rag", label: "搭建 AI 应用", detail: "把文档检索、排序与引用串成闭环。" },
  { slug: "inference", label: "理解模型部署", detail: "估算 KV Cache 与并发请求的显存成本。" },
] as const;

interface SavedRun {
  id: number;
  title: string;
  experimentName: string;
  experimentSlug: string;
  mode: string;
  durationMs: number;
  createdAt: string;
  configJson: Record<string, unknown>;
  inputJson: Record<string, unknown>;
  metricsJson: Record<string, unknown>;
  outputJson: Record<string, unknown>;
}

function downloadRun(run: SavedRun) {
  const blob = new Blob([JSON.stringify(run, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `ai-nexus-${run.experimentSlug}-run-${run.id}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function LabsHubPage() {
  const { user, setAuthOpen, setAssistantContext, toast } = useApp();
  const [activeLabSlug, setActiveLabSlug] = useState<string>("transformer");
  const [runs, setRuns] = useState<SavedRun[]>([]);
  const [runsUserId, setRunsUserId] = useState<number | null>(null);
  const activeLab = useMemo(() => LABS.find((lab) => lab.slug === activeLabSlug) ?? LABS[0], [activeLabSlug]);
  const visibleRuns = user && runsUserId === user.id ? runs : [];
  const visibleRunsLoading = user !== null && runsUserId !== user.id;

  useEffect(() => {
    setAssistantContext({ type: "labs", title: "AI Interactive Playground · AI 交互式原理与工程实验平台" });
  }, [setAssistantContext]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    const requestedUserId = user.id;
    fetch("/api/experiments/runs?limit=8", { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() : { runs: [] })
      .then((data) => {
        if (!controller.signal.aborted) {
          setRuns(Array.isArray(data.runs) ? data.runs : []);
          setRunsUserId(requestedUserId);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRuns([]);
          setRunsUserId(requestedUserId);
        }
      });
    return () => controller.abort();
  }, [user]);

  const activeIcon = activeLab.icon;
  const ActiveIcon = activeIcon;

  return (
    <div className="min-h-screen bg-[var(--bg-region)] text-[var(--text-primary)]">
      <section className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid max-w-[1600px] gap-6 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-12 lg:gap-8 lg:px-8 lg:py-12">
          <div className="flex min-w-0 flex-col justify-center lg:col-span-5">
            <div className="inline-flex w-fit items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[9px] font-semibold tracking-[0.15em] text-[var(--text-muted)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" /> AI NEXUS / INTERACTIVE PLAYGROUND
            </div>
            <h1 className="mt-5 text-[clamp(2.15rem,4.5vw,4rem)] font-semibold leading-[1.06] tracking-[-0.045em]">
              AI Interactive<br /><span className="text-[var(--accent-text)]">Playground</span>
            </h1>
            <p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--text-secondary)] sm:text-base">
              从算法原理到模型工程，通过真实计算、动态可视化与可控参数，探索人工智能技术的运行机制。
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href={`/labs/${activeLab.slug}`} className="inline-flex items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-foreground)] transition-colors hover:bg-[var(--accent-hover)]">
                <Play className="h-3.5 w-3.5" /> 开始当前实验 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <a href="#playground-labs" className="inline-flex items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                探索七大实验 <ArrowDownRight className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="mt-7 grid max-w-lg grid-cols-3 gap-2">
              {[
                { value: "07", label: "独立实验室" },
                { value: "03", label: "学习分类" },
                { value: "01", label: "输入—计算—解释闭环" },
              ].map((item) => (
                <div key={item.label} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <div className="font-mono text-lg font-semibold tabular-nums">{item.value}</div>
                  <div className="mt-0.5 text-[9px] leading-relaxed text-[var(--text-muted)]">{item.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] shadow-[var(--shadow-card-value)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--accent-text)]"><ActiveIcon className="h-4 w-4" /></div>
                  <div className="min-w-0">
                    <div className="font-mono text-[9px] font-semibold tracking-[0.14em] text-[var(--text-muted)]">LIVE COMPUTATION PREVIEW · {activeLab.number}</div>
                    <div className="mt-0.5 truncate text-sm font-semibold">{activeLab.chineseTitle}</div>
                  </div>
                </div>
                <span className="rounded border border-[var(--border-default)] px-2 py-1 font-mono text-[9px] text-[var(--text-muted)]">{activeLab.mode}</span>
              </div>
              <div className="p-3 sm:p-4">
                <LabPreview slug={activeLab.slug} />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold text-[var(--text-primary)]">{activeLab.focus}</div>
                  <div className="mt-0.5 text-[9px] text-[var(--text-muted)]">预览调用对应实验引擎；没有自动播放或定时伪造的数据。</div>
                </div>
                <Link href={`/labs/${activeLab.slug}`} className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-3 py-2 text-[10px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]">
                  进入实验室 <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5" aria-label="选择实验预览">
              {LABS.map((lab) => (
                <button key={lab.slug} type="button" aria-pressed={activeLabSlug === lab.slug} onClick={() => setActiveLabSlug(lab.slug)} className={`rounded border px-2.5 py-1.5 text-[9px] font-medium transition-colors ${activeLabSlug === lab.slug ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"}`}>
                  {lab.number} · {lab.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-[1600px] space-y-10 px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <section aria-labelledby="popular-labs-title">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1 flex items-center gap-2 font-mono text-[9px] font-semibold tracking-[0.15em] text-[var(--text-muted)]"><Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" /> RECOMMENDED EXPERIMENTS</div>
              <h2 id="popular-labs-title" className="text-lg font-semibold tracking-tight">热门实验推荐</h2>
            </div>
            <p className="max-w-xl text-[10px] leading-relaxed text-[var(--text-muted)]">按学习路径精选，不展示未经统计的“热度”或虚构使用量。</p>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            {RECOMMENDED.map((item) => {
              const lab = LABS.find((candidate) => candidate.slug === item.slug)!;
              return (
                <Link key={item.slug} href={`/labs/${lab.slug}`} onMouseEnter={() => setActiveLabSlug(lab.slug)} onFocus={() => setActiveLabSlug(lab.slug)} className="group flex min-w-0 items-start gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--accent)]">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[var(--accent-text)]"><FlaskConical className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1"><span className="block font-mono text-[9px] text-[var(--text-muted)]">{item.label} · {lab.number}</span><span className="mt-1 block text-sm font-semibold group-hover:text-[var(--accent-text)]">{lab.chineseTitle}</span><span className="mt-1 block text-[10px] leading-relaxed text-[var(--text-secondary)]">{item.detail}</span></span>
                  <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
                </Link>
              );
            })}
          </div>
        </section>

        <div id="playground-labs" className="space-y-10 scroll-mt-20">
          {CATEGORIES.map((category) => {
            const meta = CATEGORY_META[category];
            const CategoryIcon = meta.icon;
            const categoryLabs = LABS.filter((lab) => lab.category === category);
            return (
              <section key={category} aria-labelledby={`category-${category}`}>
                <div className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-default)] pb-3">
                  <div>
                    <div className="mb-1 flex items-center gap-2 font-mono text-[9px] font-semibold tracking-[0.15em] text-[var(--text-muted)]"><CategoryIcon className="h-3.5 w-3.5 text-[var(--accent)]" /> {meta.eyebrow} · {categoryLabs.length} LABS</div>
                    <h2 id={`category-${category}`} className="text-lg font-semibold tracking-tight">{meta.title}</h2>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{meta.description}</p>
                  </div>
                  <span className="font-mono text-[9px] text-[var(--text-muted)]">REAL COMPUTATION / EXPLICITLY LABELED SIMULATION</span>
                </div>
                <div className={`grid gap-3 ${categoryLabs.length === 2 ? "lg:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3"}`}>
                  {categoryLabs.map((lab) => {
                    const Icon = lab.icon;
                    const selected = activeLabSlug === lab.slug;
                    return (
                      <article key={lab.slug} className={`group flex min-w-0 flex-col overflow-hidden rounded-xl border bg-[var(--bg-surface)] transition-colors ${selected ? "border-[var(--accent)] shadow-[var(--shadow-card-value)]" : "border-[var(--border-default)] hover:border-[var(--border-strong)]"}`}>
                        <button type="button" onClick={() => setActiveLabSlug(lab.slug)} aria-pressed={selected} className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] px-4 py-3 text-left">
                          <span className="flex min-w-0 items-start gap-3">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--accent-text)]"><Icon className="h-4 w-4" /></span>
                            <span className="min-w-0"><span className="block font-mono text-[9px] font-semibold tracking-[0.12em] text-[var(--text-muted)]">LAB {lab.number} · {lab.title.toUpperCase()}</span><span className="mt-1 block text-sm font-semibold group-hover:text-[var(--accent-text)]">{lab.chineseTitle}</span></span>
                          </span>
                          {selected && <span className="mt-1 flex shrink-0 items-center gap-1 text-[9px] font-medium text-[var(--success)]"><Check className="h-3 w-3" /> 预览中</span>}
                        </button>
                        <div className="p-3"><LabPreview slug={lab.slug} /></div>
                        <div className="flex flex-1 flex-col px-4 pb-4">
                          <p className="min-h-[42px] text-[11px] leading-relaxed text-[var(--text-secondary)]">{lab.summary}</p>
                          <div className="mt-2 flex flex-wrap gap-1.5"><span className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[9px] text-[var(--text-secondary)]">{lab.focus}</span><span className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[9px] text-[var(--text-muted)]">{lab.mode}</span></div>
                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3">
                            <Link href={`/knowledge/${lab.related}`} className="text-[9px] text-[var(--text-muted)] hover:text-[var(--accent-text)]">关联原理 →</Link>
                            <Link href={`/labs/${lab.slug}`} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-[10px] font-semibold text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]">打开实验 <ArrowRight className="h-3 w-3" /></Link>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <section id="experiment-records" className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="mb-1 flex items-center gap-2 font-mono text-[9px] font-semibold tracking-[0.15em] text-[var(--text-muted)]"><History className="h-3.5 w-3.5 text-[var(--accent)]" /> MY PLAYGROUND</div>
              <h2 className="text-lg font-semibold">最近实验记录与已保存实验</h2>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]"><Clock3 className="h-3.5 w-3.5" /> 参数、输入、输出指标与时间</span>
          </div>
          {!user ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-4">
              <div><div className="text-sm font-medium">登录后同步你的实验记录</div><p className="mt-1 text-[10px] text-[var(--text-muted)]">公开实验仍可直接使用；保存记录只会对当前登录账户可见。</p></div>
              <button type="button" onClick={() => setAuthOpen(true)} className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[10px] font-semibold hover:border-[var(--accent)]">登录 / 注册</button>
            </div>
          ) : visibleRunsLoading ? (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]" />)}</div>
          ) : visibleRuns.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-6 text-center">
              <p className="text-sm font-medium">还没有保存的运行记录</p>
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">进入任一实验室运行并保存，记录会出现在这里。</p>
              <Link href="/labs/transformer" className="mt-3 inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-text)]">从 Transformer 开始 <ArrowRight className="h-3 w-3" /></Link>
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {visibleRuns.map((run) => {
                const learningNote = typeof run.inputJson.learningNote === "string" ? run.inputJson.learningNote : "";
                return (
                  <article key={run.id} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
                    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-xs font-semibold">{run.title}</div><div className="mt-1 text-[9px] text-[var(--text-muted)]">{run.experimentName} · {formatRelativeDate(run.createdAt)}</div></div><span className="shrink-0 rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[8px] text-[var(--text-muted)]">{run.mode}</span></div>
                    {learningNote && <p className="mt-2 line-clamp-2 text-[9px] leading-relaxed text-[var(--text-secondary)]">备注：{learningNote}</p>}
                    <div className="mt-3 flex items-center justify-between gap-2"><span className="font-mono text-[9px] text-[var(--text-muted)]">{run.durationMs} ms · run #{run.id}</span><button type="button" onClick={() => { downloadRun(run); toast("实验记录 JSON 已导出", "success"); }} aria-label={`导出实验记录 ${run.title}`} className="rounded border border-[var(--border-default)] px-2 py-1 text-[9px] text-[var(--text-secondary)] hover:border-[var(--accent)]">导出 JSON</button></div>
                    <Link href={`/labs/${run.experimentSlug}?restoreRun=${run.id}`} className="mt-2 inline-flex items-center gap-1 text-[9px] font-semibold text-[var(--accent-text)]">恢复配置并打开 <ArrowRight className="h-3 w-3" /></Link>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
