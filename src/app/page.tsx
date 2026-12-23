"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Compass,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Layers3,
  LineChart,
  Play,
  RefreshCw,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
} from "lucide-react";
import { useApp } from "@/components/providers";
import { Alert, Badge, Button, CardSection, EmptyState, LoadingState, Progress } from "@/components/ui";
import { DIFFICULTY_META, formatRelativeDate, MASTERY_META } from "@/lib/utils";

/* ---------- 真实数据结构（/api/dashboard?personalOnly=1） ---------- */
interface DashDueReview {
  slug: string; title: string; domainName: string; level: string; levelLabel: string; nextReviewAt: string | null;
}
interface DashPath {
  id: number; slug: string; title: string; targetRole: string; difficulty: string;
  estimatedHours: number; description: string; totalNodes: number; doneNodes: number; progressPct: number;
}
interface DashRecent {
  slug: string; title: string; domainName: string; action: string; progressPercent: number; updatedAt: string;
}
interface DashHot {
  slug: string; title: string; enTitle: string; summary: string; difficulty: string;
  estimatedMinutes: number; domainName: string; domainSlug: string; hasLab: boolean; viewCount: number; tags: string[];
}
interface DashboardData {
  isDemoPreview: boolean;
  userDisplayName: string | null;
  targetRole: string | null;
  counts: { domains: number; nodes: number; relations: number; comparisons: number; projects: number; codeTemplates: number; learningPaths: number; experimentRuns: number; labs: number };
  experiments: { slug: string; name: string; category: string; description: string }[];
  progress: { learnedTotal: number; masteredTotal: number; totalNodes: number; completionPct: number; recentMinutes: number };
  domainPanorama: { slug: string; name: string; color: string; nodeCount: number; learnedCount: number; avgScore: number; tags: string[] }[];
  radar: { subject: string; score: number | null; fullMark: number; assessmentCount: number }[];
  dueReviews: DashDueReview[];
  recommendedPaths: DashPath[];
  recentLearning: DashRecent[];
  hotTopics: DashHot[];
}

const ACTION_LABEL: Record<string, string> = { read: "阅读", lab: "实验", quiz: "测验", note: "笔记" };

const LEARNING_LOOP = [
  "发现问题", "理解知识", "动手实验", "代码实现", "工程应用", "能力验证", "复盘巩固", "下一阶段",
];

/* ---------- 今日学习计划：由真实学习状态推导的三条下一步行动（规则透明） ---------- */
interface PlanItem {
  id: string;
  kind: "review" | "path" | "lab";
  title: string;
  reason: string;
  href: string;
  cta: string;
}

function derivePlan(data: DashboardData, level: string): PlanItem[] {
  const items: PlanItem[] = [];
  const review = data.dueReviews[0];
  if (review) {
    items.push({
      id: `review-${review.slug}`,
      kind: "review",
      title: `复习「${review.title}」`,
      reason: `记忆到期 · 当前掌握度：${review.levelLabel}`,
      href: `/knowledge/${review.slug}`,
      cta: "开始复习",
    });
  } else {
    items.push({
      id: "review-none",
      kind: "review",
      title: "暂无到期复习",
      reason: "完成新知识学习后，系统会按掌握度安排复习",
      href: "/knowledge",
      cta: "浏览知识课程",
    });
  }

  const activePath = data.recommendedPaths.find((p) => p.progressPct > 0 && p.progressPct < 100)
    ?? data.recommendedPaths.find((p) => p.progressPct < 100);
  if (activePath) {
    items.push({
      id: `path-${activePath.slug}`,
      kind: "path",
      title: `推进路线「${activePath.title}」`,
      reason: `已完成 ${activePath.doneNodes}/${activePath.totalNodes} 节点 · 目标：${activePath.targetRole}`,
      href: `/paths?slug=${encodeURIComponent(activePath.slug)}`,
      cta: "继续学习",
    });
  } else {
    items.push({
      id: "path-none",
      kind: "path",
      title: "选择一条职业学习路线",
      reason: "路线会按前置知识排序学习节点，并生成阶段任务",
      href: "/paths",
      cta: "查看路线",
    });
  }

  // 推荐实验：按当前基础水平优先匹配难度，再取带实验入口的核心知识点（规则可解释，非随机）
  const difficultyRank: Record<string, string[]> = {
    beginner: ["beginner", "intermediate"],
    intermediate: ["intermediate", "beginner", "advanced"],
    advanced: ["advanced", "intermediate", "expert"],
  };
  const order = difficultyRank[level] ?? difficultyRank.intermediate;
  const labTopic = [...data.hotTopics]
    .filter((t) => t.hasLab)
    .sort((a, b) => order.indexOf(a.difficulty) - order.indexOf(b.difficulty))[0];
  if (labTopic) {
    items.push({
      id: `lab-${labTopic.slug}`,
      kind: "lab",
      title: `动手实验：${labTopic.title}`,
      reason: `${labTopic.domainName} · ${DIFFICULTY_META[labTopic.difficulty]?.label ?? labTopic.difficulty} · 预计 ${labTopic.estimatedMinutes} 分钟`,
      href: `/knowledge/${labTopic.slug}`,
      cta: "进入实验",
    });
  } else if (data.experiments[0]) {
    items.push({
      id: "lab-generic",
      kind: "lab",
      title: `动手实验：${data.experiments[0].name}`,
      reason: "浏览器真实计算 · 无需 GPU",
      href: `/labs/${data.experiments[0].slug}`,
      cta: "打开实验室",
    });
  }
  return items.slice(0, 3);
}

