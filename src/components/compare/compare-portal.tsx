"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Layers3,
  Search,
  Scale,
  X,
} from "lucide-react";
import {
  getComparisonItemLabel,
  getComparisonSearchText,
  type ComparisonRecord,
} from "@/lib/compare-data";

export function ComparePortal({ comparisons, initialQuery = "" }: { comparisons: ComparisonRecord[]; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery);
  const [activeCategory, setActiveCategory] = useState("");

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const comparison of comparisons) {
      counts.set(comparison.category, (counts.get(comparison.category) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [comparisons]);

  const visible = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return comparisons.filter((comparison) => {
      if (activeCategory && comparison.category !== activeCategory) return false;
      return !normalizedQuery || getComparisonSearchText(comparison).includes(normalizedQuery);
    });
  }, [activeCategory, comparisons, query]);

  const optionCount = comparisons.reduce((total, comparison) => total + comparison.itemsJson.length, 0);

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-12 pt-6 sm:px-6 lg:px-8">
      <header className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="h-1 bg-[var(--accent)]" />
        <div className="grid gap-8 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(270px,0.6fr)] lg:items-end lg:p-9">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-muted)]">
              <span className="font-mono text-[var(--accent-text)]">TECHNOLOGY DECISION STUDIO</span>
              <span aria-hidden="true">/</span>
              <span>技术选型与架构决策工作台</span>
            </div>
            <h1 className="max-w-4xl text-2xl font-bold leading-tight text-[var(--text-primary)] sm:text-3xl lg:text-[2.5rem]">
              先看技术边界，<span className="text-[var(--accent-text)]">再做架构选择。</span>
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-[var(--text-secondary)]">
              从专题定位、原理与完整能力矩阵开始；把方案放回它的业务上下文，而不是按热度或单一性能数字下结论。专题目录、分类和矩阵均来自现有共享数据。
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link href="#comparison-catalog" className="inline-flex min-h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-foreground)] transition-colors hover:opacity-90">
                浏览选型专题 <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/graph" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                打开知识图谱 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/projects" className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                项目实战 <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-3 divide-x divide-[var(--border-default)] border-t border-[var(--border-default)] pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <Stat value={comparisons.length} label="现有专题" />
            <Stat value={categories.length} label="数据分类" />
            <Stat value={optionCount} label="候选技术项" />
          </div>
        </div>
      </header>

      <section aria-labelledby="studio-scope-title" className="mt-4 flex flex-col gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-4 py-3 sm:flex-row sm:items-start">
        <div className="flex shrink-0 items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <Layers3 className="h-4 w-4 text-[var(--accent-text)]" />
          <h2 id="studio-scope-title">当前开放范围</h2>
        </div>
        <p className="text-xs leading-6 text-[var(--text-secondary)]">
          本阶段提供专题发现、数据驱动的原理与能力对照，以及已有知识和项目入口。按业务硬约束求解、专题化 A/B 计算实验、可诊断架构画布与版本化 ADR 尚未实现；这里不将其标记为可用能力。
        </p>
      </section>

      <section id="comparison-catalog" className="mt-8 scroll-mt-20" aria-labelledby="catalog-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-strong)] pb-4">
          <div>
            <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
              <Scale className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              DATA-DRIVEN CATALOG
            </div>
            <h2 id="catalog-heading" className="text-lg font-bold text-[var(--text-primary)]">技术选型专题</h2>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">专题数量与类别由当前数据集自动计算；新增记录会直接进入目录。</p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <label htmlFor="comparison-search" className="sr-only">搜索专题、技术名称或矩阵内容</label>
            <div className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 sm:w-[340px] sm:flex-none">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
              <input
                id="comparison-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜技术、专题或能力维度…"
                className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
              />
              {query && <button type="button" onClick={() => setQuery("")} aria-label="清空搜索" className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"><X className="h-3.5 w-3.5" /></button>}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" aria-label="按专题分类筛选">
          <CategoryButton active={!activeCategory} onClick={() => setActiveCategory("")} label="全部专题" count={comparisons.length} />
          {categories.map(([category, count]) => (
            <CategoryButton key={category} active={activeCategory === category} onClick={() => setActiveCategory(activeCategory === category ? "" : category)} label={category} count={count} />
          ))}
        </div>

        <div className="mb-3 mt-5 flex items-center justify-between gap-3 text-[11px] text-[var(--text-muted)]">
          <span>{visible.length} / {comparisons.length} 个专题</span>
          {(activeCategory || query) && <button type="button" onClick={() => { setActiveCategory(""); setQuery(""); }} className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline">清除筛选 <X className="h-3 w-3" /></button>}
        </div>

        {visible.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visible.map((comparison, index) => (
              <ComparisonCard key={comparison.slug} comparison={comparison} index={index} />
            ))}
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-5 py-14 text-center">
            <Search className="mx-auto h-5 w-5 text-[var(--text-muted)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">没有找到匹配专题</p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">试试其他技术名称或清除当前筛选条件。</p>
          </div>
        )}
      </section>

      <footer className="mt-8 flex flex-col gap-3 border-t border-[var(--border-default)] pt-4 text-[11px] leading-6 text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between">
        <p className="max-w-4xl">专题中的版本备注和能力描述沿用现有知识数据；遇到版本敏感结论，请打开对应知识条目核对其版本与来源。</p>
        <Link href="/knowledge" className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent-text)] hover:underline"><BookOpen className="h-3.5 w-3.5" />浏览知识库</Link>
      </footer>
    </div>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="px-3 first:pl-0 last:pr-0 sm:px-4">
      <div className="font-mono text-2xl font-semibold tabular-nums text-[var(--text-primary)] sm:text-3xl">{value}</div>
      <div className="mt-1 text-[10px] leading-4 text-[var(--text-muted)] sm:text-[11px]">{label}</div>
    </div>
  );
}

