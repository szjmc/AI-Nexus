"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  ArrowRight,
  Cpu,
  Database,
  Network,
  Workflow,
  Sliders,
  Zap,
  Compass,
  BrainCircuit,
  Clock,
  RefreshCw,
  BookOpen,
  Code2,
  Scale,
  FolderKanban,
  Layers,
  FlaskConical,
  Play,
} from "lucide-react";
import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip,
} from "recharts";
import { useApp } from "@/components/providers";
import { DIFFICULTY_META, formatRelativeDate } from "@/lib/utils";
import { Progress } from "@/components/ui";

interface DomainItem {
  id: number;
  slug: string;
  code: string;
  name: string;
  enName: string;
  description: string;
  color: string;
  nodeCount: number;
  learnedCount: number;
  avgScore: number;
  sampleNodes: { slug: string; title: string }[];
}

interface DashboardData {
  isDemoPreview: boolean;
  userDisplayName: string | null;
  targetRole: string;
  counts: {
    domains: number; nodes: number; relations: number; comparisons: number;
    projects: number; codeTemplates: number; learningPaths: number; experimentRuns: number; labs: number;
  };
  progress: { learnedTotal: number; masteredTotal: number; totalNodes: number; completionPct: number; recentMinutes: number };
  domainPanorama: DomainItem[];
  radar: { subject: string; score: number; fullMark: number }[];
  dueReviews: { slug: string; title: string; domainName: string; levelLabel: string; nextReviewAt: string }[];
  recommendedPaths: { slug: string; title: string; targetRole: string; estimatedHours: number; totalNodes: number; doneNodes: number; progressPct: number }[];
  recentLearning: { slug: string; title: string; domainName: string; action: string; progressPercent: number; updatedAt: string }[];
  hotTopics: { slug: string; title: string; enTitle: string; difficulty: string; estimatedMinutes: number; domainName: string; hasLab: boolean; viewCount: number }[];
}

const DOMAIN_ROW_ORDER = [
  "math", "ml", "dl", "llm", "training", "rag", "agent", "mcp", "multimodal", "inference", "llmops",
];

const HOT_TOPICS = [
  { slug: "transformer", name: "Transformer" },
  { slug: "self-attention", name: "Attention" },
  { slug: "mha-mqa-gqa-mla", name: "GQA / MLA" },
  { slug: "rope-position-encoding", name: "RoPE" },
  { slug: "kv-cache", name: "KV Cache" },
  { slug: "hybrid-retrieval-rrf", name: "RAG / RRF" },
  { slug: "cross-encoder-reranker", name: "Reranker" },
  { slug: "langgraph-frameworks", name: "LangGraph" },
  { slug: "mcp-protocol", name: "MCP" },
  { slug: "agent-skills-md", name: "Agent Skills" },
  { slug: "lora-qlora", name: "LoRA / QLoRA" },
  { slug: "rlhf-dpo-grpo", name: "GRPO / DPO" },
  { slug: "pagedattention-continuous-batching", name: "PagedAttention" },
];

const LAB_LIST = [
  { slug: "transformer", title: "Transformer 原理实验", desc: "Token → Q/K/V → 热力图 → 采样", icon: Cpu },
  { slug: "vector", title: "向量检索实验", desc: "PCA 2D/3D · 余弦对比 · HNSW", icon: Compass },
  { slug: "rag", title: "RAG 全链路实验", desc: "13 阶段流水线 · A/B 对比", icon: Database },
  { slug: "workflow", title: "Agent 工作流实验", desc: "17 类节点 · 人工审批", icon: Workflow },
  { slug: "finetune", title: "模型微调实验", desc: "LoRA 参数 · 显存 · Loss", icon: Sliders },
  { slug: "inference", title: "模型推理实验", desc: "KV Cache · 吞吐与显存", icon: Zap },
];

