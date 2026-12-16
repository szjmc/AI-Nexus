"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Search, ChevronDown, ChevronRight, CheckCircle2, ArrowRight, BookOpen } from "lucide-react";
import { DIFFICULTY_META, MASTERY_META, safeUrl } from "@/lib/utils";
import { useApp } from "@/components/providers";

interface Domain { id: number; slug: string; code: string; name: string; enName: string; description: string; color: string; }
interface Topic { id: number; domainId: number; slug: string; name: string; }
interface NodeRow {
  id: number; domainId: number; topicId: number; slug: string; title: string; enTitle: string;
  aliases: string[]; summary: string; difficulty: string; estimatedMinutes: number;
  techVersion: string; isCore: boolean; hasLab: boolean; tags: string[];
  domainSlug: string; domainName: string; domainColor: string; topicName: string;
  masteryLevel: string; masteryScore: number;
}

function KnowledgeBrowserInner() {
  const [initialDomain, setInitialDomain] = useState("");
  const { setAssistantContext } = useApp();

  const [domains, setDomains] = useState<Domain[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [nodes, setNodes] = useState<NodeRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedDomain, setSelectedDomain] = useState(initialDomain);
  const [difficulty, setDifficulty] = useState("");
  const [keyword, setKeyword] = useState("");
  const [onlyLab, setOnlyLab] = useState(false);
  const [onlyCore, setOnlyCore] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(initialDomain ? [initialDomain] : domains.map((d) => d.slug)));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    setInitialDomain(params.get("domain") || "");
    setSelectedDomain(params.get("domain") || "");
  }, []);

  useEffect(() => {
    fetch("/api/knowledge", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const loaded: Domain[] = d.domains || [];
        setDomains(loaded);
        setTopics(d.topics || []);
        setNodes(d.nodes || []);
        setExpanded((prev) => {
          if (prev.size > 0) return prev;
          return new Set(loaded.map((dd) => dd.slug));
        });
      })
      .finally(() => setLoading(false));
    setAssistantContext({ type: "knowledge", title: "AI 体系化知识库" });
  }, [initialDomain, setAssistantContext]);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return nodes.filter((n) => {
      if (selectedDomain && n.domainSlug !== selectedDomain) return false;
      if (difficulty && n.difficulty !== difficulty) return false;
      if (onlyLab && !n.hasLab) return false;
      if (onlyCore && !n.isCore) return false;
      if (q) {
        const hay = `${n.title} ${n.enTitle} ${n.summary} ${n.aliases.join(" ")} ${n.tags.join(" ")} ${n.topicName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [nodes, selectedDomain, difficulty, onlyLab, onlyCore, keyword]);

  const grouped = useMemo(() => {
    const map = new Map<string, { domain: Domain; topics: Map<string, NodeRow[]> }>();
    for (const d of domains) map.set(d.slug, { domain: d, topics: new Map() });
    for (const n of filtered) {
      const entry = map.get(n.domainSlug);
      if (!entry) continue;
      if (!entry.topics.has(n.topicName)) entry.topics.set(n.topicName, []);
      entry.topics.get(n.topicName)!.push(n);
    }
    return Array.from(map.values()).filter((g) => g.topics.size > 0);
  }, [domains, filtered]);

  const toggleExpand = (slug: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  };

  const activeDomain = domains.find((d) => d.slug === selectedDomain);

  return (
    <div className="mx-auto flex max-w-[1560px] min-h-[calc(100vh-4rem)]">
      {/* Left: docs tree sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[272px] shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)] sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
        <div className="border-b border-[var(--border-default)] p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="筛选目录（GQA / 检索 / LoRA）…"
              className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          <button
            type="button"
            onClick={() => setSelectedDomain("")}
            className={`w-full flex items-center justify-between rounded-md px-2.5 py-2 text-xs font-semibold transition-colors ${
              !selectedDomain ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            }`}
          >
            <span className="flex items-center gap-2"><BookOpen className="h-3.5 w-3.5" /> 全部领域</span>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">{nodes.length}</span>
          </button>
          <div className="mt-1 space-y-0.5">
            {domains.map((d) => {
              const list = nodes.filter((n) => n.domainSlug === d.slug);
              const learned = list.filter((n) => (MASTERY_META[n.masteryLevel]?.rank ?? 0) >= 2).length;
              const isOpen = expanded.has(d.slug);
              const active = selectedDomain === d.slug;
              return (
                <div key={d.slug}>
                  <div className="flex items-center rounded-md hover:bg-[var(--bg-subtle)]">
                    <button
                      type="button"
                      onClick={() => toggleExpand(d.slug)}
                      className="px-1.5 py-1 text-[var(--text-muted)]"
                      aria-label={isOpen ? "收起" : "展开"}
                    >
                      {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedDomain(active ? "" : d.slug)}
                      className={`flex-1 text-left px-1.5 py-1.5 rounded-md text-xs ${
                        active ? "text-[var(--accent-text)] font-semibold" : "text-[var(--text-secondary)]"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                        <span className="truncate">{d.name}</span>
                      </span>
                    </button>
                    <span className="pr-1.5 font-mono text-[10.5px] text-[var(--text-muted)]">{learned}/{list.length}</span>
                  </div>
                  {isOpen && list.length > 0 && (
                    <div className="ml-5 mt-0.5 mb-1 border-l border-[var(--border-default)] pl-2 space-y-0.5">
                      {list.slice(0, 5).map((n) => {
                        const mm = MASTERY_META[n.masteryLevel] ?? MASTERY_META.unlearned;
                        const learnedNode = mm.rank >= 2;
                        return (
                          <Link
                            key={n.slug}
                            href={`/knowledge/${n.slug}`}
                            className="flex items-center gap-1.5 rounded px-2 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                          >
                            {learnedNode ? <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" /> : <span className="h-3 w-3 shrink-0" />}
                            <span className="truncate">{n.title}</span>
                          </Link>
                        );
                      })}
                      {list.length > 5 && <div className="px-2 py-1 text-[10.5px] text-[var(--text-muted)]">+ {list.length - 5} 篇…</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 min-w-0">
        <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
          <div className="mb-6 border-b border-[var(--border-default)] pb-5">
            <div className="text-[11px] font-medium text-[var(--text-muted)]">AI KNOWLEDGE BASE</div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              {activeDomain ? `${activeDomain.code} · ${activeDomain.name}` : "AI 技术知识库"}
            </h1>
            <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)] max-w-3xl">
              {activeDomain
                ? activeDomain.description
                : "覆盖数学与算法基础、机器学习、深度学习、大语言模型、模型微调与压缩、提示工程、RAG、Agent、MCP 与 Skills、NL2SQL、多模态、推理部署与工程治理。每个核心知识点均按统一规范编写。"}
            </p>

            {/* Filter toolbar */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
                {[
                  { id: "", label: "全部难度" },
                  { id: "beginner", label: "入门" },
                  { id: "intermediate", label: "进阶" },
                  { id: "advanced", label: "高级" },
                ].map((df) => (
                  <button
                    key={df.id}
                    type="button"
                    onClick={() => setDifficulty(df.id)}
                    className={`rounded px-2.5 py-1 transition-colors ${difficulty === df.id ? "bg-[var(--bg-canvas)] font-semibold text-[var(--text-primary)] shadow-card" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"}`}
                  >
                    {df.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOnlyCore((v) => !v)}
                className={`rounded border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${onlyCore ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-secondary)]"}`}
              >
                仅核心节点
              </button>
              <button
                type="button"
                onClick={() => setOnlyLab((v) => !v)}
                className={`rounded border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${onlyLab ? "border-[var(--success)] bg-[var(--success-soft)] text-[var(--success)]" : "border-[var(--border-default)] text-[var(--text-secondary)]"}`}
              >
                仅含交互实验
              </button>
              <span className="ml-auto font-mono text-xs text-[var(--text-muted)] tabular-nums">{filtered.length} 篇</span>
            </div>
          </div>

          {loading ? (
            <div className="space-y-4 animate-pulse">
              {[1, 2, 3].map((i) => <div key={i} className="h-28 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)]" />)}
            </div>
          ) : (
            <div className="space-y-8">
              {grouped.map(({ domain, topics: topicGroups }) => (
                <section key={domain.slug}>
                  <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--border-strong)]">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: domain.color }} />
                    <h2 className="text-[15px] font-bold text-[var(--text-primary)]">{domain.code} {domain.name}</h2>
                    <span className="text-xs text-[var(--text-muted)]">{domain.enName}</span>
                    <span className="ml-auto font-mono text-xs text-[var(--text-muted)] tabular-nums">{Array.from(topicGroups.values()).flat().length} 篇</span>
                  </div>
                  <div className="space-y-5 pt-4">
                    {Array.from(topicGroups.entries()).map(([topicName, list]) => (
                      <div key={topicName}>
                        <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">{topicName}</h3>
                        <div className="overflow-hidden rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)]">
                          <ul className="divide-y divide-[var(--border-default)]">
                            {list.map((n) => {
                              const dm = DIFFICULTY_META[n.difficulty] ?? DIFFICULTY_META.intermediate;
                              const mm = MASTERY_META[n.masteryLevel] ?? MASTERY_META.unlearned;
                              const learned = mm.rank >= 2;
                              return (
                                <li key={n.slug}>
                                  <Link
                                    href={`/knowledge/${n.slug}`}
                                    className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[var(--accent-soft)]"
                                  >
                                    <span
                                      className="mt-1 h-5 w-1 shrink-0 rounded-full"
                                      style={{ backgroundColor: learned ? "var(--success)" : n.isCore ? "var(--accent)" : "var(--border-strong)" }}
                                      title={learned ? `已掌握 (${mm.label})` : n.isCore ? "核心节点" : "待学习"}
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-baseline gap-2">
                                        <span className="text-[14px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{n.title}</span>
                                        {n.enTitle && <span className="font-mono text-[11px] text-[var(--text-muted)]">{n.enTitle}</span>}
                                        {n.isCore && <span className="rounded border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-1.5 py-0 text-[10px] font-medium text-[var(--accent-text)]">核心</span>}
                                        {n.hasLab && <span className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0 text-[10px] font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">实验</span>}
                                      </div>
                                      <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-2">{n.summary}</p>
                                    </div>
                                    <div className="flex flex-col items-end gap-1 shrink-0 self-center">
                                      <span className={`inline-flex rounded border px-1.5 py-0 text-[10.5px] ${dm.bg} ${dm.color}`}>{dm.label}</span>
                                      <span className={`text-[10.5px] inline-flex items-center gap-1 ${mm.color}`}>
                                        {learned ? <CheckCircle2 className="h-3 w-3" /> : <span className="h-3 w-3" />}
                                        {mm.label}
                                      </span>
                                      <span className="font-mono text-[10.5px] text-[var(--text-muted)]">{n.estimatedMinutes}m</span>
                                    </div>
                                    <ArrowRight className="mt-1 h-3.5 w-3.5 shrink-0 text-transparent group-hover:text-[var(--accent)]" />
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              {grouped.length === 0 && (
                <div className="rounded-md border border-dashed border-[var(--border-strong)] py-20 text-center text-xs text-[var(--text-muted)]">
                  当前筛选条件下暂无知识点，请更换领域或清除关键词。
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function KnowledgePage() {
  return <KnowledgeBrowserInner />;
}
