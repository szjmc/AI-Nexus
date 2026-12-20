"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { useApp } from "@/components/providers";
import { ComparePortal } from "@/components/compare/compare-portal";
import { ComparisonDetail } from "@/components/compare/comparison-detail";
import type { ComparisonRecord } from "@/lib/compare-data";

export function CompareStudio({ initialSlug = "", query }: { initialSlug?: string; query?: string }) {
  const { setAssistantContext } = useApp();
  const [comparisons, setComparisons] = useState<ComparisonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    fetch("/api/compare", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : "专题数据读取失败");
        if (!Array.isArray(payload.comparisons)) throw new Error("专题数据格式异常");
        return payload.comparisons as ComparisonRecord[];
      })
      .then((records) => {
        if (active) setComparisons(records);
      })
      .catch((loadError: unknown) => {
        if (!active || (loadError instanceof DOMException && loadError.name === "AbortError")) return;
        setError(loadError instanceof Error ? loadError.message : "无法读取专题数据");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [reloadKey]);

  const comparison = initialSlug ? comparisons.find((item) => item.slug === initialSlug) ?? null : null;

  useEffect(() => {
    if (initialSlug && comparison) {
      setAssistantContext({ type: "compare", slug: comparison.slug, title: comparison.title, snippet: comparison.summary });
    } else {
      setAssistantContext({ type: "compare", title: "Technology Decision Studio · 技术选型工作台" });
    }
  }, [comparison, initialSlug, setAssistantContext]);

  if (loading) return <LoadingState label={initialSlug ? "正在载入专题与对比数据…" : "正在读取技术选型专题…"} />;
  if (error) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-3xl flex-col items-center justify-center px-5 py-16 text-center">
        <AlertCircle className="h-6 w-6 text-[var(--warning)]" />
        <h1 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">暂时无法载入技术选型数据</h1>
        <p className="mt-2 max-w-xl text-xs leading-6 text-[var(--text-secondary)]">{error}</p>
        <button type="button" onClick={() => { setError(""); setLoading(true); setReloadKey((key) => key + 1); }} className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-md bg-[var(--accent)] px-4 text-xs font-semibold text-[var(--accent-foreground)] hover:opacity-90"><RefreshCw className="h-3.5 w-3.5" />重试加载</button>
      </div>
    );
  }

  if (!initialSlug) return <ComparePortal initialQuery={query} comparisons={comparisons} />;
  if (!comparison) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-3xl flex-col items-center justify-center px-5 py-16 text-center">
        <AlertCircle className="h-6 w-6 text-[var(--text-muted)]" />
        <h1 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">未找到这个选型专题</h1>
        <p className="mt-2 text-xs leading-6 text-[var(--text-secondary)]">该地址在当前 `/api/compare` 数据中没有对应记录。目录会根据数据自动更新。</p>
        <Link href="/compare" className="mt-5 inline-flex min-h-10 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"><ArrowLeft className="h-3.5 w-3.5" />返回专题目录</Link>
      </div>
    );
  }
  return <ComparisonDetail key={comparison.slug} comparison={comparison} comparisons={comparisons} />;
}

function LoadingState({ label }: { label: string }) {
  return (
    <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-3xl items-center justify-center px-5 py-16">
      <div className="flex items-center gap-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--text-secondary)]">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
        {label}
      </div>
    </div>
  );
}
