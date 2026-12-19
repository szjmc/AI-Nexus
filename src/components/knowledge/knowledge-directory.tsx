"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ChevronDown, ChevronRight, Search } from "lucide-react";
import { DIFFICULTY_META, MASTERY_META } from "@/lib/utils";
import { MathBlock } from "@/components/math-text";
import type { KnowledgeDomain, KnowledgeNodeSummary } from "@/components/knowledge/knowledge-types";

export function KnowledgeDirectory({
  domains,
  nodes,
  keyword,
  initialDomain = "",
}: {
  domains: KnowledgeDomain[];
  nodes: KnowledgeNodeSummary[];
  keyword: string;
  initialDomain?: string;
}) {
  const [selectedDomain, setSelectedDomain] = useState(initialDomain);
  const [difficulty, setDifficulty] = useState("");
  const [onlyLab, setOnlyLab] = useState(false);
  const [onlyCore, setOnlyCore] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  const filtered = useMemo(() => {
    const query = keyword.trim().toLocaleLowerCase();
    return nodes.filter((node) => {
      if (selectedDomain && node.domainSlug !== selectedDomain) return false;
      if (difficulty && node.difficulty !== difficulty) return false;
      if (onlyLab && !node.hasLab) return false;
      if (onlyCore && !node.isCore) return false;
      if (!query) return true;
      const searchable = [
        node.title, node.enTitle, node.summary, node.topicName, node.domainName,
        node.visualizationType, node.coreDefinition, node.architecturePreview, node.formulaPreview,
        ...node.aliases, ...node.tags,
      ].filter(Boolean).join(" ").toLocaleLowerCase();
      return searchable.includes(query);
    });
  }, [nodes, selectedDomain, difficulty, onlyLab, onlyCore, keyword]);

  const grouped = useMemo(() => {
    const result = new Map<string, { domain: KnowledgeDomain; topics: Map<string, KnowledgeNodeSummary[]> }>();
    for (const domain of domains) result.set(domain.slug, { domain, topics: new Map() });
    for (const node of filtered) {
      const bucket = result.get(node.domainSlug);
      if (!bucket) continue;
      if (!bucket.topics.has(node.topicName)) bucket.topics.set(node.topicName, []);
      bucket.topics.get(node.topicName)!.push(node);
    }
    return Array.from(result.values()).filter((bucket) => bucket.topics.size > 0);
  }, [domains, filtered]);

  const flipExpanded = (slug: string) => setExpanded((previous) => {
    const next = new Set(previous);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    return next;
  });

  return (
    <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-20 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5">
          <div className="mb-2 flex items-center gap-2 px-2 py-1 text-[10px] font-semibold tracking-wide text-[var(--text-muted)]"><Search className="h-3 w-3" /> BROWSE BY DOMAIN</div>
          <button type="button" onClick={() => setSelectedDomain("")} className={`mb-1 flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs ${!selectedDomain ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}><span>全部领域</span><span className="font-mono text-[10px]">{nodes.length}</span></button>
          <div className="space-y-0.5">
            {domains.map((domain) => {
              const domainNodes = nodes.filter((node) => node.domainSlug === domain.slug);
              const learned = domainNodes.filter((node) => node.masteryLevel !== "unlearned").length;
              const open = expanded.has(domain.slug);
              const active = selectedDomain === domain.slug;
              return <div key={domain.slug}>
                <div className="flex items-center rounded hover:bg-[var(--bg-subtle)]">
                  <button type="button" aria-label={`${open ? "收起" : "展开"}${domain.name}`} onClick={() => flipExpanded(domain.slug)} className="p-1.5 text-[var(--text-muted)]">{open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}</button>
                  <button type="button" onClick={() => setSelectedDomain(active ? "" : domain.slug)} className={`min-w-0 flex-1 truncate py-1.5 text-left text-[11px] ${active ? "font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)]"}`}>{domain.code} · {domain.name}</button>
                  <span className="px-1.5 font-mono text-[9px] text-[var(--text-muted)]">{learned}/{domainNodes.length}</span>
                </div>
                {open && <div className="mb-1 ml-5 border-l border-[var(--border-default)] pl-2">
                  {domainNodes.slice(0, 4).map((node) => <Link key={node.slug} href={`/knowledge/${node.slug}`} className="block truncate rounded px-2 py-1 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">{node.title}</Link>)}
                  {domainNodes.length > 4 && <span className="block px-2 py-1 text-[9px] text-[var(--text-muted)]">其余 {domainNodes.length - 4} 篇见右侧目录</span>}
                </div>}
              </div>;
            })}
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
          <label className="flex items-center gap-2 text-[10px] text-[var(--text-muted)] lg:hidden">领域
            <select value={selectedDomain} onChange={(event) => setSelectedDomain(event.target.value)} className="max-w-[210px] rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[11px] text-[var(--text-primary)]"><option value="">全部领域</option>{domains.map((domain) => <option key={domain.slug} value={domain.slug}>{domain.name}</option>)}</select>
          </label>
          <div className="inline-flex flex-wrap items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
            {[{ id: "", label: "全部难度" }, { id: "beginner", label: "入门" }, { id: "intermediate", label: "进阶" }, { id: "advanced", label: "高级" }, { id: "expert", label: "专家" }].map((item) => <button key={item.id} type="button" onClick={() => setDifficulty(item.id)} className={`rounded px-2 py-1 text-[10px] ${difficulty === item.id ? "bg-[var(--bg-subtle)] font-semibold text-[var(--text-primary)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"}`}>{item.label}</button>)}
          </div>
          <button type="button" aria-pressed={onlyCore} onClick={() => setOnlyCore((value) => !value)} className={`rounded border px-2 py-1.5 text-[10px] ${onlyCore ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-secondary)]"}`}>核心节点</button>
          <button type="button" aria-pressed={onlyLab} onClick={() => setOnlyLab((value) => !value)} className={`rounded border px-2 py-1.5 text-[10px] ${onlyLab ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-secondary)]"}`}>含实验</button>
          <span className="ml-auto font-mono text-[10px] tabular-nums text-[var(--text-muted)]">{filtered.length} / {nodes.length} 篇</span>
        </div>

        {keyword.trim() && <div className="mb-3 rounded border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3 py-2 text-[11px] text-[var(--accent-text)]">搜索「{keyword.trim()}」 · 覆盖中英文标题、别名、标签、原理摘要与公式</div>}
        <div className="space-y-8">
          {grouped.map(({ domain, topics }) => {
            const count = Array.from(topics.values()).reduce((sum, list) => sum + list.length, 0);
            return <section key={domain.slug}>
              <div className="flex flex-wrap items-baseline gap-2 border-b border-[var(--border-strong)] pb-2.5">
                <span className="font-mono text-[10px] text-[var(--accent-text)]">{domain.code}</span>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">{domain.name}</h2>
                <span className="text-[10px] text-[var(--text-muted)]">{domain.enName}</span>
                <Link href={`/knowledge/domain/${domain.slug}`} className="ml-auto text-[10px] text-[var(--accent-text)] hover:underline">专题首页 <ArrowRight className="ml-0.5 inline h-3 w-3" /></Link>
                <span className="font-mono text-[10px] text-[var(--text-muted)]">{count} 篇</span>
              </div>
              <div className="space-y-5 pt-4">
                {Array.from(topics.entries()).map(([topicName, list]) => <div key={topicName}>
                  <h3 className="mb-2 text-[10px] font-semibold tracking-[0.12em] text-[var(--text-muted)]">{topicName}</h3>
                  <ul className="divide-y divide-[var(--border-default)] overflow-hidden rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)]">
                    {list.map((node) => {
                      const difficultyLabel = DIFFICULTY_META[node.difficulty]?.label ?? DIFFICULTY_META.intermediate.label;
                      const mastery = MASTERY_META[node.masteryLevel] ?? MASTERY_META.unlearned;
                      const learned = mastery.rank >= 2;
                      return <li key={node.slug}>
                        <Link href={`/knowledge/${node.slug}`} className="group flex items-start gap-3 px-3.5 py-3 transition-colors hover:bg-[var(--bg-subtle)] sm:px-4">
                          <span className="mt-1 h-5 w-1 shrink-0 rounded-full" style={{ backgroundColor: learned ? "var(--success)" : node.isCore ? "var(--accent)" : "var(--border-strong)" }} title={learned ? `已掌握：${mastery.label}` : node.isCore ? "核心节点" : "待学习"} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <span className="text-[13px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{node.title}</span>
                              {node.enTitle && <span className="font-mono text-[9px] text-[var(--text-muted)]">{node.enTitle}</span>}
                              {node.isCore && <span className="rounded border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] text-[var(--accent-text)]">核心</span>}
                              {node.hasLab && <span className="rounded border border-[var(--border-strong)] px-1.5 py-0.5 text-[9px] text-[var(--text-muted)]">实验</span>}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">{node.summary}</p>
                            {node.formulaPreview ? <div className="mt-1 overflow-x-auto text-[10px] text-[var(--text-muted)]"><MathBlock latex={node.formulaPreview} display={false} /></div> : node.architecturePreview && <p className="mt-1 line-clamp-1 text-[9px] text-[var(--text-muted)]">结构：{node.architecturePreview}</p>}
                            {node.tags.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{node.tags.slice(0, 3).map((tag) => <span key={tag} className="rounded-sm bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[9px] text-[var(--text-muted)]">{tag}</span>)}</div>}
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1 self-center">
                            <span className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[9px] text-[var(--text-secondary)]">{difficultyLabel}</span>
                            <span className={`inline-flex items-center gap-1 text-[9px] ${learned ? "text-[var(--accent-text)]" : "text-[var(--text-muted)]"}`}>{learned ? <CheckCircle2 className="h-2.5 w-2.5" /> : null}{mastery.label}</span>
                            <span className="font-mono text-[9px] text-[var(--text-muted)]">{node.estimatedMinutes}m</span>
                          </div>
                        </Link>
                      </li>;
                    })}
                  </ul>
                </div>)}
              </div>
            </section>;
          })}
          {grouped.length === 0 && <div className="rounded-md border border-dashed border-[var(--border-strong)] py-16 text-center text-xs text-[var(--text-muted)]">当前筛选条件下没有匹配的知识点，请调整关键词或筛选器。</div>}
        </div>
      </div>
    </div>
  );
}