/* ---------- 学习目标设置（可跳过；真实保存到用户档案） ---------- */
function GoalSetup({
  roles,
  level,
  setLevel,
  role,
  setRole,
  minutes,
  setMinutes,
  onSave,
  onSkip,
  saving,
}: {
  roles: string[];
  level: string;
  setLevel: (v: string) => void;
  role: string;
  setRole: (v: string) => void;
  minutes: number;
  setMinutes: (v: number) => void;
  onSave: () => void;
  onSkip: () => void;
  saving: boolean;
}) {
  return (
    <section className="rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text-primary)]">
            <Target className="h-4 w-4 text-[var(--accent-text)]" /> 花 30 秒设置学习目标
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--text-secondary)]">
            我们会据此匹配职业路线、生成今日计划并优先推荐适合你水平的内容。也可以随时跳过，之后在「我的学习」中补充。
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onSkip}>跳过</Button>
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div>
          <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">基础水平</p>
          <div className="flex flex-wrap gap-1.5">
            {[{ id: "beginner", label: "零基础 / 转行" }, { id: "intermediate", label: "有开发经验" }, { id: "advanced", label: "AI 从业者" }].map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => setLevel(o.id)}
                aria-pressed={level === o.id}
                className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                  level === o.id
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)] font-medium"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">职业方向（来自平台学习路线）</p>
          <select
            aria-label="职业方向"
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="min-h-9 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            {roles.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-medium text-[var(--text-muted)]">每日可用时间</p>
          <div className="flex flex-wrap gap-1.5">
            {[30, 60, 90].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutes(m)}
                aria-pressed={minutes === m}
                className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                  minutes === m
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)] font-medium"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                }`}
              >
                {m} 分钟
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4">
        <Button onClick={onSave} disabled={saving || !role}>
          {saving ? "正在保存…" : "生成我的学习计划"}
          {!saving && <ArrowRight className="h-3.5 w-3.5" />}
        </Button>
        <span className="ml-2.5 text-[11px] text-[var(--text-muted)]">保存后可在「我的学习 → 职业路线」调整</span>
      </div>
    </section>
  );
}

