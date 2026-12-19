"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, FlaskConical, RotateCcw, SlidersHorizontal } from "lucide-react";
import {
  calculateAttentionRow,
  calculateKvCacheGiB,
  calculateLoraParameterStats,
  calculateRrfRanking,
  cosineFromAngle,
  runGradientDescent,
  splitTextByCharacterWindow,
  type KnowledgeQuickLabKind,
} from "@/lib/engines/knowledge-preview-engine";

const LABS: Array<{ kind: KnowledgeQuickLabKind; label: string; route: string; formula: string; note: string }> = [
  { kind: "cosine", label: "余弦相似度", route: "/labs/vector", formula: "cos(θ) = (a · b) / (‖a‖ ‖b‖)", note: "单位向量的角度演示" },
  { kind: "gradient", label: "梯度下降", route: "/labs/ml", formula: "xₜ₊₁ = xₜ − ηxₜ", note: "f(x) = x² / 2，梯度为 x" },
  { kind: "attention", label: "注意力权重", route: "/labs/transformer", formula: "softmax(QKᵀ / (√d · T))", note: "固定二维教学向量" },
  { kind: "rrf", label: "RRF 融合", route: "/labs/rag", formula: "RRF(d) = Σᵣ 1 / (k + rankᵣ(d))", note: "可切换两路候选排名" },
  { kind: "lora", label: "LoRA 参数量", route: "/labs/finetune", formula: "Nₐ = r(dᵢ + dₒ)", note: "只统计单个线性层适配器" },
  { kind: "kv-cache", label: "KV Cache 显存", route: "/labs/inference", formula: "M = 2 · L · Hₖᵥ · D · T · bytes", note: "单序列缓存估算，不含权重" },
  { kind: "chunking", label: "文本切片", route: "/labs/rag", formula: "step = chunkSize − overlap", note: "按 Unicode 码点窗口，不是 tokenizer" },
];

const DEFAULT_PARAMS = {
  angle: 48,
  startX: 4,
  learningRate: 0.2,
  temperature: 1,
  queryIndex: 0,
  rrfK: 30,
  denseOrder: ["A", "B", "C", "D"],
  lexicalOrder: ["B", "A", "D", "C"],
  rank: 16,
  dimension: 4096,
  tokens: 8192,
  layers: 32,
  kvHeads: 8,
  bytesPerElement: 2,
  chunkSize: 48,
  overlap: 10,
  chunkText: "RAG 将外部知识接入生成过程。先解析文档并切片，再建立索引；检索阶段融合向量与词法结果，经重排后把可追溯上下文交给模型。",
};

type LabParams = typeof DEFAULT_PARAMS;

function RangeControl({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  display?: string;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
        <span>{label}</span>
        <span className="font-mono tabular-nums text-[var(--text-primary)]">{display ?? value}</span>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-[var(--accent)]"
      />
    </label>
  );
}

function Readout({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0 border-l-2 border-[var(--accent)] pl-2.5">
      <div className="text-[10px] text-[var(--text-muted)]">{label}</div>
      <div className="mt-0.5 break-words font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">{value}</div>
      {detail && <div className="mt-0.5 text-[10px] leading-snug text-[var(--text-muted)]">{detail}</div>}
    </div>
  );
}

function CosinePanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number) => void }) {
  const result = cosineFromAngle(params.angle);
  const origin = { x: 122, y: 103 };
  const query = { x: 69, y: 0 };
  const candidate = { x: 69 * Math.cos((params.angle * Math.PI) / 180), y: -69 * Math.sin((params.angle * Math.PI) / 180) };
  return (
    <div className="grid gap-5 md:grid-cols-[1fr_0.8fr]">
      <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2">
        <svg viewBox="0 0 260 138" className="h-36 w-full" role="img" aria-label={`两单位向量夹角 ${params.angle} 度，余弦相似度 ${result.cosine}`}>
          <path d="M24 103H232M122 14V126" stroke="var(--border-strong)" strokeWidth="1" />
          <circle cx={origin.x} cy={origin.y} r="2.5" fill="var(--text-muted)" />
          <path d={`M${origin.x} ${origin.y}L${origin.x + query.x} ${origin.y}`} stroke="var(--text-primary)" strokeWidth="2" />
          <path d={`M${origin.x} ${origin.y}L${origin.x + candidate.x} ${origin.y + candidate.y}`} stroke="var(--accent)" strokeWidth="2.4" />
          <path d={`M${origin.x + 22} ${origin.y}A22 22 0 0 ${params.angle > 180 ? 0 : 1} ${origin.x + 22 * Math.cos(params.angle * Math.PI / 180)} ${origin.y - 22 * Math.sin(params.angle * Math.PI / 180)}`} fill="none" stroke="var(--text-muted)" />
          <text x="192" y="97" fill="var(--text-secondary)" fontSize="9">query a</text>
          <text x={Math.max(26, Math.min(210, origin.x + candidate.x - 34))} y={Math.max(20, origin.y + candidate.y - 8)} fill="var(--accent)" fontSize="9">candidate b</text>
          <text x="17" y="20" fill="var(--text-muted)" fontSize="9" fontFamily="monospace">‖a‖ = ‖b‖ = 1</text>
        </svg>
      </div>
      <div className="flex flex-col justify-center gap-4">
        <RangeControl label="向量夹角 θ" value={params.angle} min={0} max={180} step={1} display={`${params.angle}°`} onChange={(value) => update("angle", value)} />
        <div className="grid grid-cols-2 gap-4">
          <Readout label="cosine similarity" value={result.cosine.toFixed(4)} detail="值越接近 1，方向越相近" />
          <Readout label="向量 b" value={`[${result.vector[0].toFixed(2)}, ${result.vector[1].toFixed(2)}]`} detail="a = [1, 0]，两者均为单位向量" />
        </div>
      </div>
    </div>
  );
}

function GradientPanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number) => void }) {
  const points = runGradientDescent(params.startX, params.learningRate, 10);
  const maxLoss = Math.max(1, ...points.map((point) => point.loss));
  const polyline = points.map((point, index) => `${18 + index * (184 / Math.max(1, points.length - 1))},${88 - (point.loss / maxLoss) * 68}`).join(" ");
  return (
    <div className="grid gap-5 md:grid-cols-[1fr_0.9fr]">
      <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2">
        <svg viewBox="0 0 220 112" className="h-32 w-full" role="img" aria-label="梯度下降过程中损失随迭代次数变化">
          <path d="M17 12V90H207" fill="none" stroke="var(--border-strong)" />
          <path d={polyline} fill="none" stroke="var(--accent)" strokeWidth="2" />
          {points.map((point, index) => <circle key={point.step} cx={18 + index * (184 / Math.max(1, points.length - 1))} cy={88 - (point.loss / maxLoss) * 68} r="2.4" fill="var(--accent)" />)}
          <text x="20" y="106" fill="var(--text-muted)" fontSize="8">step 0</text>
          <text x="168" y="106" fill="var(--text-muted)" fontSize="8">step 10</text>
          <text x="20" y="19" fill="var(--text-muted)" fontSize="8">f(x) = x² / 2</text>
        </svg>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-[var(--text-muted)]">
          {points.filter((_, index) => index === 0 || index === 1 || index === points.length - 1).map((point) => <span key={point.step}>x{point.step}={point.x.toFixed(3)} · L={point.loss.toFixed(3)}</span>)}
        </div>
      </div>
      <div className="flex flex-col justify-center gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <RangeControl label="初始参数 x₀" value={params.startX} min={-8} max={8} step={0.25} onChange={(value) => update("startX", value)} />
          <RangeControl label="学习率 η" value={params.learningRate} min={0.02} max={0.9} step={0.02} display={params.learningRate.toFixed(2)} onChange={(value) => update("learningRate", value)} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Readout label="起始损失" value={points[0].loss.toFixed(4)} detail="f(x₀) = x₀² / 2" />
          <Readout label="第 10 步损失" value={points.at(-1)?.loss.toFixed(6) ?? "—"} detail={`梯度 ∂f/∂x = x；η = ${params.learningRate.toFixed(2)}`} />
        </div>
      </div>
    </div>
  );
}

function AttentionPanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number) => void }) {
  const queries = [[1, 0.25], [0.15, 1]];
  const keys = [[1, 0.2], [0.55, 0.65], [0.1, 1], [-0.35, 0.4]];
  const result = calculateAttentionRow(queries, keys, params.queryIndex, params.temperature);
  return (
    <div className="grid gap-5 md:grid-cols-[0.8fr_1fr]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="选择查询向量">
          {queries.map((query, index) => <button key={index} type="button" onClick={() => update("queryIndex", index)} className={`rounded border px-2.5 py-1 text-[11px] ${params.queryIndex === index ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-secondary)]"}`}>Q{index + 1} = [{query.join(", ")}]</button>)}
        </div>
        <RangeControl label="温度 T" value={params.temperature} min={0.2} max={2.5} step={0.1} display={params.temperature.toFixed(1)} onChange={(value) => update("temperature", value)} />
        <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-[11px] text-[var(--text-secondary)]">
          <div className="font-mono text-[var(--text-primary)]">scoreᵢ = q · kᵢ / (√d · T)</div>
          <div className="mt-1">Q、K 为此演示中的固定二维向量；滑动温度会改变 softmax 分布。</div>
        </div>
      </div>
      <div className="space-y-3">
        {result.weights.map((weight, index) => <div key={index} className="grid grid-cols-[40px_1fr_74px] items-center gap-2 text-[11px]">
          <span className="font-mono text-[var(--text-muted)]">K{index + 1}</span>
          <div className="h-2 overflow-hidden rounded-sm bg-[var(--bg-subtle)]"><div className="h-full bg-[var(--accent)] transition-[width]" style={{ width: `${weight * 100}%` }} /></div>
          <span className="text-right font-mono tabular-nums text-[var(--text-primary)]">{(weight * 100).toFixed(1)}%</span>
        </div>)}
        <div className="grid grid-cols-2 gap-4 border-t border-[var(--border-default)] pt-3">
          <Readout label="Logits" value={result.logits.map((value) => value.toFixed(2)).join(" · ")} />
          <Readout label="权重和" value={result.weights.reduce((sum, value) => sum + value, 0).toFixed(4)} detail="Softmax 输出归一化为 1" />
        </div>
      </div>
    </div>
  );
}

function RrfPanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number | string[]) => void }) {
  const ranking = calculateRrfRanking(params.denseOrder, params.lexicalOrder, params.rrfK);
  const swapLeading = (key: "denseOrder" | "lexicalOrder") => {
    const order = [...params[key]];
    [order[0], order[1]] = [order[1], order[0]];
    update(key, order);
  };
  const maximum = ranking[0]?.score || 1;
  return (
    <div className="grid gap-5 md:grid-cols-[0.9fr_1.1fr]">
      <div className="space-y-4">
        <RangeControl label="平滑常数 k" value={params.rrfK} min={1} max={100} step={1} onChange={(value) => update("rrfK", value)} />
        <div className="grid gap-2 sm:grid-cols-2">
          {([
            ["denseOrder", "Dense 排名"], ["lexicalOrder", "词法排名"],
          ] as const).map(([key, label]) => <div key={key} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
            <div className="text-[10px] text-[var(--text-muted)]">{label} · 候选片段</div>
            <div className="mt-1 font-mono text-xs text-[var(--text-primary)]">{params[key].join(" → ")}</div>
            <button type="button" onClick={() => swapLeading(key)} className="mt-2 text-[10px] font-medium text-[var(--accent-text)] hover:underline">交换前两名</button>
          </div>)}
        </div>
        <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">候选 A–D 是教学用示例 ID，不代表实际语料或检索结果。</p>
      </div>
      <div className="space-y-2">
        {ranking.map((item) => <div key={item.id} className="grid grid-cols-[24px_1fr_54px] items-center gap-2 text-[11px]">
          <span className="font-mono text-[var(--text-muted)]">{item.id}</span>
          <div className="h-2 overflow-hidden rounded-sm bg-[var(--bg-subtle)]"><div className="h-full bg-[var(--accent)]" style={{ width: `${Math.max(2, (item.score / maximum) * 100)}%` }} /></div>
          <span className="text-right font-mono tabular-nums">{item.score.toFixed(5)}</span>
          <span className="col-span-3 -mt-1 text-right font-mono text-[9px] text-[var(--text-muted)]">dense #{item.denseRank ?? "—"} · lexical #{item.lexicalRank ?? "—"}</span>
        </div>)}
      </div>
    </div>
  );
}

function LoraPanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number) => void }) {
  const stats = calculateLoraParameterStats(params.rank, params.dimension, params.dimension);
  const number = (value: number) => new Intl.NumberFormat("en-US").format(value);
  return (
    <div className="grid gap-5 md:grid-cols-[0.8fr_1fr]">
      <div className="space-y-4">
        <RangeControl label="矩阵维度 dᵢ = dₒ" value={params.dimension} min={512} max={4096} step={512} display={`${params.dimension}`} onChange={(value) => update("dimension", value)} />
        <RangeControl label="LoRA rank r" value={params.rank} min={1} max={128} step={1} onChange={(value) => update("rank", value)} />
        <div className="font-mono text-[11px] text-[var(--text-secondary)]">ΔW = BA · 参数量 r(dᵢ + dₒ)</div>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Readout label="基础矩阵" value={number(stats.baseParams)} detail={`${stats.inputDim} × ${stats.outputDim}，冻结`} />
        <Readout label="适配器参数" value={number(stats.adapterParams)} detail={`rank = ${stats.rank}`} />
        <Readout label="可训练比例" value={`${stats.trainablePct}%`} detail={`参数量约缩小 ${stats.compressionRatio}×`} />
      </div>
    </div>
  );
}

function KvCachePanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number) => void }) {
  const cacheGiB = calculateKvCacheGiB(params.tokens, params.layers, params.kvHeads, 128, params.bytesPerElement);
  return (
    <div className="grid gap-5 md:grid-cols-[0.9fr_1fr]">
      <div className="grid gap-3 sm:grid-cols-2">
        <RangeControl label="上下文 tokens" value={params.tokens} min={512} max={32768} step={512} display={params.tokens.toLocaleString()} onChange={(value) => update("tokens", value)} />
        <RangeControl label="Transformer 层数 L" value={params.layers} min={8} max={96} step={1} onChange={(value) => update("layers", value)} />
        <RangeControl label="KV heads Hₖᵥ" value={params.kvHeads} min={1} max={64} step={1} onChange={(value) => update("kvHeads", value)} />
        <label className="block text-[11px] text-[var(--text-secondary)]">KV 元素精度
          <select value={params.bytesPerElement} onChange={(event) => update("bytesPerElement", Number(event.target.value))} className="mt-1 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
            <option value={2}>BF16 / FP16 · 2 bytes</option><option value={1}>INT8 · 1 byte</option><option value={4}>FP32 · 4 bytes</option>
          </select>
        </label>
      </div>
      <div className="flex flex-col justify-center gap-4">
        <Readout label="KV Cache 估算" value={`${cacheGiB.toFixed(4)} GiB`} detail={`单序列 · headDim = 128 · ${params.bytesPerElement} byte / element`} />
        <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)]">
          2 (K,V) × {params.tokens.toLocaleString()} tokens × {params.layers} layers<br />× {params.kvHeads} KV heads × 128 × {params.bytesPerElement} bytes
        </div>
        <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">不含 batch、模型权重、临时激活、对齐开销与分页元数据；不是 GPU 实测值。</p>
      </div>
    </div>
  );
}

