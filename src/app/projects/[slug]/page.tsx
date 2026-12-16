"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronRight, CheckCircle2, Circle, Clock, Info, Layers, AlertTriangle } from "lucide-react";
import { CodeBlock } from "@/components/code-block";
import { DIFFICULTY_META } from "@/lib/utils";
import { useApp } from "@/components/providers";

interface Task {
  id: number; phase: string; title: string; description: string;
  deliverable: string; acceptanceCriteria: string; estimatedHours: number;
  status: "todo" | "in_progress" | "done"; notes: string;
}

interface ProjectDetail {
  project: {
    id: number; slug: string; code: string; title: string; industry: string;
    difficulty: string; estimatedHours: number; summary: string;
    stackJson: string[]; metricsDisclaimer: string;
    specJson: {
      background: string; prdGoals: string[]; prdNonGoals: string[];
      archLayers: { layer: string; components: string[]; note: string }[];
      techChoices: { topic: string; choice: string; reason: string }[];
      businessFlow: string[]; dataFlow: string[];
      erEntities: { table: string; pk: string; fields: string; relation: string }[];
      apis: { method: string; path: string; desc: string; auth: string }[];
      dirTree: string; coreCodeTitle: string; coreCode: string;
      deployYaml: string; perfPlan: string[]; challenges: string[];
      troubleshooting: { symptom: string; rootCause: string; resolution: string }[];
      interviewPitch: string; interviewFollowUps: { q: string; a: string }[];
      targetMetrics: { label: string; value: string; kind: string }[];
    };
  };
  tasks: Task[];
  isDemoPreview: boolean;
}

