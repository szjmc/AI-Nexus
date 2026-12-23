"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock, FlaskConical, Network } from "lucide-react";
import { z } from "zod";
import { useApp } from "@/components/providers";
import { analyzeDependencies } from "@/lib/career/graph";
import { emptyJournal, type LearningJournal } from "@/lib/learning/model";
import { readJournal, recordEvent, subscribeJournal } from "@/lib/learning/store";
import { vault } from "@/runtime/storage";

const nodeSchema = z.object({ nodeId: z.number(), slug: z.string(), title: z.string(), estimatedMinutes: z.number().nullable(), labRoute: z.string().nullable(), domainName: z.string(), isRequired: z.boolean() }).strip();
const pathSchema = z.object({ slug: z.string(), title: z.string(), targetRole: z.string(), difficulty: z.string(), description: z.string(), outcomesJson: z.array(z.string()), stages: z.array(z.object({ stageName: z.string(), stageOrder: z.number(), nodes: z.array(nodeSchema) })) }).strip();
const catalogSchema = z.object({ paths: z.array(pathSchema), dependencies: z.array(z.object({ source: z.string(), sourceTitle: z.string(), target: z.string() })) });
type Catalog = z.infer<typeof catalogSchema>;
const button = "inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm hover:border-[var(--accent)] disabled:opacity-50";

