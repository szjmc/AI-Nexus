"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Compass, CheckCircle2, Circle, Clock, FlaskConical, Target, Network } from "lucide-react";
import { DIFFICULTY_META, MASTERY_META } from "@/lib/utils";
import { useApp } from "@/components/providers";

interface PathNode {
  nodeId: number; slug: string; title: string; enTitle: string; difficulty: string;
  estimatedMinutes: number; hasLab: boolean; labRoute: string | null; domainName: string;
  masteryLevel: string; quizPassed: boolean; labCompleted: boolean;
}
interface PathStage { stageName: string; stageOrder: number; nodes: PathNode[]; }
interface LearningPath {
  id: number; slug: string; title: string; targetRole: string; difficulty: string;
  estimatedHours: number; description: string; outcomesJson: string[];
  totalNodes: number; doneNodes: number; progressPct: number; stages: PathStage[];
}

function PathsInner() {
  const params = useSearchParams();
  const initialSlug = params.get("slug") || "";
  const { setAssistantContext, user } = useApp();

  const [paths, setPaths] = useState<LearningPath[]>([]);
  const [selected, setSelected] = useState(initialSlug);

  useEffect(() => {
    setAssistantContext({ type: "paths", title: "个性化职业学习路线" });
    fetch("/api/paths", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        const list: LearningPath[] = d.paths || [];
        setPaths(list);
        if (!initialSlug && list[1]) setSelected(list[1].slug);
        else if (!initialSlug && list[0]) setSelected(list[0].slug);
      });
  }, [initialSlug, user?.id, setAssistantContext]);

  const current = paths.find((p) => p.slug === selected) || paths[0] || null;

  return (
    <div className="mx-auto flex max-w-[1600px] min-h-[calc(100vh-3.5rem)] flex-col lg:flex-row">
      <aside className="w-full lg:w-[290px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-3 overflow-y-auto space-y-1">
        <div className="mb-2 px-1">
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] font-mono uppercase">LEARNING PATHS · 9×</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs font-bold text-[var(--text-primary)]"><Compass className="h-3.5 w-3.5 text-[var(--accent)]" /> 职业学习路线</div>
        </div>
        {paths.map((p) => (
          <button
            key={p.slug}
            type="button"
            onClick={() => setSelected(p.slug)}
            className={`w-full rounded-lg border p-3 text-left transition-colors ${current?.slug === p.slug ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-transparent hover:bg-[var(--bg-subtle)]"}`}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--text-primary)] truncate">{p.title}</span>
              <span className="font-mono text-[10.5px] text-[var(--accent-text)] shrink-0">{p.progressPct}%</span>
            </div>
            <div className="mt-0.5 text-[10.5px] text-[var(--text-muted)] truncate">{p.targetRole} · ~{p.estimatedHours}h</div>
            <div className="mt-1.5 h-1 w-full rounded-full bg-[var(--bg-canvas)] overflow-hidden">
              <div className="h-full bg-[var(--accent)]" style={{ width: `${p.progressPct}%` }} />
            </div>
          </button>
        ))}
      </aside>

      <div className="flex-1 min-w-0 p-4 lg:p-6 space-y-6">
        {current && (
          <>
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className={`inline-flex rounded border px-2 py-0.5 text-[10.5px] ${(DIFFICULTY_META[current.difficulty] ?? DIFFICULTY_META.intermediate).bg} ${(DIFFICULTY_META[current.difficulty] ?? DIFFICULTY_META.intermediate).color}`}>
                    {(DIFFICULTY_META[current.difficulty] ?? DIFFICULTY_META.intermediate).label}
                  </span>
                  <h1 className="mt-1.5 text-2xl font-bold text-[var(--text-primary)]">{current.title}</h1>
                  <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-3xl">{current.description}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link href={`/graph?path=${current.slug}`} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs hover:border-[var(--accent)]">
                    <Network className="h-3.5 w-3.5" /> 在图谱中高亮
                  </Link>
                  <div className="rounded-md bg-[var(--accent)] px-3.5 py-1.5 text-xs font-mono font-semibold text-white">
                    {current.doneNodes} / {current.totalNodes} ({current.progressPct}%)
                  </div>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3 pt-2">
                {current.outcomesJson.map((o, i) => (
                  <div key={i} className="flex items-start gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-secondary)]">
                    <Target className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{o}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {current.stages.map((st) => (
                <section key={st.stageName} className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                  <div className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-bold text-[var(--text-primary)] flex justify-between">
                    <span>{st.stageName}</span>
                    <span className="font-mono text-[var(--text-muted)]">{st.nodes.length} 个节点</span>
                  </div>
                  <div className="divide-y divide-[var(--border-default)]">
                    {st.nodes.map((n) => {
                      const mm = MASTERY_META[n.masteryLevel] ?? MASTERY_META.unlearned;
                      const done = mm.rank >= 2;
                      return (
                        <div key={n.nodeId} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs hover:bg-[var(--bg-surface)]/70">
                          <Link href={`/knowledge/${n.slug}`} className="flex items-center gap-2.5 min-w-0 flex-1">
                            {done ? <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" /> : <Circle className="h-4 w-4 text-[var(--border-strong)] shrink-0" />}
                            <div className="min-w-0">
                              <span className="font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]">{n.title}</span>
                              <span className="ml-2 text-[11px] text-[var(--text-muted)]">{n.domainName}</span>
                            </div>
                          </Link>
                          <div className="flex items-center gap-2 shrink-0 text-[11px]">
                            {n.quizPassed && <span className="rounded bg-emerald-50 px-1.5 py-0 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">测验✓</span>}
                            {n.labCompleted && <span className="rounded bg-blue-50 px-1.5 py-0 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">实验✓</span>}
                            {n.labRoute && (
                              <Link href={n.labRoute} className="inline-flex items-center gap-0.5 rounded border border-[var(--border-default)] px-1.5 py-0.5 hover:border-[var(--accent)]">
                                <FlaskConical className="h-3 w-3 text-emerald-600" /> 实验
                              </Link>
                            )}
                            <span className={`rounded px-1.5 py-0.5 ${mm.bg} ${mm.color}`}>{mm.label}</span>
                            <span className="font-mono text-[var(--text-muted)] inline-flex items-center gap-0.5 w-10 justify-end">
                              <Clock className="h-3 w-3" /> {n.estimatedMinutes}m
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function PathsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[var(--text-muted)]">加载中...</div>}>
      <PathsInner />
    </Suspense>
  );
}
