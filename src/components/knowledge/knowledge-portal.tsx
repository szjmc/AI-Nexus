"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/providers";
import {
  ArrowRight,
  BookOpen,
  Clock3,
  Compass,
  Network,
  RotateCcw,
  Search,
  X,
} from "lucide-react";
import { formatRelativeDate, MASTERY_META } from "@/lib/utils";
import { DomainVisual } from "@/components/knowledge/domain-visual";
import { KnowledgeDirectory } from "@/components/knowledge/knowledge-directory";
import { KnowledgeGraphWorkbench } from "@/components/knowledge/knowledge-graph-workbench";
import { KnowledgeQuickLab } from "@/components/knowledge/knowledge-quick-lab";
import type { KnowledgeDashboardSummary, KnowledgeDomain, KnowledgeNodeSummary, KnowledgeTopic } from "@/components/knowledge/knowledge-types";

type ViewMode = "explore" | "directory" | "graph";

function DomainCard({
  domain,
  nodes,
}: {
  domain: KnowledgeDomain;
  nodes: KnowledgeNodeSummary[];
}) {
  const learned = nodes.filter((node) => node.masteryLevel !== "unlearned").length;
  const mastered = nodes.filter((node) => (MASTERY_META[node.masteryLevel]?.rank ?? 0) >= 3).length;
  const completion = nodes.length ? Math.round((learned / nodes.length) * 100) : 0;
  const leadNode = nodes.find((node) => node.isCore) ?? nodes[0];
  return (
    <Link href={`/knowledge/domain/${domain.slug}`} className="group flex min-w-0 flex-col overflow-hidden nx-card transition-colors">
      <div className="flex items-start justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <div className="font-mono text-[11px] tracking-[0.15em] text-[var(--accent-text)]">DOMAIN {domain.code}</div>
          <h3 className="mt-1 text-lg font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{domain.name}</h3>
          <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{domain.enName}</p>
        </div>
        <span className="mt-1 flex shrink-0 items-center gap-1 font-mono text-xs tabular-nums text-[var(--text-muted)]"><BookOpen className="h-3 w-3" />{nodes.length}</span>
      </div>
      <div className="h-40 border-y border-[var(--border-default)] bg-[var(--bg-region)] p-3 sm:h-44"><DomainVisual slug={domain.slug} /></div>
      <div className="flex flex-1 flex-col px-5 py-4">
        <p className="line-clamp-2 min-h-[3.25em] text-sm leading-relaxed text-[var(--text-secondary)]">{domain.description}</p>
        <div className="mt-3 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--surface-tertiary)]"><div className="h-full bg-[var(--accent)]" style={{ width: `${completion}%` }} /></div>
          <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">已开始 {learned}/{nodes.length} · 已掌握 {mastered}</span>
          <ArrowRight className="h-3 w-3 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent)]" />
        </div>
        {leadNode && <span className="mt-3 truncate text-xs text-[var(--text-muted)]">从核心概念开始：{leadNode.title}</span>}
      </div>
    </Link>
  );
}

function SearchResults({ nodes, query }: { nodes: KnowledgeNodeSummary[]; query: string }) {
  const normalized = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => {
    if (!normalized) return [];
    return nodes.filter((node) => {
      const content = [node.title, node.enTitle, node.summary, node.domainName, node.topicName, node.coreDefinition, node.architecturePreview, node.formulaPreview, ...node.aliases, ...node.tags].filter(Boolean).join(" ").toLocaleLowerCase();
      return content.includes(normalized);
    });
  }, [nodes, normalized]);
  if (!normalized) return null;
  return (
    <section className="mb-8 overflow-hidden nx-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-4 py-3">
        <div><h2 className="text-sm font-semibold text-[var(--text-primary)]">知识点匹配</h2><p className="mt-0.5 text-xs text-[var(--text-muted)]">检索标题、别名、标签、领域、原理摘要与公式</p></div>
        <span className="font-mono text-xs tabular-nums text-[var(--text-muted)]">{matches.length} 个结果</span>
      </div>
      {matches.length ? <div className="grid divide-y divide-[var(--border-default)] md:grid-cols-2 md:divide-x md:divide-y-0">
        {matches.slice(0, 8).map((node) => <Link key={node.slug} href={`/knowledge/${node.slug}`} className="group p-3.5 hover:bg-[var(--bg-subtle)] sm:p-4">
          <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{node.title}</span>{node.isCore && <span className="rounded border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-1 py-0.5 text-xs text-[var(--accent-text)]">核心</span>}</div>
          {node.enTitle && <div className="mt-0.5 font-mono text-xs text-[var(--text-muted)]">{node.enTitle}</div>}
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">{node.coreDefinition || node.summary}</p>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]"><span className="truncate">{node.domainName} / {node.topicName}</span><ArrowRight className="h-3 w-3 shrink-0 text-transparent group-hover:text-[var(--accent)]" /></div>
        </Link>)}
      </div> : <div className="px-4 py-7 text-center text-xs text-[var(--text-muted)]">没有匹配项。可尝试中英文概念、别名、缩写或领域名。</div>}
      {matches.length > 8 && <div className="border-t border-[var(--border-default)] px-4 py-2 text-center text-xs text-[var(--text-muted)]">显示前 8 个结果；在目录模式中查看全部 {matches.length} 条</div>}
    </section>
  );
}