/* ---------- 页面 ---------- */
export default function HomePage() {
  const { user, authLoading, setAuthOpen, setAssistantContext, toast } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  // 学习目标设置（新用户可跳过）
  const [goalLevel, setGoalLevel] = useState("beginner");
  const [goalRole, setGoalRole] = useState("");
  const [goalMinutes, setGoalMinutes] = useState(60);
  const [goalSaving, setGoalSaving] = useState(false);
  const [goalDismissed, setGoalDismissed] = useState(false);

  const loadDash = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/dashboard?personalOnly=1", { cache: "no-store" });
      if (!res.ok) throw new Error(`服务返回 ${res.status}`);
      const json = (await res.json()) as DashboardData;
      setData(json);
      if (json.targetRole && !goalRole) setGoalRole(json.targetRole);
    } catch (e) {
      setError(e instanceof Error ? e.message : "未知错误");
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setAssistantContext({ type: "home", title: "学习首页" });
    // defer 到宏任务执行，避免 effect 体内同步 setState 级联渲染（与本仓库其他页面一致的模式）
    const timer = window.setTimeout(() => void loadDash(), 0);
    return () => window.clearTimeout(timer);
  }, [loadDash, setAssistantContext]);

  // 目标设置卡片：无职业目标且未主动跳过时出现（本地记录跳过状态；defer 读取避免渲染期同步 setState）
  const goalStorageKey = user ? `ainexus-goal-setup:${user.id}` : "ainexus-goal-setup:guest";
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem(goalStorageKey) === "skipped") setGoalDismissed(true);
      } catch { /* 隐私模式下忽略 */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [goalStorageKey]);

  const roleOptions = useMemo(() => {
    const roles = (data?.recommendedPaths ?? []).map((p) => p.targetRole).filter(Boolean);
    return Array.from(new Set(roles.length ? roles : ["AI 应用开发工程师"]));
  }, [data]);

  const plan = useMemo(() => (data ? derivePlan(data, goalLevel) : []), [data, goalLevel]);
  const weekMinutes = data ? Math.round(data.progress.recentMinutes) : 0;
  const activePath = data?.recommendedPaths.find((p) => p.progressPct > 0 && p.progressPct < 100) ?? data?.recommendedPaths[0];

  const saveGoal = async () => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setGoalSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_profile",
          displayName: user.displayName,
          targetRole: goalRole,
          dailyGoalMinutes: goalMinutes,
          bio: "",
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `服务返回 ${res.status}`);
      }
      toast?.("学习目标已保存，今日计划已生成");
      setGoalDismissed(true);
      await loadDash();
    } catch (e) {
      toast?.(`保存失败：${e instanceof Error ? e.message : "请稍后重试"}`);
    } finally {
      setGoalSaving(false);
    }
  };

  const skipGoal = () => {
    setGoalDismissed(true);
    try { window.localStorage.setItem(goalStorageKey, "skipped"); } catch { /* ignore */ }
  };

  /* ---------- 渲染 ---------- */
  if (authLoading || (loading && !data)) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-16 lg:px-6">
        <LoadingState label="正在读取你的学习状态…" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-[720px] px-4 py-16 lg:px-6">
        <Alert tone="error">
          <p className="font-semibold">学习工作台加载失败</p>
          <p className="mt-1.5">发生了什么：请求 /api/dashboard 失败（{error}）。</p>
          <p className="mt-1">可能原因：本地数据库服务未启动（`npm run db:preview`），或网络暂时不可用。</p>
          <p className="mt-1">可以如何处理：确认数据库服务运行后点击重试；数据不会因加载失败而丢失。</p>
          <Button className="mt-3" variant="outline" size="sm" onClick={() => { setLoading(true); void loadDash(); }}>
            <RefreshCw className="h-3.5 w-3.5" /> 重试
          </Button>
        </Alert>
      </div>
    );
  }

  const loggedIn = Boolean(user);
  const recent = data?.recentLearning ?? [];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 lg:px-6">
      {/* ======================= 登录前：价值与免费体验入口 ======================= */}
      {!loggedIn ? (
        <>
          <section className="relative overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-12 sm:px-10">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold tracking-widest text-[var(--accent-text)]">AI NEXUS · 智能学习与工程实践平台</p>
              <h1 className="mt-3 text-3xl font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-[38px]">
                不止看懂 AI，更能动手做出来
              </h1>
              <p className="mt-4 text-[15px] leading-relaxed text-[var(--text-secondary)]">
                从一个真实问题出发：理解原理 → 浏览器里真实计算实验 → 写代码 → 做企业项目 → 面试验证。
                每一步都留下可验证的学习证据，掌握度由证据驱动，而不是点击即完成。
              </p>

              <div className="mt-5 flex flex-wrap gap-1.5" aria-label="学习闭环">
                {LEARNING_LOOP.map((step, i) => (
                  <span key={step} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-mono text-[9px] text-[var(--accent-text)]">{String(i + 1).padStart(2, "0")}</span>
                    {step}
                  </span>
                ))}
              </div>

              <div className="mt-7 flex flex-wrap gap-2.5">
                <Button size="lg" onClick={() => setAuthOpen(true)}>
                  免费开始学习 <ArrowRight className="h-4 w-4" />
                </Button>
                <Button size="lg" variant="outline" onClick={() => router.push("/labs")}>
                  <Play className="h-4 w-4" /> 直接体验交互实验
                </Button>
              </div>
              <p className="mt-3 text-[11px] text-[var(--text-muted)]">
                核心实验在浏览器真实计算，无需 GPU、无需登录即可操作。
              </p>
            </div>
          </section>

          {/* 无需登录即可体验 */}
          <div className="mt-10">
            <CardSection
              title="无需登录即可体验"
              description="以下内容全部真实可用，先体验再决定是否注册"
              action={<Link href="/knowledge" className="text-xs font-medium text-[var(--accent-text)] hover:underline">查看全部知识课程 →</Link>}
            >
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(data?.hotTopics ?? []).slice(0, 3).map((t) => (
                  <Link
                    key={t.slug}
                    href={`/knowledge/${t.slug}`}
                    className="group rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--accent)]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="accent">{t.domainName}</Badge>
                      <span className={`text-[10px] font-medium ${DIFFICULTY_META[t.difficulty]?.color ?? "text-[var(--text-muted)]"}`}>
                        {DIFFICULTY_META[t.difficulty]?.label ?? t.difficulty}
                      </span>
                    </div>
                    <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{t.title}</h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">{t.summary}</p>
                    <div className="mt-3 flex items-center gap-3 text-[10.5px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1"><Timer className="h-3 w-3" /> {t.estimatedMinutes} 分钟</span>
                      {t.hasLab && <span className="inline-flex items-center gap-1 text-[var(--accent-text)]"><FlaskConical className="h-3 w-3" /> 含交互实验</span>}
                    </div>
                  </Link>
                ))}
                {data?.experiments[0] && (
                  <Link href={`/labs/${data.experiments[0].slug}`} className="group rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)]/30 p-4 transition-colors hover:border-[var(--accent)]">
                    <Badge tone="accent">交互实验</Badge>
                    <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{data.experiments[0].name}</h3>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">{data.experiments[0].description}</p>
                    <div className="mt-3 flex items-center gap-3 text-[10.5px] text-[var(--accent-text)]">
                      <span className="inline-flex items-center gap-1"><Play className="h-3 w-3" /> 浏览器真实计算，立即开始</span>
                    </div>
                  </Link>
                )}
                <Link href="/projects" className="group rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--accent)]">
                  <Badge tone="neutral">企业项目体验</Badge>
                  <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">真实业务背景的工程项目</h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    需求分析 → 架构 → 源码 → 测试 → 故障演练 → 交付，完整工程生命周期参与感。
                  </p>
                  <div className="mt-3 flex items-center gap-3 text-[10.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1"><FolderKanban className="h-3 w-3" /> {data?.counts.projects ?? 0} 个项目可体验</span>
                  </div>
                </Link>
                <Link href="/paths" className="group rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--accent)]">
                  <Badge tone="neutral">职业学习路线</Badge>
                  <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">按目标组织的阶段式学习</h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    阶段目标、前置知识、核心能力、实验与项目任务，有经验可跳过已掌握内容。
                  </p>
                  <div className="mt-3 flex items-center gap-3 text-[10.5px] text-[var(--text-muted)]">
                    <span className="inline-flex items-center gap-1"><Compass className="h-3 w-3" /> {data?.counts.learningPaths ?? 0} 条路线</span>
                  </div>
                </Link>
              </div>
            </CardSection>
          </div>

          {/* 学习闭环说明 */}
          <div className="mt-10">
            <CardSection title="为什么是 AI Nexus" description="真实交互与学习证据，而不是资料堆叠">
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { icon: FlaskConical, title: "浏览器真实计算", body: "Attention、BM25、RRF、LoRA 参数量、KV Cache、显存估算全部现场计算，结果可复算，不播放动画冒充运行。" },
                  { icon: LineChart, title: "证据驱动掌握度", body: "阅读、实验、测验、项目验收分别记录为学习证据；掌握度从「未学习」到「能够独立讲解」，每一级都可解释。" },
                  { icon: Layers3, title: "知识↔实验↔项目↔面试双向贯通", body: "任意知识点可跳进对应实验、代码与项目任务；项目里遇到陌生技术也能一键回到课程，工作状态不丢失。" },
                ].map(({ icon: Icon, title, body }) => (
                  <div key={title} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                    <Icon className="h-4.5 w-4.5 text-[var(--accent-text)]" />
                    <h3 className="mt-2.5 text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">{body}</p>
                  </div>
                ))}
              </div>
            </CardSection>
          </div>
        </>
      ) : (
        /* ======================= 登录后：学习工作台（只呈现下一步行动） ======================= */
        <>
          {/* 问候 + 本周速览 */}
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                {greeting()}，{data?.userDisplayName ?? user?.displayName ?? "同学"}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {data?.targetRole ? (
                  <>当前职业目标：<span className="font-medium text-[var(--text-primary)]">{data.targetRole}</span>{activePath ? <> · 进行中路线「{activePath.title}」</> : null}</>
                ) : (
                  "设置学习目标后，今日计划会按你的方向与水平生成。"
                )}
              </p>
            </div>
            <div className="flex items-center gap-4 text-center">
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">已记录学习</p>
                <p className="text-lg font-semibold text-[var(--text-primary)]">{weekMinutes}<span className="ml-0.5 text-[11px] font-normal text-[var(--text-muted)]">分钟</span></p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">已接触知识</p>
                <p className="text-lg font-semibold text-[var(--text-primary)]">{data?.progress.learnedTotal ?? 0}<span className="ml-0.5 text-[11px] font-normal text-[var(--text-muted)]">/{data?.progress.totalNodes ?? 0}</span></p>
              </div>
              <div>
                <p className="text-[11px] text-[var(--text-muted)]">可独立实现</p>
                <p className="text-lg font-semibold text-[var(--accent-text)]">{data?.progress.masteredTotal ?? 0}<span className="ml-0.5 text-[11px] font-normal text-[var(--text-muted)]">个</span></p>
              </div>
            </div>
          </div>

          {/* 学习目标设置（新用户） */}
          {user && !goalDismissed && !data?.targetRole && (
            <div className="mt-6">
              <GoalSetup
                roles={roleOptions}
                level={goalLevel}
                setLevel={setGoalLevel}
                role={goalRole || roleOptions[0]}
                setRole={setGoalRole}
                minutes={goalMinutes}
                setMinutes={setGoalMinutes}
                onSave={() => void saveGoal()}
                onSkip={skipGoal}
                saving={goalSaving}
              />
            </div>
          )}

          {/* 主行动区：继续上次学习 */}
          <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              {/* 继续上次学习 / 推荐第一步 */}
              {recent.length > 0 ? (
                <Link
                  href={`/knowledge/${recent[0].slug}`}
                  className="group block rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/30 p-5 transition-colors hover:border-[var(--accent)]"
                >
                  <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--accent-text)]">
                    <Play className="h-3.5 w-3.5" /> 继续上次学习
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">
                    {recent[0].title}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {recent[0].domainName} · 上次动作：{ACTION_LABEL[recent[0].action] ?? recent[0].action} · 阅读进度 {recent[0].progressPercent}% · {formatRelativeDate(recent[0].updatedAt)}
                  </p>
                  <div className="mt-3.5 max-w-md">
                    <Progress value={recent[0].progressPercent} />
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
                    回到学习位置 <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              ) : (
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
                  <div className="flex items-center gap-2 text-[11px] font-medium text-[var(--text-muted)]">
                    <Sparkles className="h-3.5 w-3.5" /> 开始你的第一个学习任务
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
                    {(data?.hotTopics ?? [])[0]?.title ?? "浏览知识课程"}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {(data?.hotTopics ?? [])[0]?.summary ?? "从核心知识点开始，完成一次知识 → 实验的完整闭环。"}
                  </p>
                  <Link href={`/knowledge/${(data?.hotTopics ?? [])[0]?.slug ?? ""}`}>
                    <Button className="mt-3.5" size="sm">
                      开始学习 <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                  </Link>
                </div>
              )}

              {/* 今日学习计划 */}
              <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-[var(--text-primary)]">
                    <ClipboardList className="h-4 w-4 text-[var(--accent-text)]" /> 今日学习计划
                  </h2>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    按「复习到期 → 路线推进 → 动手实验」生成 · 每日目标 {goalMinutes} 分钟
                  </span>
                </div>
                <ol className="mt-3.5 space-y-2.5">
                  {plan.map((item, i) => (
                    <li key={item.id}>
                      <Link
                        href={item.href}
                        className="group flex items-center gap-3.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 transition-colors hover:border-[var(--accent)]"
                      >
                        <span className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold ${
                          item.kind === "review" ? "bg-[var(--mastery-aware-soft)] text-[var(--mastery-aware)]" :
                          item.kind === "path" ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" :
                          "bg-[var(--status-intermediate-soft)] text-[var(--status-intermediate)]"
                        }`}>
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{item.title}</span>
                          <span className="mt-0.5 block text-[11px] text-[var(--text-muted)]">{item.reason}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--accent-text)]">
                          {item.cta} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            </div>

            {/* 侧栏：待复习 / 薄弱点 / 最近动态 */}
            <div className="space-y-5">
              <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
                <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                  <RefreshCw className="h-3.5 w-3.5 text-[var(--mastery-aware)]" /> 待复习知识点
                  {data && data.dueReviews.length > 0 && <Badge tone="warning">{data.dueReviews.length}</Badge>}
                </h2>
                {data && data.dueReviews.length > 0 ? (
                  <ul className="mt-3 space-y-1.5">
                    {data.dueReviews.slice(0, 4).map((r) => (
                      <li key={r.slug}>
                        <Link href={`/knowledge/${r.slug}`} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-default)] px-2.5 py-2 text-xs transition-colors hover:border-[var(--accent)]">
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-[var(--text-primary)]">{r.title}</span>
                            <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">{r.domainName}</span>
                          </span>
                          <span className={`shrink-0 text-[10px] font-medium ${MASTERY_META[r.level]?.color ?? "text-[var(--text-muted)]"}`}>
                            {r.levelLabel}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                    暂无到期复习。学习新知识后系统会按掌握度与遗忘曲线安排复习，不虚构进度。
                  </p>
                )}
              </section>

              <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
                <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                  <TrendingUp className="h-3.5 w-3.5 text-[var(--status-intermediate)]" /> 能力验证薄弱点
                </h2>
                <p className="mt-1 text-[10.5px] leading-relaxed text-[var(--text-muted)]">
                  仅来自已提交的测验与面试评价；未测验的维度如实标记，不以学习时长冒充能力分。
                </p>
                <ul className="mt-3 space-y-2">
                  {(data?.radar ?? []).slice(0, 4).map((axis) => (
                    <li key={axis.subject}>
                      <Link href="/train" className="group block">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">{axis.subject}</span>
                          <span className={`text-[10.5px] font-medium ${
                            axis.score === null ? "text-[var(--text-muted)]" :
                            axis.score >= 60 ? "text-[var(--success)]" : "text-[var(--warning)]"
                          }`}>
                            {axis.score === null ? "未测验" : `${axis.score} 分`}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          {axis.score !== null && (
                            <div
                              className={`h-full rounded-full ${axis.score >= 60 ? "bg-[var(--success)]" : "bg-[var(--warning)]"}`}
                              style={{ width: `${axis.score}%` }}
                            />
                          )}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link href="/train" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-text)] hover:underline">
                  去能力训练补齐 <ArrowRight className="h-3 w-3" />
                </Link>
              </section>

              <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
                <h2 className="flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)]">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--accent-text)]" /> 最近学习动态
                </h2>
                {recent.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {recent.slice(0, 4).map((r, i) => (
                      <li key={`${r.slug}-${i}`}>
                        <Link href={`/knowledge/${r.slug}`} className="flex items-start gap-2 rounded-md px-1 py-1.5 text-xs transition-colors hover:bg-[var(--bg-subtle)]">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-[var(--mastery-understood)]" />
                          <span className="min-w-0">
                            <span className="block truncate font-medium text-[var(--text-primary)]">{r.title}</span>
                            <span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">
                              {ACTION_LABEL[r.action] ?? r.action} · {formatRelativeDate(r.updatedAt)}
                            </span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2.5 text-xs text-[var(--text-muted)]">今天还没有学习记录。完成任意课程、实验或测验后会出现在这里。</p>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Link href="/profile" className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] px-2 py-1 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                    <GraduationCap className="h-3 w-3" /> 我的学习
                  </Link>
                  <Link href="/projects" className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] px-2 py-1 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                    <FolderKanban className="h-3 w-3" /> 工程实战
                  </Link>
                  <Link href="/labs" className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] px-2 py-1 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                    <FlaskConical className="h-3 w-3" /> 交互实验
                  </Link>
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return "夜深了";
  if (h < 11) return "早上好";
  if (h < 14) return "中午好";
  if (h < 18) return "下午好";
  return "晚上好";
}
