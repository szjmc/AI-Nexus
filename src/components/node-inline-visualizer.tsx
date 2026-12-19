"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Play, Pause, RotateCcw, ChevronLeft, ChevronRight, FlaskConical, ExternalLink } from "lucide-react";
import type { NodeStructuredContent } from "@/lib/types";

export function NodeInlineVisualizer({
  vis,
}: {
  vis: NodeStructuredContent["visualization"];
}) {
  const steps = vis.steps || [];
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);

  // Interactive parameter depending on widgetType
  const [temp, setTemp] = useState(0.8);
  const [rank, setRank] = useState(16);

  useEffect(() => {
    if (!playing || steps.length <= 1) return;
    const id = setInterval(() => {
      setActive((prev) => {
        if (prev >= steps.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1400);
    return () => clearInterval(id);
  }, [playing, steps.length]);

  const current = steps[active] ?? { title: "步骤", detail: "" };

  // Quick real softmax calculation for softmax_temp widget
  const rawLogits = [2.4, 1.5, 0.9, 0.1];
  const labels = ["Token A", "Token B", "Token C", "Token D"];
  const scaled = rawLogits.map((z) => Math.exp(z / Math.max(0.1, temp)));
  const sumExp = scaled.reduce((a, b) => a + b, 0);
  const probs = scaled.map((e) => (e / sumExp) * 100);

  return (
    <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-default)]">
        <div>
          <h4 className="text-xs font-semibold text-[var(--text-primary)]">{vis.title}</h4>
          <p className="text-[11px] text-[var(--text-muted)]">{vis.caption}</p>
        </div>
        {vis.linkedLab && (
          <Link
            href={vis.linkedLab}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[var(--accent-hover)] transition-colors shrink-0"
          >
            <FlaskConical className="h-3 w-3" /> 打开完整实验室 <ExternalLink className="h-3 w-3" />
          </Link>
        )}
      </div>

      {/* Stepper pipeline bar */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((st, idx) => (
          <button
            key={idx}
            type="button"
            aria-pressed={idx === active}
            onClick={() => { setPlaying(false); setActive(idx); }}
            className={`rounded-md border p-2.5 text-left transition-all ${
              idx === active
                ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs"
                : idx < active
                ? "nx-state-success"
                : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className={idx === active ? "text-[var(--accent-text)] font-bold" : "text-[var(--text-muted)]"}>
                STEP {idx + 1}/{steps.length}
              </span>
              {st.metric && <span className="truncate max-w-[90px] text-[var(--text-muted)]">{st.metric}</span>}
            </div>
            <div className="mt-1 text-xs font-semibold text-[var(--text-primary)] truncate">{st.title}</div>
          </button>
        ))}
      </div>

      {/* Active step detail canvas */}
      <div className="mt-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--accent-text)]">
            当前执行：{current.title}
          </span>
          {current.tensor && (
            <code className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {current.tensor}
            </code>
          )}
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">{current.detail}</p>

        {/* Mini real-time interactive math strip */}
        {vis.widgetType === "softmax_temp" && (
          <div className="mt-3 border-t border-[var(--border-default)] pt-3">
            <div className="flex items-center justify-between text-[11px] mb-2">
              <span className="font-medium text-[var(--text-secondary)]">交互微调 Temperature T</span>
              <span className="font-mono font-semibold text-[var(--accent-text)] tabular-nums">T = {temp.toFixed(2)}</span>
            </div>
            <input aria-label="交互微调 Temperature T" type="range" min={0.15} max={2.0} step={0.05} value={temp} onChange={(e) => setTemp(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            <div className="mt-2 grid grid-cols-4 gap-2">
              {probs.map((p, i) => (
                <div key={labels[i]} className="rounded bg-[var(--bg-surface)] p-2 text-center">
                  <div className="text-[10px] text-[var(--text-muted)]">{labels[i]} (z={rawLogits[i]})</div>
                  <div className="mt-1 h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                    <div className="h-full bg-[var(--accent)]" style={{ width: `${p}%` }} />
                  </div>
                  <div className="mt-1 font-mono text-xs font-semibold tabular-nums">{p.toFixed(1)}%</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {vis.widgetType === "lora_matrix" && (
          <div className="mt-3 border-t border-[var(--border-default)] pt-3">
            <div className="flex items-center justify-between text-[11px] mb-2">
              <span className="font-medium text-[var(--text-secondary)]">交互调节 LoRA Rank r（d=4096 单矩阵对比）</span>
              <span className="font-mono font-semibold text-[var(--accent-text)] tabular-nums">r = {rank}</span>
            </div>
            <input aria-label="交互调节 LoRA Rank r" type="range" min={4} max={128} step={4} value={rank} onChange={(e) => setRank(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            <div className="mt-2 grid grid-cols-3 gap-2 text-center font-mono text-xs">
              <div className="rounded bg-[var(--bg-surface)] p-2">
                <div className="text-[10px] text-[var(--text-muted)] font-sans">原矩阵 W0 (4096×4096)</div>
                <div className="font-semibold tabular-nums">16,777,216</div>
              </div>
              <div className="rounded bg-[var(--bg-surface)] p-2">
                <div className="text-[10px] text-[var(--text-muted)] font-sans">LoRA B+A (2×4096×r)</div>
                <div className="font-semibold text-[var(--accent-text)] tabular-nums">{(2 * 4096 * rank).toLocaleString()}</div>
              </div>
              <div className="rounded bg-[var(--bg-surface)] p-2">
                <div className="text-[10px] text-[var(--text-muted)] font-sans">参数压缩比</div>
                <div className="font-semibold text-[var(--success)] tabular-nums">{(16777216 / (2 * 4096 * rank)).toFixed(1)}×</div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Controls: Step / Play / Pause / Reset */}
      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => { setPlaying(false); setActive((a) => Math.max(0, a - 1)); }}
            disabled={active === 0}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] hover:border-[var(--border-strong)] disabled:opacity-40"
          >
            <ChevronLeft className="h-3 w-3" /> 上一步
          </button>
          <button
            type="button"
            onClick={() => {
              if (active >= steps.length - 1) setActive(0);
              setPlaying((p) => !p);
            }}
            className="inline-flex items-center gap-1 rounded border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-text)]"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? "暂停" : "自动推演"}
          </button>
          <button
            type="button"
            onClick={() => { setPlaying(false); setActive((a) => Math.min(steps.length - 1, a + 1)); }}
            disabled={active >= steps.length - 1}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] hover:border-[var(--border-strong)] disabled:opacity-40"
          >
            下一步 <ChevronRight className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => { setPlaying(false); setActive(0); }}
            className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3 w-3" /> 重置
          </button>
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
          {active + 1} / {steps.length}
        </span>
      </div>
    </div>
  );
}
