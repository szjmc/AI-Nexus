"use client";

import React, { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Search, X, BookOpen, FolderKanban, Scale, Code2, Compass, ArrowRight, Loader2 } from "lucide-react";
import { useApp } from "./providers";

interface SearchHit {
  type: string;
  title: string;
  subtitle: string;
  summary: string;
  route: string;
  badge: string;
  score: number;
}

const HOT_QUERIES = ["GQA", "RoPE", "RRF", "MCP", "LoRA", "KV Cache", "PagedAttention", "GRPO", "LangGraph", "Skills"];

export function GlobalSearchModal() {
  const { searchOpen, setSearchOpen } = useApp();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchHit[]>([]);
  const [expandedTerms, setExpandedTerms] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (searchOpen) {
      const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 30);
      return () => window.clearTimeout(focusTimer);
    }
    const resetTimer = window.setTimeout(() => {
      setQuery("");
      setActiveIdx(0);
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}&limit=14`, { signal: controller.signal });
        if (!res.ok) {
          setResults([]);
          setExpandedTerms([]);
          setActiveIdx(0);
          return;
        }
        const data = await res.json();
        if (controller.signal.aborted) return;
        setResults(data.results || []);
        setExpandedTerms(data.expandedTerms || []);
        setActiveIdx(0);
      } catch {
        if (!controller.signal.aborted) {
          setResults([]);
          setExpandedTerms([]);
          setActiveIdx(0);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, query ? 160 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchOpen]);

  if (!searchOpen) return null;

  const go = (route: string) => {
    setSearchOpen(false);
    router.push(route);
  };

  const updateQuery = (nextQuery: string) => {
    setQuery(nextQuery);
    setResults([]);
    setExpandedTerms([]);
    setActiveIdx(0);
    setLoading(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setSearchOpen(false);
    else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(results.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && results[activeIdx]) {
      e.preventDefault();
      go(results[activeIdx].route);
    }
  };

  const typeIcon = (t: string) => {
    if (t === "project") return <FolderKanban className="h-4 w-4 text-[var(--status-advanced)]" />;
    if (t === "compare") return <Scale className="h-4 w-4 text-[var(--mastery-teachable)]" />;
    if (t === "code") return <Code2 className="h-4 w-4 text-[var(--success)]" />;
    if (t === "path") return <Compass className="h-4 w-4 text-[var(--chart-4)]" />;
    return <BookOpen className="h-4 w-4 text-[var(--accent)]" />;
  };

  return (
    <div className="nx-backdrop fixed inset-0 z-[80] flex items-start justify-center px-4 pt-[9vh]" onClick={() => setSearchOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="全局知识搜索"
        className="nx-overlay w-full max-w-2xl overflow-hidden shadow-md"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-default)] px-4 py-3">
          {loading ? <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" /> : <Search className="h-4 w-4 text-[var(--text-muted)]" />}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => updateQuery(e.target.value)}
            placeholder="搜索知识点、英文缩写（GQA / RRF / MCP）、项目实战、选型对比..."
            aria-label="搜索 AI Nexus 知识库"
            aria-controls="global-search-results"
            aria-activedescendant={results[activeIdx] ? `search-option-${activeIdx}` : undefined}
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button type="button" onClick={() => updateQuery("")} className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]">
              清空
            </button>
          )}
          <button type="button" onClick={() => setSearchOpen(false)} aria-label="关闭搜索" className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        {!query && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2">
            <span className="text-[11px] text-[var(--text-muted)] mr-1">高频检索：</span>
            {HOT_QUERIES.map((hq) => (
              <button
                key={hq}
                type="button"
                onClick={() => updateQuery(hq)}
                className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
              >
                {hq}
              </button>
            ))}
          </div>
        )}

        {query && expandedTerms.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-1.5 text-[11px] text-[var(--text-muted)]">
            <span>语义/缩写扩展：</span>
            {expandedTerms.slice(0, 6).map((t) => (
              <span key={t} className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[var(--accent-text)]">{t}</span>
            ))}
          </div>
        )}

        <div id="global-search-results" role="listbox" aria-label="搜索结果" className="max-h-[56vh] overflow-y-auto p-2">
          {results.length === 0 && !loading ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              未找到匹配「{query}」的内容，试试输入核心英文术语或中文关键词。
            </div>
          ) : (
            results.map((hit, idx) => (
              <button
                key={`${hit.type}-${hit.route}-${idx}`}
                id={`search-option-${idx}`}
                role="option"
                aria-selected={idx === activeIdx}
                type="button"
                onClick={() => go(hit.route)}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  idx === activeIdx ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--bg-surface)]"
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="mt-0.5 shrink-0">{typeIcon(hit.type)}</span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-[var(--text-primary)]">{hit.title}</span>
                      <span className="shrink-0 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0 text-[10px] text-[var(--text-muted)]">
                        {hit.badge}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[var(--text-muted)]">{hit.subtitle}</p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">{hit.summary}</p>
                  </div>
                </div>
                <ArrowRight className={`mt-1 h-3.5 w-3.5 shrink-0 ${idx === activeIdx ? "text-[var(--accent)]" : "text-transparent"}`} />
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span>↑↓ 切换 · Enter 跳转 · Esc 关闭</span>
          <span>支持中英文、技术缩写与语义匹配</span>
        </div>
      </div>
    </div>
  );
}