export default function ProjectDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, setAuthOpen, setAssistantContext, toast } = useApp();
  const [data, setData] = useState<ProjectDetail | null>(null);
  const [tab, setTab] = useState<"tasks" | "arch" | "code" | "interview">("arch");

  useEffect(() => {
    fetch(`/api/projects/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ProjectDetail | null) => {
        if (d) {
          setData(d);
          setAssistantContext({ type: "project", slug: d.project.slug, title: `实战项目：${d.project.title}`, snippet: d.project.summary });
        }
      });
  }, [slug, user?.id, setAssistantContext]);

  const cycleTask = async (task: Task) => {
    if (!user) { setAuthOpen(true); toast("请先登录后记录实战任务进度", "info"); return; }
    const next: Task["status"] = task.status === "todo" ? "in_progress" : task.status === "in_progress" ? "done" : "todo";
    const res = await fetch("/api/projects/progress", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: task.id, status: next }),
    });
    if (res.ok && data) {
      setData({ ...data, tasks: data.tasks.map((t) => (t.id === task.id ? { ...t, status: next } : t)) });
      toast(`任务状态已更新为「${next === "done" ? "已完成" : next === "in_progress" ? "进行中" : "待开始"}」`, "success");
    }
  };

  if (!data) return <div className="p-10 text-center text-xs text-[var(--text-muted)]">正在加载企业实战项目方案...</div>;
  const { project: p, tasks } = data;
  const s = p.specJson;
  const doneCount = tasks.filter((t) => t.status === "done").length;
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-6 lg:px-6 space-y-6">
      <div className="text-xs text-[var(--text-muted)] flex items-center gap-1">
        <Link href="/projects" className="hover:text-[var(--accent-text)]">项目实战中心</Link>
        <ChevronRight className="h-3 w-3" />
        <span>{p.code}</span>
      </div>

      <header className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-white dark:bg-slate-200 dark:text-slate-900">{p.code}</span>
              <span className="text-[var(--text-muted)]">{p.industry}</span>
              <span className={`rounded border px-1.5 py-0 text-[10.5px] ${(DIFFICULTY_META[p.difficulty] ?? DIFFICULTY_META.advanced).bg} ${(DIFFICULTY_META[p.difficulty] ?? DIFFICULTY_META.advanced).color}`}>
                {(DIFFICULTY_META[p.difficulty] ?? DIFFICULTY_META.advanced).label}
              </span>
            </div>
            <h1 className="mt-1.5 text-2xl font-bold text-[var(--text-primary)]">{p.title}</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-3xl">{p.summary}</p>
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-2.5 text-right min-w-[150px]">
            <div className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">{pct}%</div>
            <div className="text-[11px] text-[var(--text-muted)]">{doneCount} / {tasks.length} 阶段任务完成</div>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-4 pt-1">
          {s.targetMetrics.map((m) => (
            <div key={m.label} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-[var(--text-muted)]">{m.label}</span>
                <span className={`rounded px-1 ${m.kind === "预期目标" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"}`}>{m.kind}</span>
              </div>
              <div className="mt-1 font-mono text-sm font-bold text-[var(--text-primary)]">{m.value}</div>
            </div>
          ))}
        </div>
        <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]"><Info className="h-3.5 w-3.5 text-amber-500 shrink-0" /> {p.metricsDisclaimer}</p>
      </header>

      <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 text-xs">
        {[
          { id: "arch", label: "PRD / 架构 / ER / API" },
          { id: "code", label: "目录结构 / 核心代码 / 部署与压测" },
          { id: "interview", label: "难点 / 排障 / 面试讲解" },
          { id: "tasks", label: `分阶段开发任务 (${doneCount}/${tasks.length})` },
        ].map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id as typeof tab)} className={`rounded-md px-3.5 py-2 font-medium ${tab === t.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)]"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "arch" && (
        <div className="space-y-5 text-xs">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--border-default)] p-4 space-y-2">
              <h2 className="text-sm font-bold">业务背景与模拟数据说明</h2>
              <p className="leading-relaxed text-[var(--text-secondary)]">{s.background}</p>
            </div>
            <div className="rounded-lg border border-[var(--border-default)] p-4 space-y-2">
              <h2 className="text-sm font-bold">PRD 核心目标与非目标</h2>
              <ul className="list-disc ml-4 space-y-1 text-[var(--text-secondary)]">{s.prdGoals.map((g, i) => <li key={i}>{g}</li>)}</ul>
              <p className="pt-1 text-rose-600 dark:text-rose-400 font-medium">非目标（边界）：{s.prdNonGoals.join(" ")}</p>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold mb-2"><Layers className="h-4 w-4 text-[var(--accent)]" /> 系统总体分层架构</h2>
            {s.archLayers.map((l) => (
              <div key={l.layer} className="grid gap-2 md:grid-cols-12 items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
                <div className="md:col-span-3 font-bold text-[var(--accent-text)]">{l.layer}</div>
                <div className="md:col-span-5 flex flex-wrap gap-1.5">
                  {l.components.map((cp) => <span key={cp} className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px]">{cp}</span>)}
                </div>
                <div className="md:col-span-4 text-[11px] text-[var(--text-muted)]">{l.note}</div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--border-default)] p-4">
              <h2 className="text-sm font-bold mb-2">核心业务流程</h2>
              <div className="flex flex-wrap items-center gap-1.5">
                {s.businessFlow.map((step, i) => (
                  <React.Fragment key={i}>
                    <span className="rounded bg-[var(--bg-surface)] border border-[var(--border-default)] px-2 py-1">{i + 1}. {step}</span>
                    {i < s.businessFlow.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-[var(--accent)]" />}
                  </React.Fragment>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-default)] p-4">
              <h2 className="text-sm font-bold mb-2">关键技术选型依据</h2>
              <div className="space-y-1.5">
                {s.techChoices.map((tc) => (
                  <div key={tc.topic} className="rounded bg-[var(--bg-surface)] p-2">
                    <strong>{tc.topic} → <span className="text-[var(--accent-text)]">{tc.choice}</span></strong>
                    <p className="text-[var(--text-secondary)] mt-0.5">{tc.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
              <table className="w-full text-left">
                <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-default)] text-[11px] text-[var(--text-muted)]">
                  <tr><th className="p-2.5">数据库实体 (ER)</th><th className="p-2.5">核心字段</th><th className="p-2.5">关系</th></tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {s.erEntities.map((e) => (
                    <tr key={e.table}><td className="p-2.5 font-mono font-semibold">{e.table}</td><td className="p-2.5 font-mono text-[10.5px] text-[var(--text-secondary)]">{e.fields}</td><td className="p-2.5 text-[var(--text-muted)]">{e.relation}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
              <table className="w-full text-left">
                <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-default)] text-[11px] text-[var(--text-muted)]">
                  <tr><th className="p-2.5">API 端点</th><th className="p-2.5">说明</th><th className="p-2.5">鉴权</th></tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {s.apis.map((a) => (
                    <tr key={a.path}><td className="p-2.5 font-mono text-[11px]"><span className="font-bold text-emerald-600">{a.method}</span> {a.path}</td><td className="p-2.5 text-[var(--text-secondary)]">{a.desc}</td><td className="p-2.5 text-[var(--text-muted)]">{a.auth}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "code" && (
        <div className="space-y-4">
          <CodeBlock code={s.dirTree} language="bash" title="推荐项目目录结构" />
          <CodeBlock code={s.coreCode} language={s.coreCode.trimStart().startsWith("WITH") ? "sql" : "python"} title={s.coreCodeTitle} />
          <CodeBlock code={s.deployYaml} language="yaml" title="容器化部署配置参考" />
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs">
            <h3 className="font-bold mb-1.5">性能压测与验证方法</h3>
            <ul className="list-disc ml-4 space-y-1 text-[var(--text-secondary)]">{s.perfPlan.map((pp, i) => <li key={i}>{pp}</li>)}</ul>
          </div>
        </div>
      )}

      {tab === "interview" && (
        <div className="space-y-4 text-xs">
          <div className="rounded-lg border border-[var(--border-default)] p-4">
            <h2 className="text-sm font-bold mb-2">常见技术难点</h2>
            <ul className="list-disc ml-4 space-y-1 text-[var(--text-secondary)]">{s.challenges.map((ch, i) => <li key={i}>{ch}</li>)}</ul>
          </div>
          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)]">
            <table className="w-full text-left">
              <thead className="bg-[var(--bg-surface)] border-b border-[var(--border-default)] text-[11px] text-[var(--text-muted)]">
                <tr><th className="p-3">故障现象</th><th className="p-3">根因</th><th className="p-3">解决方案</th></tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {s.troubleshooting.map((ts, i) => (
                  <tr key={i}><td className="p-3 font-medium inline-flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" /> {ts.symptom}</td><td className="p-3 text-[var(--text-secondary)]">{ts.rootCause}</td><td className="p-3 text-[var(--text-secondary)]">{ts.resolution}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)]/40 p-4 space-y-2">
            <h2 className="text-sm font-bold text-[var(--accent-text)]">面试 2 分钟项目讲解话术框架</h2>
            <p className="leading-relaxed text-[var(--text-primary)]">{s.interviewPitch}</p>
          </div>
          <div className="space-y-2">
            {s.interviewFollowUps.map((fu, i) => (
              <div key={i} className="rounded-lg border border-[var(--border-default)] p-3.5">
                <p className="font-semibold text-[var(--accent-text)]">追问 {i + 1}：{fu.q}</p>
                <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{fu.a}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="space-y-2.5">
          {data.isDemoPreview && <p className="text-xs text-amber-700 dark:text-amber-400">当前为演示预览，登录后点击任务即可切换并持久化您的个人进度。</p>}
          {tasks.map((t) => (
            <div key={t.id} className="flex items-start justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 text-xs">
              <button type="button" onClick={() => cycleTask(t)} className="flex items-start gap-3 text-left flex-1 min-w-0">
                {t.status === "done" ? <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" /> : t.status === "in_progress" ? <Clock className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" /> : <Circle className="h-5 w-5 text-[var(--border-strong)] shrink-0 mt-0.5" />}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0 text-[10px] font-medium text-[var(--text-muted)]">{t.phase}</span>
                    <span className={`font-semibold text-sm ${t.status === "done" ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"}`}>{t.title}</span>
                  </div>
                  <p className="text-[var(--text-secondary)]">{t.description}</p>
                  <p className="font-mono text-[10.5px] text-[var(--accent-text)]">交付物：{t.deliverable}</p>
                </div>
              </button>
              <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">~{t.estimatedHours}h</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