function PathsInner() {
  const params = useSearchParams();
  const initialSlug = params.get("slug");
  const { user, setAssistantContext } = useApp();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [journal, setJournal] = useState<LearningJournal>(emptyJournal);
  const [selected, setSelected] = useState(initialSlug ?? "");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("正在加载路线…");
  const [pending, setPending] = useState(false);
  const reload = useCallback(async () => { try { setJournal(await readJournal()); } catch { setMessage("无法读取本地学习记录，请检查浏览器存储权限。"); } }, []);
  useEffect(() => {
    setAssistantContext({ type: "paths", title: "职业学习路线" });
    const timer = window.setTimeout(() => void reload(), 0);
    const off = subscribeJournal(() => void reload());
    return () => { window.clearTimeout(timer); off(); };
  }, [reload, setAssistantContext]);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch("/api/paths", { cache: "no-store" });
        if (!response.ok) throw Error("无法加载路线");
        const value = catalogSchema.parse(await response.json());
        if (!cancelled) { setCatalog(value); setMessage(""); }
        // The stripped catalog deliberately excludes server/demo mastery and user progress.
        try { await vault<Catalog>("career-catalog-v1", () => value); } catch { if (!cancelled) setMessage("路线已加载，但无法缓存到本机。 "); }
      } catch {
        try { const value = catalogSchema.parse(await vault<Catalog>("career-catalog-v1")); if (!cancelled) { setCatalog(value); setMessage("当前使用本机缓存的路线，内容可能不是最新版本。"); } }
        catch { if (!cancelled) setMessage("路线加载失败，请联网访问一次以缓存路线内容。"); }
      }
    };
    void load(); return () => { cancelled = true; };
  }, []);
  const enrolled = [...journal.events].reverse().find(e => e.event_type === "path.enrolled" || e.event_type === "path.switched")?.resource_id;
  const current = catalog?.paths.find(p => p.slug === (selected || enrolled)) ?? catalog?.paths[0];
  const nodes = useMemo(() => current?.stages.flatMap(s => s.nodes) ?? [], [current]);
  const completed = useMemo(() => {
    const state = new Map<string, boolean>();
    for (const event of journal.events) if (event.event_type === "path.node.completed" && event.source_module === "career-path" && typeof event.result.completed === "boolean") state.set(event.resource_id, event.result.completed);
    return new Set([...state].filter(([, value]) => value).map(([key]) => key));
  }, [journal]);
  const graph = useMemo(() => analyzeDependencies(nodes.map(n => n.slug), catalog?.dependencies ?? [], completed), [nodes, catalog, completed]);
  const required = nodes.filter(n => n.isRequired);
  const done = required.filter(n => completed.has(n.slug)).length;
  const minutes = nodes.reduce((sum, n) => sum + (n.estimatedMinutes ?? 0), 0);
  const remaining = nodes.filter(n => !completed.has(n.slug)).reduce((sum, n) => sum + (n.estimatedMinutes ?? 0), 0);
  const next = nodes.find(n => n.slug === graph.available[0]);
  const visiblePaths = (catalog?.paths ?? []).filter(p => `${p.title} ${p.targetRole}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const record = async (type: "path.enrolled" | "path.switched" | "path.node.completed", resource: string, result: { completed?: boolean; path?: string }) => {
    setPending(true); setMessage("");
    try {
      await recordEvent({ event_id: crypto.randomUUID(), user_id: user ? String(user.id) : null, session_id: crypto.randomUUID(), event_type: type, source_module: "career-path", resource_id: resource, knowledge_ids: type === "path.node.completed" ? [resource] : [], runtime_mode: "local", timestamp: new Date().toISOString(), duration: null, result, evidence_id: null, schema_version: 1, verification: "self_reported" });
      await reload();
    } catch { setMessage("本地记录保存失败，请检查存储权限后重试。"); } finally { setPending(false); }
  };
  return <div className="mx-auto max-w-[1500px] px-4 py-6 lg:px-6">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-default)] pb-5"><div><p className="text-xs font-semibold tracking-widest text-[var(--accent-text)]">CAREER LEARNING PATHS</p><h1 className="mt-1 text-2xl font-semibold">职业学习路线</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">基于真实路线节点与知识前置关系，规划下一步学习。</p></div><Link href="/profile" className={button}>学习中心</Link></div>
    {message && <p role="status" className="mb-4 rounded-md border border-[var(--border-default)] px-3 py-2 text-sm">{message}</p>}
    <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]"><aside><label htmlFor="path-search" className="sr-only">搜索路线</label><input id="path-search" className="mb-3 w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm" placeholder="搜索职业方向" value={query} onChange={e => setQuery(e.target.value)} /><nav aria-label="职业路线" className="flex gap-1 overflow-x-auto lg:flex-col">{visiblePaths.map(p => <button key={p.slug} type="button" aria-current={p.slug === current?.slug ? "page" : undefined} onClick={() => setSelected(p.slug)} className={`min-w-[170px] rounded-md px-3 py-2.5 text-left text-sm lg:min-w-0 ${p.slug === current?.slug ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}><span>{p.title}</span>{enrolled === p.slug && <span className="mt-1 block text-xs font-normal">当前路线</span>}</button>)}</nav></aside>
      {current && <section className="min-w-0 space-y-5"><header><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold">{current.title}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{current.targetRole} · {current.description}</p></div><button type="button" className={button} disabled={pending || enrolled === current.slug} onClick={() => void record(enrolled ? "path.switched" : "path.enrolled", current.slug, {})}>{enrolled === current.slug ? "当前路线" : "设为当前路线"}</button></div><div className="mt-4 grid gap-3 sm:grid-cols-3">{[{ label: "必修内容自报进度", value: `${done} / ${required.length}` }, { label: "节点预计合计", value: `${minutes} 分钟` }, { label: "未自报完成预计", value: `${remaining} 分钟` }].map(item => <div key={item.label} className="border-l-2 border-[var(--border-default)] pl-3"><p className="text-xs text-[var(--text-muted)]">{item.label}</p><p className="mt-1 text-lg font-semibold">{item.value}</p></div>)}</div><p className="mt-3 text-xs text-[var(--text-muted)]">时长只汇总已有知识节点估算，不包含实验、项目或面试；自报学习完成不等于能力验证。</p></header>
        <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"><h3 className="font-semibold">下一步学习</h3>{next ? <p className="mt-2 text-sm text-[var(--text-secondary)]">基于已记录的前置内容：<Link className="font-medium text-[var(--accent-text)]" href={`/knowledge/${next.slug}`}>{next.title} <ArrowRight size={14} className="inline" /></Link></p> : <p className="mt-2 text-sm text-[var(--text-secondary)]">{graph.cycleOrBlocked.length ? "路线前置关系存在循环或受循环影响，请先检查知识图谱。" : nodes.every(n => completed.has(n.slug)) ? "已自报完成所有路线节点；尚不代表毕业或通过考核。" : "暂无线性可推荐节点，请先处理下方列出的前置知识。"}</p>}<div className="mt-3 flex flex-wrap gap-2"><Link href={`/graph?path=${current.slug}`} className={button}><Network size={15} /> 查看知识图谱</Link><Link href="/interview" className={button}>面试训练</Link></div></section>
        <section><h3 className="mb-2 font-semibold">阶段与知识任务</h3><p className="mb-3 text-sm text-[var(--text-secondary)]">展开阶段查看任务和前置条件；即使尚未满足，仍可进入学习。</p><div className="space-y-2">{current.stages.map((stage, stageIndex) => <details key={`${current.slug}-${stage.stageOrder}`} open={stageIndex === 0 ? true : undefined} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]"><summary className="cursor-pointer px-4 py-3 text-sm font-semibold">{stage.stageName} <span className="ml-2 text-xs font-normal text-[var(--text-muted)]">{stage.nodes.filter(n => completed.has(n.slug)).length} / {stage.nodes.length} 已自报</span></summary><div className="divide-y divide-[var(--border-default)] border-t border-[var(--border-default)]">{stage.nodes.map(n => { const missing = graph.missing[n.slug] ?? []; return <div key={n.slug} className="px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><Link className="text-sm font-medium hover:text-[var(--accent-text)]" href={`/knowledge/${n.slug}`}>{n.title}</Link><span className="ml-2 text-xs text-[var(--text-muted)]">{n.domainName} · {n.isRequired ? "必修" : "选修"} · <Clock size={12} className="inline" /> {n.estimatedMinutes ?? "未知"} 分钟</span></div><div className="flex gap-2">{n.labRoute && <Link href={n.labRoute} className={button}><FlaskConical size={14} />实验</Link>}<button type="button" disabled={pending} className={button} onClick={() => void record("path.node.completed", n.slug, { completed: !completed.has(n.slug), path: current.slug })}><CheckCircle2 size={14} />{completed.has(n.slug) ? "撤销自报" : "自报已学习"}</button></div></div>{missing.length > 0 && <p className="mt-2 text-xs text-[var(--text-muted)]">未自报前置：{missing.map((id, i) => <React.Fragment key={id}>{i > 0 && "、"}<Link href={`/knowledge/${id}`} className="text-[var(--accent-text)]">{catalog?.dependencies.find(d => d.source === id)?.sourceTitle ?? id}</Link></React.Fragment>)}</p>}</div>; })}</div></details>)}</div></section>
      </section>}
    </div>
  </div>;
}
export default function PathsPage() { return <Suspense fallback={<div className="p-8 text-sm">加载中…</div>}><PathsInner /></Suspense>; }
