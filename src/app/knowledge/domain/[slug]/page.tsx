"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, FlaskConical, Network, Search } from "lucide-react";
import { useApp } from "@/components/providers";
import { DomainVisual } from "@/components/knowledge/domain-visual";
import { MathBlock } from "@/components/math-text";
import { KnowledgeMicroDiagram } from "@/components/knowledge/knowledge-micro-diagram";
import { KnowledgeQuickLab } from "@/components/knowledge/knowledge-quick-lab";
import type { KnowledgeDashboardSummary, KnowledgeDomain, KnowledgeNodeSummary, KnowledgeTopic } from "@/components/knowledge/knowledge-types";
import type { KnowledgeQuickLabKind } from "@/lib/engines/knowledge-preview-engine";

const QUICK_PREVIEW: Partial<Record<string, KnowledgeQuickLabKind>> = {
  math: "cosine",
  ml: "gradient",
  dl: "attention",
  llm: "kv-cache",
  training: "lora",
  prompt: "chunking",
  rag: "rrf",
  inference: "kv-cache",
};

interface KnowledgePayload {
  domains: KnowledgeDomain[];
  topics: KnowledgeTopic[];
  nodes: KnowledgeNodeSummary[];
}

export default function KnowledgeDomainPage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const { setAssistantContext } = useApp();
  const [domain, setDomain] = useState<KnowledgeDomain | null>(null);
  const [topics, setTopics] = useState<KnowledgeTopic[]>([]);
  const [nodes, setNodes] = useState<KnowledgeNodeSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setAssistantContext({ type: "knowledge", title: "AI 技术领域专题" });
    fetch(`/api/knowledge?domain=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("领域内容暂时无法加载，请重试。");
        return response.json() as Promise<KnowledgePayload>;
      })
      .then((payload) => {
        if (!active) return;
        const matchedDomain = payload.domains.find((item) => item.slug === slug);
        setDomain(matchedDomain ?? null);
        setTopics(payload.topics.filter((topic) => topic.domainId === matchedDomain?.id));
        setNodes(payload.nodes ?? []);
        if (matchedDomain) setAssistantContext({ type: "knowledge", title: `${matchedDomain.name} · 技术专题` });
      })
      .catch((reason: Error) => { if (active) setError(reason.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug, setAssistantContext]);

  const [dashboard, setDashboard] = useState<KnowledgeDashboardSummary | null>(null);
  useEffect(() => {
    let active = true;
    fetch("/api/dashboard", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).then((data) => { if (active && data) setDashboard(data); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const query = search.trim().toLocaleLowerCase();
  const domainNodes = useMemo(() => {
    if (!query) return nodes;
    return nodes.filter((node) => [node.title, node.enTitle, node.summary, node.coreDefinition, node.architecturePreview, node.formulaPreview, ...node.aliases, ...node.tags].filter(Boolean).join(" ").toLocaleLowerCase().includes(query));
  }, [nodes, query]);

  const grouped = useMemo(() => topics.map((topic) => ({
    topic,
    nodes: domainNodes.filter((node) => node.topicId === topic.id),
  })).filter((group) => group.nodes.length > 0), [topics, domainNodes]);
  const learned = nodes.filter((node) => node.masteryLevel !== "unlearned").length;
  const mastered = nodes.filter((node) => (node.masteryLevel === "implementable" || node.masteryLevel === "production" || node.masteryLevel === "teachable")).length;
  const labNodes = nodes.filter((node) => node.hasLab && node.labRoute && node.labRoute.startsWith("/"));
  const labs = Array.from(new Map(labNodes.map((node) => [node.labRoute!, { route: node.labRoute!, nodes: labNodes.filter((item) => item.labRoute === node.labRoute) }])).values());
  const previewKind = domain ? QUICK_PREVIEW[domain.slug] : undefined;
  const progress = dashboard?.domainPanorama.find((item) => item.slug === slug);

  if (loading) return <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><div className="h-72 animate-pulse rounded border border-[var(--border-default)] bg-[var(--bg-surface)]" /></main>;
  if (error || !domain) return <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6"><div className="rounded border border-dashed border-[var(--border-strong)] p-10 text-center"><p className="text-sm font-medium text-[var(--text-primary)]">{error || "找不到这个技术领域"}</p><Link href="/knowledge" className="mt-4 inline-flex items-center gap-1 text-xs text-[var(--accent-text)]"><ArrowLeft className="h-3 w-3" />返回知识门户</Link></div></main>;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]"><Link href="/knowledge" className="hover:text-[var(--accent-text)]">AI 技术知识库</Link><span>/</span><span>{domain.name}</span></div>
          <div className="flex items-center gap-2"><Link href={nodes[0] ? `/graph?focus=${encodeURIComponent(nodes[0].slug)}` : "/graph"} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"><Network className="h-3 w-3" />关系探索</Link><Link href="/knowledge?mode=directory" className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"><BookOpen className="h-3 w-3" />目录模式</Link></div>
        </div>

        <section className="grid gap-4 overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] lg:grid-cols-[1.15fr_0.85fr]">
          <div className="flex flex-col justify-center p-4 sm:p-6 lg:p-7">
            <div className="font-mono text-[10px] tracking-[0.18em] text-[var(--accent-text)]">DOMAIN {domain.code} · TECHNICAL FIELD</div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">{domain.name}</h1>
            <div className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">{domain.enName}</div>
            <p className="mt-4 max-w-2xl text-xs leading-relaxed text-[var(--text-secondary)]">{domain.description}</p>
            <div className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--border-default)] pt-4 sm:max-w-md">
              <div><div className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">{nodes.length}</div><div className="text-[9px] text-[var(--text-muted)]">发布知识点</div></div>
              <div><div className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">{learned}/{nodes.length}</div><div className="text-[9px] text-[var(--text-muted)]">已有学习记录</div></div>
              <div><div className="font-mono text-lg font-semibold tabular-nums text-[var(--text-primary)]">{mastered}</div><div className="text-[9px] text-[var(--text-muted)]">理解或已掌握</div></div>
            </div>
            {progress && <div className="mt-3 max-w-md"><div className="mb-1 flex justify-between text-[9px] text-[var(--text-muted)]"><span>领域掌握度均值</span><span className="font-mono tabular-nums">{progress.avgScore}%</span></div><div className="h-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]"><div className="h-full bg-[var(--accent)]" style={{ width: `${progress.avgScore}%` }} /></div></div>}
          </div>
          <div className="relative min-h-[175px] border-t border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 sm:min-h-[230px] lg:border-l lg:border-t-0 lg:p-6"><div className="absolute left-4 top-3 font-mono text-[9px] tracking-wide text-[var(--text-muted)]">TECHNICAL STRUCTURE · SCHEMATIC</div><div className="h-full min-h-[145px] pt-5 sm:min-h-[190px]"><DomainVisual slug={domain.slug} /></div><div className="absolute bottom-3 right-4 text-[9px] text-[var(--text-muted)]">原理结构示意 · 非数据库关系图</div></div>
        </section>

        <nav aria-label="领域专题" className="my-5 flex gap-2 overflow-x-auto border-b border-[var(--border-default)] pb-3">{topics.map((topic) => <a key={topic.id} href={`#topic-${topic.slug}`} className="shrink-0 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">{topic.name}</a>)}</nav>

        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><div className="text-[10px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">TOPIC INDEX · 原有专题结构</div><h2 className="mt-1 text-lg font-semibold text-[var(--text-primary)]">知识点与技术脉络</h2></div>
          <div className="relative w-full sm:max-w-xs"><Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="在当前领域中查找概念" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-2 text-[11px] text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none" /></div>
        </div>

        <div className="space-y-9">
          {grouped.map(({ topic, nodes: topicNodes }) => <section key={topic.id} id={`topic-${topic.slug}`} className="scroll-mt-24">
            <div className="mb-3 flex flex-wrap items-end gap-2 border-b border-[var(--border-strong)] pb-2.5"><div><h3 className="text-sm font-semibold text-[var(--text-primary)]">{topic.name}</h3>{topic.enName && <p className="mt-0.5 font-mono text-[9px] text-[var(--text-muted)]">{topic.enName}</p>}</div><span className="ml-auto font-mono text-[9px] tabular-nums text-[var(--text-muted)]">{topicNodes.length} 个知识点</span></div>
            {topic.description && <p className="mb-3 max-w-4xl text-[11px] leading-relaxed text-[var(--text-secondary)]">{topic.description}</p>}
            <div className="grid gap-2.5 xl:grid-cols-2">
              {topicNodes.map((node) => <Link key={node.slug} href={`/knowledge/${node.slug}`} className="group grid min-w-0 grid-cols-[92px_minmax(0,1fr)] gap-3 overflow-hidden rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] sm:grid-cols-[112px_minmax(0,1fr)] sm:gap-4 sm:p-3.5">
                <div className="flex flex-col justify-between rounded-sm border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1 py-2"><KnowledgeMicroDiagram type={node.visualizationType} /><span className="mt-1 text-center text-[8px] text-[var(--text-muted)]">{node.visualizationType || "pipeline_steps"} · 原理示意</span></div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{node.title}</span>{node.isCore && <span className="rounded border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-1.5 py-0.5 text-[8px] text-[var(--accent-text)]">核心</span>}{node.hasLab && <span className="rounded border border-[var(--border-strong)] px-1.5 py-0.5 text-[8px] text-[var(--text-muted)]">含实验</span>}</div>
                  {node.enTitle && <div className="mt-0.5 truncate font-mono text-[9px] text-[var(--text-muted)]">{node.enTitle}</div>}
                  <p className="mt-1.5 line-clamp-2 text-[10px] leading-relaxed text-[var(--text-secondary)]">{node.coreDefinition || node.summary}</p>
                  {node.formulaPreview && <div className="mt-2 overflow-x-auto rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[10px] text-[var(--text-primary)]"><MathBlock latex={node.formulaPreview} display={false} /></div>}
                  {!node.formulaPreview && node.architecturePreview && <p className="mt-2 line-clamp-2 text-[9px] leading-relaxed text-[var(--text-muted)]">结构：{node.architecturePreview}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[9px] text-[var(--text-muted)]"><span>{node.estimatedMinutes} 分钟</span><span>·</span><span>{node.difficulty}</span><span className="ml-auto inline-flex items-center gap-1 text-[var(--accent-text)]">阅读原理 <ArrowRight className="h-3 w-3" /></span></div>
                </div>
              </Link>)}
            </div>
          </section>)}
          {grouped.length === 0 && <div className="rounded border border-dashed border-[var(--border-strong)] p-12 text-center text-xs text-[var(--text-muted)]">当前领域没有匹配「{search}」的知识点。</div>}
        </div>

        <section className="mt-10 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3"><div><div className="text-[10px] font-semibold tracking-[0.15em] text-[var(--text-muted)]">LAB ROUTES · DATABASE CONFIG</div><h2 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">领域关联的完整实验入口</h2><p className="mt-1 text-[10px] leading-relaxed text-[var(--text-secondary)]">只展示知识点数据中已配置的实验路由；无配置时不会伪造实验。</p></div><FlaskConical className="h-4 w-4 shrink-0 text-[var(--accent-text)]" /></div>
            {labs.length > 0 ? <div className="mt-4 grid gap-2 sm:grid-cols-2">{labs.map(({ route, nodes: routeNodes }) => <Link key={route} href={route} className="group flex items-start gap-2.5 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 hover:border-[var(--accent)]"><span className="rounded border border-[var(--border-default)] p-1.5 text-[var(--accent-text)]"><FlaskConical className="h-3.5 w-3.5" /></span><span className="min-w-0 flex-1"><span className="block text-[11px] font-semibold text-[var(--text-primary)]">{route.replace("/labs/", "").replace("/", " · ")}</span><span className="mt-1 block line-clamp-2 text-[9px] leading-relaxed text-[var(--text-muted)]">关联知识：{routeNodes.slice(0, 2).map((node) => node.title).join("、")}{routeNodes.length > 2 ? ` 等 ${routeNodes.length} 个节点` : ""}</span></span><ArrowRight className="mt-1 h-3 w-3 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent)]" /></Link>)}</div> : <div className="mt-4 rounded border border-dashed border-[var(--border-strong)] p-4 text-[10px] leading-relaxed text-[var(--text-muted)]">当前领域还没有配置专属实验路由。可先从完整目录阅读内容，或通过关系图谱沿真实关联扩展。</div>}
          </div>
          <div className="flex flex-col justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5"><div className="text-[10px] font-semibold tracking-[0.15em] text-[var(--text-muted)]">LEARNING LINKS</div><h2 className="mt-1 text-sm font-semibold text-[var(--text-primary)]">沿关联继续深入</h2><p className="mt-1 text-[10px] leading-relaxed text-[var(--text-secondary)]">查看当前领域节点在数据库中连接的先修知识、技术组成、演进关系与工程依赖。</p><Link href={nodes[0] ? `/graph?focus=${encodeURIComponent(nodes[0].slug)}` : "/graph"} className="mt-4 inline-flex w-fit items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-2 text-[10px] font-semibold text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]"><Network className="h-3 w-3" />进入真实知识图谱<ArrowRight className="h-3 w-3" /></Link></div>
        </section>

        {previewKind && <section className="mt-10"><div className="mb-3"><div className="text-[10px] font-semibold tracking-[0.15em] text-[var(--text-muted)]">INTERACTIVE PRINCIPLE PREVIEW</div><h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">本领域核心计算</h2></div><KnowledgeQuickLab initialKind={previewKind} /></section>}

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4 text-[10px] text-[var(--text-muted)]"><span>领域分类、专题名称与节点数据取自现有知识库，不创建替代分类。</span><Link href="/knowledge" className="inline-flex items-center gap-1 hover:text-[var(--accent-text)]"><ArrowLeft className="h-3 w-3" />返回 13 领域门户</Link></footer>
      </div>
    </main>
  );
}