function CategoryButton({ active, onClick, label, count }: { active: boolean; onClick: () => void; label: string; count: number }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex min-h-8 items-center gap-2 rounded-md border px-2.5 text-[11px] transition-colors ${active ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"}`}
    >
      <span>{label}</span>
      <span className={`font-mono text-[10px] tabular-nums ${active ? "text-[var(--accent-text)]" : "text-[var(--text-muted)]"}`}>{count}</span>
    </button>
  );
}

function ComparisonCard({ comparison, index }: { comparison: ComparisonRecord; index: number }) {
  const detailHref = `/compare/${encodeURIComponent(comparison.slug)}`;
  return (
    <article className="group flex h-full min-w-0 flex-col rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-[border-color,transform,box-shadow] hover:-translate-y-0.5 hover:border-[var(--accent)] hover:shadow-[var(--shadow-float-value)]">
      <div className="flex items-start justify-between gap-3">
        <span className="font-mono text-[10px] tabular-nums text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span>
        <span className="max-w-[75%] truncate rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 text-[10px] text-[var(--text-secondary)]" title={comparison.category}>{comparison.category}</span>
      </div>
      <h3 className="mt-3 text-[15px] font-semibold leading-snug text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">
        <Link href={detailHref} className="rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">{comparison.title}</Link>
      </h3>
      <p className="mt-2 line-clamp-3 min-h-[4.5rem] text-xs leading-6 text-[var(--text-secondary)]">{comparison.summary}</p>

      <div className="mt-4 flex flex-wrap gap-1.5" aria-label={`${comparison.title} 专题中的全部候选技术`}>
        {comparison.itemsJson.map((item, itemIndex) => (
          <span key={`${comparison.slug}-${getComparisonItemLabel(item, itemIndex)}`} className="max-w-full break-words rounded-sm bg-[var(--bg-subtle)] px-2 py-1 text-[10px] leading-4 text-[var(--text-secondary)]" title={getComparisonItemLabel(item, itemIndex)}>
            {getComparisonItemLabel(item, itemIndex)}
          </span>
        ))}
      </div>

      <div className="mt-auto border-t border-[var(--border-default)] pt-3">
        <div className="mb-2 text-[10px] text-[var(--text-muted)]">{comparison.itemsJson.length} 个候选技术 · {comparison.dimensionsJson.length} 个数据维度</div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <Link href={detailHref} className="inline-flex min-h-8 items-center gap-1 rounded px-2 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">查看专题 <ArrowRight className="h-3 w-3" /></Link>
          <Link href={`${detailHref}#matrix`} aria-label={`打开 ${comparison.title} 的完整能力矩阵`} className="inline-flex min-h-8 items-center gap-1 rounded bg-[var(--accent-soft)] px-2.5 font-semibold text-[var(--accent-text)] hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">完整能力矩阵 <Scale className="h-3 w-3" /></Link>
        </div>
      </div>
    </article>
  );
}