const PROJECT_LIST = [
  { slug: "enterprise-knowledge-rag", title: "企业知识库与智能问答", arch: "文档解析 → 父子切片 → pgvector 混合检索 → Rerank → 流式问答", tag: "RAG" },
  { slug: "ai-talent-management", title: "AI 数字化人才平台", arch: "多 Agent 简历解析 → 匹配 → NL2SQL 安全问数", tag: "Agent" },
  { slug: "smart-ops-digital-employee", title: "企业智能运营平台", arch: "MCP 工具中台 → Supervisor → 人工审批 → 审计", tag: "MCP" },
  { slug: "cross-border-ecommerce-ai", title: "跨境电商智能决策", arch: "VLM 商品分析 + LightGBM 销量预测 + 确定性利润测算", tag: "ML + AI" },
  { slug: "vertical-llm-finetuning-platform", title: "垂直领域模型微调", arch: "数据治理 → 微调 → 双轨评估 → 量化 → vLLM 发布", tag: "训练" },
  { slug: "enterprise-inference-gateway", title: "企业级推理与网关", arch: "虚拟 Key → 路由 → 限流 → 熔断 → 成本监控", tag: "推理" },
];

export default function HomePage() {
  const { setSearchOpen, setAssistantContext, user } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setAssistantContext({ type: "global", title: "AI Nexus 首页全景工作台" });
    fetch("/api/dashboard", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setData(d); })
      .catch(() => {});
  }, [setAssistantContext, user?.id]);

  const continueLearningSlug = data?.recentLearning?.[0]?.slug;
  const continueLearningTitle = data?.recentLearning?.[0]?.title;

  // Knowledge network mini diagram (real domain nodes on ellipse)
  const networkNodes = (data?.domainPanorama || []).slice(0, 11).map((d, i, arr) => {
    const total = arr.length;
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    return {
      slug: d.slug,
      name: d.name,
      color: d.color,
      x: 200 + Math.cos(angle) * 152,
      y: 142 + Math.sin(angle) * 108,
      count: d.nodeCount,
      learning: d.nodeCount > 0 ? Math.round((d.learnedCount / d.nodeCount) * 100) : 0,
    };
  });

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      {/* ================= Hero: docs-style, 300–360px ================= */}
      <section className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1480px] px-4 py-8 lg:px-6 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-6">
            {/* Slim eyebrow marker */}
            <div className="mb-4 flex items-center gap-3 text-[11.5px] font-medium text-[var(--text-muted)]">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded bg-[var(--accent-soft)] text-[var(--accent-text)] font-mono text-[9px]">N</span>
              <span className="tracking-wide">AI Nexus / 中文技术文档</span>
              <span className="h-px flex-1 bg-[var(--border-default)]" />
              <span>{data?.counts.nodes ?? 70} 篇知识点</span>
            </div>
            <h1 className="nx-prose-h1">人工智能技术知识库</h1>
            <p className="mt-3 max-w-xl text-[15.5px] leading-relaxed text-[var(--text-secondary)]">
              从数学基础、机器学习、Transformer，到 RAG、Agent、模型训练与推理部署，系统学习人工智能核心技术与工程实践。
            </p>

            <div className="mt-5 space-y-2.5 max-w-xl">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="group relative flex w-full items-center gap-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-left normal-case transition-colors hover:border-[var(--accent)]"
              >
                <Search className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <span className="flex-1 truncate text-sm text-[var(--text-muted)]">全局知识搜索：输入知识点、英文缩写（GQA / RRF / MCP）…</span>
                <kbd className="hidden sm:inline shrink-0 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] group-hover:border-[var(--accent)]/40">Ctrl K</kbd>
              </button>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/knowledge" className="text-xs font-medium text-[var(--accent-text)] hover:underline">全部知识点 →</Link>
                <span className="h-1 w-1 rounded-full bg-[var(--border-strong)]" />
                {continueLearningSlug ? (
                  <Link href={`/knowledge/${continueLearningSlug}`} className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors">
                    <Play className="h-3 w-3 text-[var(--accent)]" />
                    继续学习：{continueLearningTitle}
                  </Link>
                ) : (
                  <Link href="/paths" className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors">
                    <Play className="h-3 w-3 text-[var(--accent)]" />
                    开始一条学习路线
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* Right: Knowledge Network mini diagram */}
          <div className="lg:col-span-6">
            <div className="relative mx-auto max-w-[460px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <span className="font-medium text-[var(--text-secondary)]">AI 技术知识体系缩略图</span>
                <span className="font-mono text-[var(--text-muted)]">{networkNodes.length} 领域 · 实时节点状态</span>
              </div>
              <svg viewBox="0 0 400 284" className="w-full h-auto bg-tech-dots rounded">
                {networkNodes.map((n) => (
                  <line key={`l-${n.slug}`} x1="200" y1="142" x2={n.x} y2={n.y} stroke="var(--border-strong)" strokeWidth="1" opacity="0.8" />
                ))}
                {networkNodes.map((n) => (
                  <g key={n.slug} transform={`translate(${n.x}, ${n.y})`} className="cursor-pointer">
                    <a href={`/knowledge?domain=${n.slug}`}>
                    <circle r={n.learning > 0 ? "11" : "8"} fill="var(--bg-elevated)" stroke={n.color} strokeWidth="2.5" />
                    <circle r="4.5" fill={n.color} opacity={n.learning > 0 ? 1 : 0.45} />
                    <text y="22" textAnchor="middle" fontSize="9.5" fill="var(--text-secondary)">{n.name.length > 7 ? `${n.name.slice(0, 6)}…` : n.name}</text>
                    {n.learning > 0 && (
                      <text y="-16" textAnchor="middle" fontSize="8.5" fontWeight="700" fill={n.color} className="font-mono">{n.learning}%</text>
                    )}
                    </a>
                  </g>
                ))}
                <g transform="translate(200,142)" className="cursor-pointer"><a href="/graph">
                  <circle r="26" fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth="1.6" />
                  <circle r="13" fill="var(--accent)" />
                  <path d="M-6 2 L0 -6 L6 2" stroke="#fff" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  <circle cx="0" cy="-6" r="1.6" fill="#fff" />
                  <text y="44" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="var(--text-primary)">AI Nexus</text>
                </a></g>
              </svg>
            </div>
          </div>
        </div>
      </section>

      {/* ================= 1. Continue Learning band ================= */}
      <section className="border-b border-[var(--border-default)] bg-[var(--bg-canvas)]">
        <div className="mx-auto max-w-[1480px] px-4 py-6 lg:px-6">
          <div className="grid gap-px overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--border-default)] rounded-lg md:grid-cols-2 lg:grid-cols-4">
            <div className="bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)]"><BookOpen className="h-3 w-3" /> 最近学习</div>
              {data?.recentLearning?.[0] ? (
                <Link href={`/knowledge/${data.recentLearning[0].slug}`} className="mt-1.5 block">
                  <span className="block truncate text-[13px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]">{data.recentLearning[0].title}</span>
                  <span className="text-[11px] text-[var(--text-muted)]">{data.recentLearning[0].domainName} · {formatRelativeDate(data.recentLearning[0].updatedAt)} · {data.recentLearning[0].progressPercent}%</span>
                </Link>
              ) : (
                <span className="mt-2 block text-[13px] text-[var(--text-muted)]">还没有学习记录，开始你的第一篇知识点</span>
              )}
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)]"><Layers className="h-3 w-3" /> 当前进度</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="font-mono text-xl font-bold tabular-nums text-[var(--text-primary)]">
                  {data?.progress.learnedTotal ?? 0}
                  <span className="text-[11px] font-normal text-[var(--text-muted)]"> / {data?.progress.totalNodes ?? 70}</span>
                </span>
                <span className="text-[11px] font-medium text-[var(--accent-text)]">{data?.progress.completionPct ?? 0}%</span>
              </div>
              <Progress value={data?.progress.completionPct ?? 0} className="mt-2" />
              <div className="mt-1.5 text-[10.5px] text-[var(--text-muted)]">可实现以上: {data?.progress.masteredTotal ?? 0}</div>
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)]"><FlaskConical className="h-3 w-3" /> 最近实验</div>
              <div className="mt-2 text-[13px] font-semibold text-[var(--text-primary)]">{data?.counts.experimentRuns ?? 0} 次实验运行</div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">{data?.progress.recentMinutes ?? 0} 分钟学习时长 · 7 大交互实验室</div>
              <Link href="/labs" className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--accent-text)] hover:underline">前往实验室 <ArrowRight className="h-3 w-3" /></Link>
            </div>
            <div className="bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold tracking-wide text-[var(--text-muted)]"><RefreshCw className="h-3 w-3" /> 待复习知识</div>
              {data?.dueReviews?.length ? (
                <div className="mt-1.5 space-y-1">
                  {data.dueReviews.slice(0, 2).map((r) => (
                    <Link key={r.slug} href={`/knowledge/${r.slug}`} className="block truncate text-[12px] font-medium text-[var(--text-primary)] hover:text-[var(--accent-text)]">
                      {r.title}
                    </Link>
                  ))}
                  <span className="text-[10.5px] text-[var(--text-muted)]">共 {data.dueReviews.length} 项 · 间隔复习已到期</span>
                </div>
              ) : (
                <div className="mt-2 text-[12.5px] font-medium text-[var(--success)]">今日复习已完成</div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ================= 2. Technology knowledge system ================= */}
      <section className="border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-8 lg:px-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold tracking-widest text-[var(--text-muted)]">01 / KNOWLEDGE SYSTEM</div>
              <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">AI 技术知识体系</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">按技术栈分层组织，而非平铺列表 · 每个领域均含知识数量、学习进度与代表性知识点</p>
            </div>
            <Link href="/knowledge" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline">知识库全部 <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>

          <div className="grid grid-cols-1 gap-x-8 gap-y-0 sm:grid-cols-2 lg:grid-cols-3">
            {(data?.domainPanorama || []).filter((d) => DOMAIN_ROW_ORDER.includes(d.slug)).map((d) => {
              const pct = d.nodeCount > 0 ? Math.round((d.learnedCount / d.nodeCount) * 100) : 0;
              return (
                <Link
                  key={d.slug}
                  href={`/knowledge?domain=${d.slug}`}
                  className="group border-b border-[var(--border-default)] py-4 hover:bg-[var(--bg-subtle)] -mx-2 px-2 rounded transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                      {d.name}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)]">{d.nodeCount} 篇 · {pct}%</span>
                  </div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-[var(--text-muted)] line-clamp-2">{d.description}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {d.sampleNodes.slice(0, 3).map((sn) => (
                      <span key={sn.slug} className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)]">
                        {sn.title.replace(/（.*?）|\(.*?\)/g, "").slice(0, 14)}
                      </span>
                    ))}
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================= 3. Hot topics ================= */}
      <section className="border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-8 lg:px-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold tracking-widest text-[var(--text-muted)]">02 / HOT TOPICS</div>
              <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">热门技术专题</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">精选高频核心主题（无需额外装饰，直接定位到最新正文）</p>
            </div>
            <Link href="/interview" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline">配套面试题库 <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>

          <div className="grid gap-x-px gap-y-px overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--border-default)] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {HOT_TOPICS.map((t) => {
              const topicDomain = (data?.hotTopics || []).find((x) => x.slug === t.slug)?.domainName || "";
              return (
                <Link
                  key={t.slug}
                  href={`/knowledge/${t.slug}`}
                  className="group flex items-center justify-between gap-2 bg-[var(--bg-surface)] px-3.5 py-3 text-xs hover:bg-[var(--accent-soft)] transition-colors"
                >
                  <span className="font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] truncate">{t.name}</span>
                  {topicDomain && <span className="shrink-0 rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">{topicDomain}</span>}
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================= 4. Labs (workbench, varied) ================= */}
      <section className="border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-8 lg:px-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold tracking-widest text-[var(--text-muted)]">03 / LABORATORIES</div>
              <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">交互式原理实验室</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">真实数值计算与算法模拟 · 区分教学模型与生产结果 · 支持实验参数持久化</p>
            </div>
            <Link href="/labs" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline">全部实验室 <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            {LAB_LIST.map((lab, idx) => {
              const Icon = lab.icon;
              return (
                <Link
                  key={lab.slug}
                  href={`/labs/${lab.slug}`}
                  className="group grid grid-cols-[1fr_auto] items-center gap-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent)] transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                      <span aria-hidden="true">LAB 0{idx + 1}</span>
                      <span className="truncate">·</span>
                      <span className="truncate">REAL COMPUTATION</span>
                    </div>
                    <h3 className="mt-1 text-[15px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{lab.title}</h3>
                    <p className="mt-1 text-xs text-[var(--text-muted)] leading-relaxed">{lab.desc}</p>
                  </div>
                  <div className="flex h-11 w-11 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--accent)] group-hover:bg-[var(--accent-soft)] shrink-0">
                    <Icon className="h-5 w-5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================= 5. Projects directory ================= */}
      <section className="border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-8 lg:px-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold tracking-widest text-[var(--text-muted)]">04 / PROJECTS</div>
              <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">企业级项目实战</h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">端到端方案：业务背景、PRD、系统架构、API、目录结构、部署与排障</p>
            </div>
            <Link href="/projects" className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline">全部项目 <ArrowRight className="h-3.5 w-3.5" /></Link>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                  <th className="px-4 py-2.5 w-12">#</th>
                  <th className="px-3 py-2.5">项目</th>
                  <th className="px-3 py-2.5">技术架构 / 实战内容</th>
                  <th className="px-3 py-2.5 w-24">定位</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {PROJECT_LIST.map((p, i) => (
                  <tr key={p.slug} className="group cursor-pointer">
                    <td className="px-4 py-3 font-mono text-[11px] text-[var(--text-muted)] align-top">0{i + 1}</td>
                    <td className="px-3 py-3 align-top">
                      <Link href={`/projects/${p.slug}`} className="text-[13.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{p.title}</Link>
                    </td>
                    <td className="px-3 py-3 align-top text-xs leading-relaxed text-[var(--text-secondary)]">{p.arch}</td>
                    <td className="px-3 py-3 align-top font-mono text-[11px] text-[var(--text-muted)]">{p.tag}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================= Radar & Paths strip ================= */}
      <section className="bg-[var(--bg-surface)] border-t border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-8 lg:px-6 grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-lg border border-[var(--border-default)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">技术能力雷达</h2>
              <span className="text-[11px] text-[var(--text-muted)]">基于实验/测验/任务综合评估</span>
            </div>
            <div className="mt-1 h-[220px] w-full">
              {mounted && data?.radar && (
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={data.radar} outerRadius="72%">
                    <PolarGrid stroke="var(--border-strong)" />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: "var(--text-secondary)", fontSize: 11 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar name="掌握度" dataKey="score" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.18} strokeWidth={1.8} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border-strong)", borderRadius: 6, fontSize: 12 }} />
                  </RadarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-lg border border-[var(--border-default)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">推荐职业学习路线</h2>
              <Link href="/paths" className="text-xs text-[var(--accent-text)] hover:underline">全部 9 条</Link>
            </div>
            <div className="mt-2 divide-y divide-[var(--border-default)]">
              {(data?.recommendedPaths || []).slice(0, 4).map((p) => (
                <Link key={p.slug} href={`/paths?slug=${p.slug}`} className="group flex items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] truncate">{p.title}</span>
                      <span className="font-mono text-[11px] tabular-nums text-[var(--text-muted)] shrink-0">{p.doneNodes}/{p.totalNodes}</span>
                    </div>
                    <Progress value={p.progressPct} className="mt-2" />
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">{p.targetRole} · 约 {p.estimatedHours} 小时</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="bg-[var(--bg-surface)] py-5">
        <div className="mx-auto flex max-w-[1480px] flex-col gap-2 px-4 text-xs text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between lg:px-6">
          <span>AI Nexus · 人工智能技术知识库与交互式实战平台</span>
          <span>本站使用教学模拟与真实数学计算 · 实验结果不代表真实 GPU 推理性能</span>
        </div>
      </footer>
    </div>
  );
}