export default function KnowledgePortal() {
  const { setAssistantContext } = useApp();
  const [domains, setDomains] = useState<KnowledgeDomain[]>([]);
  const [topics, setTopics] = useState<KnowledgeTopic[]>([]);
  const [nodes, setNodes] = useState<KnowledgeNodeSummary[]>([]);
  const [dashboard, setDashboard] = useState<KnowledgeDashboardSummary | null>(null);
  const [mode, setMode] = useState<ViewMode>("explore");
  const [initialDomain, setInitialDomain] = useState("");
  const [graphFocus, setGraphFocus] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadData = useCallback(async () => {
    try {
      const [knowledgeResponse, dashboardResponse] = await Promise.all([
        fetch("/api/knowledge", { cache: "no-store" }),
        fetch("/api/dashboard", { cache: "no-store" }).catch(() => null),
      ]);
      if (!knowledgeResponse.ok) throw new Error("知识库数据暂时无法加载，请检查服务后重试。");
      const knowledge = await knowledgeResponse.json();
      setDomains(knowledge.domains ?? []);
      setTopics(knowledge.topics ?? []);
      setNodes(knowledge.nodes ?? []);
      if (dashboardResponse?.ok) {
        const dashboardData = await dashboardResponse.json().catch(() => null);
        if (dashboardData) setDashboard(dashboardData);
      }
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : "加载知识库失败，请重试。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadData(); }, 0);
    setAssistantContext({ type: "knowledge", title: "AI 技术知识门户" });
    return () => window.clearTimeout(timer);
  }, [loadData, setAssistantContext]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const requestedMode = params.get("mode");
      if (requestedMode === "directory" || requestedMode === "graph") setMode(requestedMode);
      const graphInitialFocus = params.get("focus");
      if (graphInitialFocus) setGraphFocus(graphInitialFocus);
      const query = params.get("q");
      if (query) setSearch(query);
      const domain = params.get("domain");
      if (domain) {
        setInitialDomain(domain);
        setMode("directory");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const nodeMapByDomain = useMemo(() => {
    const map = new Map<string, KnowledgeNodeSummary[]>();
    for (const domain of domains) map.set(domain.slug, []);
    for (const node of nodes) map.get(node.domainSlug)?.push(node);
    return map;
  }, [domains, nodes]);

  const setViewMode = (next: ViewMode) => {
    setMode(next);
    const url = new URL(window.location.href);
    if (next === "explore") url.searchParams.delete("mode");
    else url.searchParams.set("mode", next);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };

  const isLoaded = !loading && !loadError;
  const progressPct = dashboard?.progress.completionPct;
  const tabs: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = [
    { id: "explore", label: "探索门户", icon: <Compass className="h-3.5 w-3.5" /> },
    { id: "directory", label: "目录浏览", icon: <BookOpen className="h-3.5 w-3.5" /> },
    { id: "graph", label: "关系探索", icon: <Network className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <header className="mb-6 border-b border-[var(--border-default)] pb-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.18em] text-[var(--accent-text)]">AI KNOWLEDGE SYSTEM · 学习地图</div>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">AI 技术知识库</h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">从可验证的概念、结构关系与可复算公式出发，逐步建立 AI 知识体系。</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1"><BookOpen className="h-3 w-3" />{loading ? "…" : `${nodes.length} 个知识点`}</span>
              <span className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1"><Network className="h-3 w-3" />{dashboard?.counts.relations ?? "—"} 条关系</span>
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[var(--text-muted)]" />
              <input aria-label="搜索知识库" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && mode !== "directory") setViewMode("directory"); }} placeholder="搜索概念、缩写或英文名" className="h-11 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-10 pr-10 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none" />
              {search && <button type="button" onClick={() => setSearch("")} aria-label="清空搜索" className="absolute right-2.5 top-2.5 rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"><X className="h-3.5 w-3.5" /></button>}
            </div>
            <nav aria-label="知识库视图" className="flex w-full gap-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 lg:w-auto">
              {tabs.map((tab) => <button key={tab.id} type="button" onClick={() => setViewMode(tab.id)} aria-pressed={mode === tab.id} className={`inline-flex flex-1 items-center justify-center min-h-8 gap-1 whitespace-nowrap rounded-md px-1 py-2 text-xs sm:gap-2 sm:px-4 sm:text-sm transition-colors lg:flex-none ${mode === tab.id ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}>{tab.icon}{tab.label}</button>)}
            </nav>
          </div>
        </header>

        {loadError && <div role="alert" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-4 py-3 text-xs text-[var(--danger)]"><span>{loadError}</span><button type="button" onClick={() => { setLoading(true); setLoadError(""); void loadData(); }} className="inline-flex items-center gap-1 rounded border border-current px-2.5 py-1.5 text-xs font-medium"><RotateCcw className="h-3 w-3" />重试</button></div>}

        {loading && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0,1,2].map((item) => <div key={item} className="h-56 animate-pulse rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" />)}</div>}

        {isLoaded && mode === "explore" && <>
          <section className="mb-8 grid gap-4 nx-card p-4 sm:p-5 xl:grid-cols-[1.1fr_1fr] xl:gap-8 lg:p-6">
            <div className="flex flex-col justify-center">
              <div className="font-mono text-[11px] tracking-[0.12em] text-[var(--text-muted)]">CONCEPT → MECHANISM → PRACTICE</div>
              <h2 className="mt-2 max-w-2xl text-xl font-semibold leading-tight tracking-tight text-[var(--text-primary)] sm:text-2xl">把 AI 技术放进一张<br />可读、可走通的地图</h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--text-secondary)]">从目录查找概念，在图谱中追溯前置知识。进入专题后，可以对照公式与代码理解原理，再用实验验证参数变化如何影响结果。</p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => setViewMode("graph")} className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]"><Network className="h-3.5 w-3.5" />探索知识关系</button>
                <button type="button" onClick={() => setViewMode("directory")} className="inline-flex items-center gap-1.5 rounded border border-[var(--border-strong)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"><BookOpen className="h-3.5 w-3.5" />进入完整目录</button>
              </div>
            </div>
            <div className="grid gap-4 border-t border-[var(--border-default)] pt-4 sm:grid-cols-[0.8fr_1.2fr] xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
              <div className="flex flex-col justify-center">
                <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-[var(--text-muted)]">学习进度</span><span className="font-mono text-xs font-semibold tabular-nums text-[var(--accent-text)]">{progressPct == null ? "—" : `${progressPct}%`}</span></div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--bg-subtle)]"><div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${progressPct ?? 0}%` }} /></div>
                <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-[var(--text-muted)]"><span>{dashboard ? `${dashboard.progress.learnedTotal} / ${dashboard.progress.totalNodes} 已开始` : "学习记录暂不可用"}</span><span>{dashboard ? `${dashboard.progress.masteredTotal} 已掌握` : "—"}</span></div>
                <div className="mt-4 flex items-center gap-2 text-xs text-[var(--text-muted)]"><Clock3 className="h-3 w-3" />最近学习 {dashboard ? `${dashboard.progress.recentMinutes} 分钟` : "—"}</div>
              </div>
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
                <div className="text-xs font-semibold tracking-wide text-[var(--text-muted)]">KNOWLEDGE MAP</div>
                <div className="mt-2 grid grid-cols-4 divide-x divide-[var(--border-strong)] text-center">
                  <div><div className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">{domains.length}</div><div className="text-xs text-[var(--text-muted)]">领域</div></div>
                  <div><div className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">{nodes.length}</div><div className="text-xs text-[var(--text-muted)]">知识点</div></div>
                  <div><div className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">{topics.length}</div><div className="text-xs text-[var(--text-muted)]">专题</div></div>
                  <div><div className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">{dashboard?.counts.relations ?? "—"}</div><div className="text-xs text-[var(--text-muted)]">关系</div></div>
                </div>
                <p className="mt-3 border-t border-[var(--border-default)] pt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">每个领域从技术结构切入；搜索可按中英文名称、别名、标签和概念关键词定位。</p>
              </div>
            </div>
          </section>

          <SearchResults nodes={nodes} query={search} />

          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div><div className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent-text)]">{domains.length} DOMAINS</div><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">从领域进入</h2></div>
            <span className="text-xs text-[var(--text-muted)]">查看技术图解与学习进度</span>
          </div>
          <section className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {domains.map((domain) => <DomainCard key={domain.slug} domain={domain} nodes={nodeMapByDomain.get(domain.slug) ?? []} />)}
          </section>

          <section className="mt-10 grid gap-7 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="min-w-0">
              <div className="mb-3 flex items-end justify-between gap-3"><div><div className="text-[11px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">RECENT ACTIVITY</div><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">最近学习</h2></div><Link href="/profile" className="text-xs text-[var(--accent-text)] hover:underline">学习档案 <ArrowRight className="ml-0.5 inline h-3 w-3" /></Link></div>
              <div className="overflow-hidden nx-card">
                {dashboard?.recentLearning.length ? dashboard.recentLearning.map((item, index) => <Link key={`${item.slug}-${index}`} href={`/knowledge/${item.slug}`} className="group flex items-center gap-3 border-b border-[var(--border-default)] px-3.5 py-3 last:border-0 hover:bg-[var(--bg-subtle)] sm:px-4">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] font-mono text-xs text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{item.title}</span><span className="mt-0.5 block text-xs text-[var(--text-muted)]">{item.domainName} · {formatRelativeDate(item.updatedAt)}</span></span>
                  <span className="w-16 shrink-0"><span className="block text-right font-mono text-xs text-[var(--text-muted)]">{item.progressPercent}%</span><span className="mt-1 block h-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]"><span className="block h-full bg-[var(--accent)]" style={{ width: `${Math.max(0, Math.min(100, item.progressPercent))}%` }} /></span></span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-transparent group-hover:text-[var(--accent)]" />
                </Link>) : <div className="p-5"><p className="text-xs text-[var(--text-secondary)]">暂无最近学习记录。</p><p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">阅读知识点后，你可以在这里继续学习。</p><button type="button" onClick={() => setViewMode("directory")} className="mt-3 text-xs font-medium text-[var(--accent-text)]">从目录开始 <ArrowRight className="ml-0.5 inline h-3 w-3" /></button></div>}
              </div>
            </div>

            <div className="min-w-0">
              <div className="mb-3"><div className="text-[11px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">CORE & VIEWS</div><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">常用专题</h2><p className="mt-0.5 text-xs text-[var(--text-muted)]">按核心节点与实际访问量排序</p></div>
              <div className="divide-y divide-[var(--border-default)] overflow-hidden nx-card">
                {(dashboard?.hotTopics ?? []).slice(0, 5).map((topic) => <Link key={topic.slug} href={`/knowledge/${topic.slug}`} className="group flex items-start gap-2.5 px-3.5 py-2.5 hover:bg-[var(--bg-subtle)]">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border-default)] font-mono text-xs text-[var(--accent-text)]">{topic.isCore ? "C" : "·"}</span>
                  <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{topic.title}</span><span className="mt-0.5 block truncate text-xs text-[var(--text-muted)]">{topic.domainName} · {topic.viewCount} 次阅读</span></span>
                  <ArrowRight className="mt-1 h-3 w-3 shrink-0 text-transparent group-hover:text-[var(--accent)]" />
                </Link>)}
                {dashboard && dashboard.hotTopics.length === 0 && <p className="p-4 text-xs text-[var(--text-muted)]">暂无专题排序数据。</p>}
                {!dashboard && !loading && <p className="p-4 text-xs text-[var(--text-muted)]">暂时无法加载专题。</p>}
              </div>
            </div>
          </section>

          <section className="mt-10">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[11px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">INTERACTIVE LAB</div><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">核心原理 · 轻量实验</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">调整参数查看计算结果，进入实验室了解完整过程。</p></div><Link href="/labs" className="inline-flex items-center gap-1 text-xs text-[var(--accent-text)] hover:underline">全部实验室 <ArrowRight className="h-3 w-3" /></Link></div>
            <KnowledgeQuickLab initialKind="attention" />
          </section>
        </>}

        {isLoaded && mode === "directory" && <>
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><div className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent-text)]">BROWSE MODE · 目录浏览</div><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">按领域、主题与难度查找</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">搜索覆盖中英文名称、别名、标签、公式与原理摘要；筛选和学习状态取自知识库数据。</p></div><span className="font-mono text-xs text-[var(--text-muted)]">{nodes.length} published nodes</span></div>
          <KnowledgeDirectory domains={domains} nodes={nodes} keyword={search} initialDomain={initialDomain} />
        </>}

        {isLoaded && mode === "graph" && <>
          <div className="mb-4"><div className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent-text)]">EXPLORE RELATIONS</div><h2 className="mt-1 text-xl font-semibold text-[var(--text-primary)]">知识之间如何连接</h2><p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">选中节点查看关联知识，放大画布阅读详情。进入完整工作台可探索更多路径。</p></div>
          <KnowledgeGraphWorkbench mode="embedded" initialFocus={graphFocus} />
        </>}

        {!loading && !loadError && domains.length === 0 && <div className="rounded border border-dashed border-[var(--border-strong)] p-10 text-center text-xs text-[var(--text-muted)]">数据库中暂时没有已发布领域。</div>}
      </div>
    </div>
  );
}
