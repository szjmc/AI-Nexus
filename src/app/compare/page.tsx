"use client";

import React, { useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Scale, GitFork, Info, CheckCircle2 } from "lucide-react";
import { useApp } from "@/components/providers";

interface Comparison {
  id: number; slug: string; title: string; category: string; summary: string;
  itemsJson: Record<string, string>[];
  dimensionsJson: { key: string; label: string }[];
  decisionTreeJson: { question: string; yes: string; no: string }[];
  officialNotes: string;
}

function CompareInner() {
  const params = useSearchParams();
  const initialSlug = params.get("slug") || "";
  const { setAssistantContext } = useApp();

  const [list, setList] = useState<Comparison[]>([]);
  const [selectedSlug, setSelectedSlug] = useState(initialSlug);
  const [cat, setCat] = useState("");
  const [answers, setAnswers] = useState<Record<number, "yes" | "no">>({});

  useEffect(() => {
    setAssistantContext({ type: "compare", title: "AI 技术选型与对比中心" });
    fetch("/api/compare")
      .then((r) => r.json())
      .then((d) => {
        const items: Comparison[] = d.comparisons || [];
        setList(items);
        if (!initialSlug && items[0]) setSelectedSlug(items[0].slug);
      });
  }, [initialSlug, setAssistantContext]);

  const categories = useMemo(() => Array.from(new Set(list.map((c) => c.category))), [list]);
  const filtered = useMemo(() => (cat ? list.filter((c) => c.category === cat) : list), [list, cat]);
  const current = list.find((c) => c.slug === selectedSlug) || filtered[0] || null;

  return (
    <div className="mx-auto flex max-w-[1600px] min-h-[calc(100vh-3.5rem)] flex-col lg:flex-row">
      {/* Left List */}
      <aside className="w-full lg:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-3 overflow-y-auto">
        <div className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
          <Scale className="h-4 w-4 text-[var(--accent)]" /> 技术选型中心 ({list.length})
        </div>
        <select value={cat} onChange={(e) => setCat(e.target.value)} className="mb-2.5 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="">全部类别</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <div className="space-y-1">
          {filtered.map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => { setSelectedSlug(c.slug); setAnswers({}); }}
              className={`w-full rounded-md px-3 py-2 text-left text-xs transition-colors ${current?.slug === c.slug ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}
            >
              <div className="truncate">{c.title}</div>
              <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">{c.category}</div>
            </button>
          ))}
        </div>
      </aside>

      {/* Right Matrix + Decision Tree */}
      <div className="flex-1 min-w-0 p-4 lg:p-6 space-y-6">
        {current ? (
          <>
            <div className="border-b border-[var(--border-default)] pb-4">
              <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">TECHNOLOGY SELECTION · <span className="text-[var(--accent-text)]">{current.category}</span></div>
              <h1 className="mt-1.5 text-2xl font-bold text-[var(--text-primary)]">{current.title}</h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">{current.summary}</p>
            </div>

            {/* Interactive Decision Tree */}
            {current.decisionTreeJson.length > 0 && (
              <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3">
                <h2 className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
                  <GitFork className="h-4 w-4" /> 基于业务需求的交互式选型决策树（拒绝仅按技术热度推荐）
                </h2>
                {current.decisionTreeJson.map((step, i) => (
                  <div key={i} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-xs space-y-2">
                    <p className="font-semibold text-[var(--text-primary)]">Q{i + 1}. {step.question}</p>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setAnswers({ ...answers, [i]: "yes" })} className={`rounded border px-3 py-1 font-medium ${answers[i] === "yes" ? "border-emerald-600 bg-emerald-600 text-white" : "border-[var(--border-strong)] hover:border-emerald-500"}`}>
                        是 (Yes)
                      </button>
                      <button type="button" onClick={() => setAnswers({ ...answers, [i]: "no" })} className={`rounded border px-3 py-1 font-medium ${answers[i] === "no" ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border-strong)] hover:border-[var(--accent)]"}`}>
                        否 (No)
                      </button>
                    </div>
                    {answers[i] && (
                      <div className="flex items-start gap-1.5 rounded bg-emerald-50 px-2.5 py-2 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                        <span><strong>建议：</strong>{answers[i] === "yes" ? step.yes : step.no}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Matrix Table */}
            <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
                    <th className="p-3 font-semibold text-[var(--text-muted)] w-36 align-top">对比维度</th>
                    {current.itemsJson.map((it) => (
                      <th key={it.name} className="p-3 align-top min-w-[200px] border-l border-[var(--border-default)]">
                        <div className="text-sm font-bold text-[var(--text-primary)]">{it.name}</div>
                        {it.badge && <span className="mt-1 inline-block rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)]">{it.badge}</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {current.dimensionsJson.map((dim) => (
                    <tr key={dim.key} className="hover:bg-[var(--bg-surface)]/50">
                      <td className="p-3 font-semibold text-[var(--text-primary)] bg-[var(--bg-surface)]/40 align-top">{dim.label}</td>
                      {current.itemsJson.map((it) => (
                        <td key={it.name} className="p-3 text-[var(--text-secondary)] leading-relaxed align-top border-l border-[var(--border-default)]">
                          {it[dim.key] || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {current.officialNotes && (
              <p className="flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-muted)]">
                <Info className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" /> {current.officialNotes}
              </p>
            )}
          </>
        ) : (
          <div className="py-16 text-center text-xs text-[var(--text-muted)]">正在加载对比矩阵...</div>
        )}
      </div>
    </div>
  );
}

export default function ComparePage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[var(--text-muted)]">加载中...</div>}>
      <CompareInner />
    </Suspense>
  );
}