function ChunkingPanel({ params, update }: { params: LabParams; update: (key: keyof LabParams, value: number | string) => void }) {
  const chunks = useMemo(() => splitTextByCharacterWindow(params.chunkText, params.chunkSize, params.overlap), [params.chunkText, params.chunkSize, params.overlap]);
  return (
    <div className="grid gap-4 lg:grid-cols-[0.9fr_1.1fr]">
      <div className="space-y-3">
        <label className="block text-[11px] text-[var(--text-secondary)]">输入文本
          <textarea value={params.chunkText} onChange={(event) => update("chunkText", event.target.value)} rows={5} className="mt-1 w-full resize-y rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-xs leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none" />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <RangeControl label="窗口大小（码点）" value={params.chunkSize} min={16} max={96} step={1} onChange={(value) => { update("chunkSize", value); if (params.overlap >= value) update("overlap", value - 1); }} />
          <RangeControl label="重叠（码点）" value={params.overlap} min={0} max={Math.min(48, params.chunkSize - 1)} step={1} onChange={(value) => update("overlap", value)} />
        </div>
        <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">仅按 Unicode 码点切片，用于观察窗口与 overlap；不模拟 tokenizer、语义边界或生产级切片器。</p>
      </div>
      <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
        {chunks.map((chunk) => <div key={chunk.index} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
          <div className="mb-1 flex items-center justify-between gap-2 font-mono text-[9px] text-[var(--text-muted)]"><span>chunk {chunk.index}</span><span>[{chunk.start}, {chunk.end}) · {Array.from(chunk.text).length} code points</span></div>
          <p className="break-words text-[11px] leading-relaxed text-[var(--text-secondary)]">{chunk.text || "（空片段）"}</p>
        </div>)}
        {chunks.length === 0 && <div className="rounded border border-dashed border-[var(--border-strong)] p-6 text-center text-xs text-[var(--text-muted)]">输入文本以预览切片。</div>}
      </div>
    </div>
  );
}

export function KnowledgeQuickLab({ initialKind = "attention" }: { initialKind?: KnowledgeQuickLabKind }) {
  const [kind, setKind] = useState<KnowledgeQuickLabKind>(initialKind);
  const [params, setParams] = useState<LabParams>(DEFAULT_PARAMS);
  const active = LABS.find((lab) => lab.kind === kind) ?? LABS[0];
  const update = (key: keyof LabParams, value: number | string | string[]) => setParams((previous) => ({ ...previous, [key]: value }));

  return (
    <section className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
      <div className="border-b border-[var(--border-default)] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 rounded border border-[var(--accent)]/35 bg-[var(--accent-soft)] p-2 text-[var(--accent-text)]"><SlidersHorizontal className="h-4 w-4" /></span>
            <div><div className="text-[10px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">LIVE COMPUTATION · LOCAL</div><h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">把参数变成可观察的结果</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">公式在浏览器本地实时计算；示例输入与边界均在模块内标注。</p></div>
          </div>
          <button type="button" onClick={() => setParams(DEFAULT_PARAMS)} className="inline-flex items-center gap-1.5 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"><RotateCcw className="h-3 w-3" /> 重置参数</button>
        </div>
        <div className="mt-4 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="选择计算预览">
          {LABS.map((lab) => <button key={lab.kind} role="tab" aria-selected={kind === lab.kind} type="button" onClick={() => setKind(lab.kind)} className={`shrink-0 rounded border px-2.5 py-1.5 text-[11px] transition-colors ${kind === lab.kind ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"}`}>{lab.label}</button>)}
        </div>
      </div>

      <div className="grid gap-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 className="text-sm font-semibold text-[var(--text-primary)]">{active.label}</h3><p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">{active.formula}</p></div>
          <span className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 text-[10px] text-[var(--text-muted)]">{active.note}</span>
        </div>
        <div role="tabpanel">
          {kind === "cosine" && <CosinePanel params={params} update={update} />}
          {kind === "gradient" && <GradientPanel params={params} update={update} />}
          {kind === "attention" && <AttentionPanel params={params} update={update} />}
          {kind === "rrf" && <RrfPanel params={params} update={update} />}
          {kind === "lora" && <LoraPanel params={params} update={update} />}
          {kind === "kv-cache" && <KvCachePanel params={params} update={update} />}
          {kind === "chunking" && <ChunkingPanel params={params} update={update} />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-3">
          <p className="max-w-2xl text-[10px] leading-relaxed text-[var(--text-muted)]">这是可复算的原理预览，不是模型调用或 GPU 性能测试。调整左侧/上方参数可直接查看公式输出变化。</p>
          <Link href={active.route} className="inline-flex items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-2 text-[11px] font-semibold text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]">打开完整实验室 <FlaskConical className="h-3.5 w-3.5" /><ArrowRight className="h-3 w-3" /></Link>
        </div>
      </div>
    </section>
  );
}
