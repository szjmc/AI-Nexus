"use client";

import { useMemo } from "react";
import {
  runTransformerForward,
  type TransformerConfig,
} from "@/lib/engines/transformer-engine";
import { runVectorLab } from "@/lib/engines/vector-engine";
import {
  DEFAULT_PROMPT_TEMPLATE,
  runRagPipeline,
  type RagConfig,
} from "@/lib/engines/rag-engine";
import { executeWorkflowGraph, type WfEdge, type WfNode } from "@/lib/engines/workflow-engine";
import { runFinetuneLab, type FinetuneConfig } from "@/lib/engines/finetune-engine";
import { runInferenceLab, type InferenceConfig } from "@/lib/engines/inference-engine";
import { generateDataset2D, MiniMLP } from "@/lib/engines/ml-engine";

const TRANSFORMER_CONFIG: TransformerConfig = {
  numHeads: 2,
  causalMask: true,
  posEncoding: "rope",
  temperature: 0.7,
  topK: 6,
  topP: 0.9,
  seed: 2025,
  tokenizer: "mini-bpe",
  samplingStrategy: "greedy",
};

const VECTOR_TEXTS = [
  "RAG 使用向量检索与重排召回企业知识",
  "Transformer 的自注意力与位置编码",
  "LoRA 低秩适配与显存优化",
  "Agent 工作流中的工具调用与审批",
  "向量数据库索引与余弦相似度",
];

const RAG_CONFIG: RagConfig = {
  chunkStrategy: "heading",
  chunkSize: 280,
  chunkOverlap: 40,
  embeddingModel: "bge-m3-sim",
  retrievalMode: "hybrid",
  hybridAlpha: 0.6,
  rrfK: 60,
  fusionMethod: "rrf",
  enableQueryRewrite: true,
  enableReranker: true,
  topK: 3,
  scoreThreshold: 0.15,
  promptTemplate: DEFAULT_PROMPT_TEMPLATE,
};

const WORKFLOW_NODES: WfNode[] = [
  { id: "start", position: { x: 0, y: 0 }, data: { nodeType: "start", label: "接收问题" } },
  { id: "agent", position: { x: 1, y: 0 }, data: { nodeType: "agent", label: "组织回答" } },
  { id: "end", position: { x: 2, y: 0 }, data: { nodeType: "end", label: "输出结果" } },
];
const WORKFLOW_EDGES: WfEdge[] = [
  { id: "e1", source: "start", target: "agent" },
  { id: "e2", source: "agent", target: "end" },
];

const FINETUNE_CONFIG: FinetuneConfig = {
  modelId: "qwen2.5-7b",
  method: "qlora",
  rank: 16,
  alpha: 32,
  dropout: 0.05,
  targetModules: ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
  batchSize: 2,
  seqLen: 2048,
  learningRate: 1e-4,
  epochs: 3,
  datasetSize: 10000,
  gradientAccumulationSteps: 4,
  gradientCheckpointing: true,
};

const INFERENCE_CONFIG: InferenceConfig = {
  modelId: "qwen2.5-7b",
  gpuId: "a100-80",
  gpuCount: 1,
  precision: "bf16",
  kvPrecision: "bf16",
  promptLen: 2048,
  outputLen: 512,
  batchSize: 4,
  blockSize: 16,
};

function MetricLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[11px]">
      <span className="truncate text-[var(--text-muted)]">{label}</span>
      <span className="shrink-0 font-mono tabular-nums text-[var(--text-primary)]">{value}</span>
    </div>
  );
}

function TransformerPreview() {
  const trace = useMemo(() => runTransformerForward("AI Nexus attention", TRANSFORMER_CONFIG), []);
  const weights = trace.heads[0]?.weights[trace.tokens.length - 1] ?? [];
  const maxWeight = Math.max(0.01, ...weights);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">LAST TOKEN ATTENTION</span>
        <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[var(--accent-text)]">softmax(QKᵀ / √d)</span>
      </div>
      <div className="space-y-1.5">
        {weights.slice(-4).map((weight, idx) => {
          const tokenIndex = weights.length - Math.min(4, weights.length) + idx;
          const token = trace.tokens[tokenIndex]?.text ?? `T${tokenIndex}`;
          return (
            <div key={`${token}-${idx}`} className="grid grid-cols-[52px_1fr_36px] items-center gap-2">
              <span className="truncate font-mono text-[11px] text-[var(--text-secondary)]">{token}</span>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                <div className="h-full rounded-full bg-[var(--chart-4)]" style={{ width: `${Math.max(2, (weight / maxWeight) * 100)}%` }} />
              </div>
              <span className="text-right font-mono text-[11px] tabular-nums text-[var(--text-muted)]">{weight.toFixed(2)}</span>
            </div>
          );
        })}
      </div>
      <MetricLine label="教学小模型 · 因果掩码已启用" value={`${trace.tokens.length} tokens`} />
    </div>
  );
}

function VectorPreview() {
  const result = useMemo(() => runVectorLab(VECTOR_TEXTS, "RAG 向量检索", "bge-m3-sim", 3, "cosine"), []);
  const ranked = [...result.points].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).slice(0, 3);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">QUERY → TOP 3</span>
        <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[var(--accent-text)]">cosine · {result.dim}d</span>
      </div>
      {ranked.map((point, idx) => (
        <div key={point.id} className="grid grid-cols-[22px_1fr_42px] items-center gap-2">
          <span className="font-mono text-[11px] text-[var(--text-muted)]">0{idx + 1}</span>
          <span className="truncate text-[11px] text-[var(--text-secondary)]">{point.text}</span>
          <span className="text-right font-mono text-[11px] tabular-nums text-[var(--text-primary)]">{point.cosine.toFixed(3)}</span>
        </div>
      ))}
      <MetricLine label="HNSW 贪心图搜索" value={`${result.hnsw.steps.length} steps`} />
    </div>
  );
}

function RagPreview() {
  const result = useMemo(() => {
    const document = `# 混合检索与 RRF\nDense 向量检索捕获语义相似内容；BM25 擅长命中专有名词、错误码与精确关键词。\n\n# 排名融合\nRRF 使用 score = Σ 1 / (k + rank) 融合多个检索通道，并可在后续接入 Reranker 重排。\n\n# 权限与引用\n检索前应用租户和 ACL 过滤；生成回答时保留片段来源与引用位置。`;
    return runRagPipeline(document, "如何融合向量检索和 BM25？", RAG_CONFIG);
  }, []);
  const visibleStages = result.stages.slice(0, 4);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">RETRIEVAL PIPELINE</span>
        <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[var(--accent-text)]">Hybrid + RRF</span>
      </div>
      <div className="flex items-center gap-1.5">
        {visibleStages.map((stage, idx) => (
          <div key={`${stage.stepIndex}-${stage.stage}`} className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="min-w-0 flex-1 truncate rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-1 text-center text-[11px] text-[var(--text-secondary)]" title={stage.stage}>{stage.stage}</span>
            {idx < visibleStages.length - 1 && <span className="font-mono text-[var(--text-muted)]">›</span>}
          </div>
        ))}
      </div>
      <MetricLine label="本地文档切片 / 最终上下文" value={`${result.chunks.length} / ${result.finalContext.length}`} />
    </div>
  );
}

function WorkflowPreview() {
  const result = useMemo(() => executeWorkflowGraph(WORKFLOW_NODES, WORKFLOW_EDGES, {
    query: "如何解释 RAG 混合检索？",
    context: [{ text: "Dense + BM25 由 RRF 融合。", chunkId: "C1" }],
  }), []);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">LOCAL WORKFLOW RUN</span>
        <span className={`rounded border px-1.5 py-0.5 font-mono ${result.status === "completed" ? "border-[var(--success)]/30 text-[var(--success)]" : result.status === "failed" ? "border-[var(--danger)]/30 text-[var(--danger)]" : "border-[var(--warning)]/30 text-[var(--warning)]"}`}>
          {result.status}
        </span>
      </div>
      <div className="grid items-center gap-1" style={{ gridTemplateColumns: `repeat(${Math.max(1, result.logs.length)}, minmax(0, 1fr))` }}>
        {result.logs.map((log, idx) => (
          <div key={`${log.nodeId}-${idx}`} className="relative min-w-0 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-2 text-center">
            <span className="block truncate text-[11px] text-[var(--text-secondary)]">{log.label}</span>
            {idx < result.logs.length - 1 && <span className="absolute -right-1.5 top-1/2 z-10 -translate-y-1/2 bg-[var(--bg-subtle)] px-0.5 font-mono text-[11px] text-[var(--accent-text)]">›</span>}
          </div>
        ))}
      </div>
      <MetricLine label="执行节点 · 输出模式" value={`${result.logs.length} · local`} />
    </div>
  );
}

function FinetunePreview() {
  const result = useMemo(() => runFinetuneLab(FINETUNE_CONFIG), []);
  const max = Math.max(...result.comparison.map((item) => item.totalGB));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">QLoRA VRAM ESTIMATE</span>
        <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[var(--accent-text)]">{result.model.name}</span>
      </div>
      {result.comparison.map((item) => (
        <div key={item.method} className="grid grid-cols-[42px_1fr_48px] items-center gap-2">
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">{item.method.toUpperCase()}</span>
          <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
            <div className={`h-full rounded-full ${item.method === "qlora" ? "bg-[var(--chart-2)]" : "bg-[var(--chart-4)]"}`} style={{ width: `${Math.max(4, (item.totalGB / max) * 100)}%` }} />
          </div>
          <span className="text-right font-mono text-[11px] tabular-nums text-[var(--text-primary)]">{item.totalGB} GB</span>
        </div>
      ))}
      <MetricLine label="可训练参数占比 · 估算非实测" value={`${result.active.trainableRatioPct}%`} />
    </div>
  );
}

function InferencePreview() {
  const result = useMemo(() => runInferenceLab(INFERENCE_CONFIG), []);
  const denominator = Math.max(1, result.availableVramGB);
  const weightsPct = Math.min(100, (result.weightsGB / denominator) * 100);
  const kvPct = Math.min(100 - weightsPct, (result.kvCacheGB / denominator) * 100);
  const activationPct = Math.min(100 - weightsPct - kvPct, (result.activationGB / denominator) * 100);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">MEMORY PLAN · BF16</span>
        <span className={`rounded border px-1.5 py-0.5 font-mono ${result.fitsInGpu ? "border-[var(--success)]/30 text-[var(--success)]" : "border-[var(--danger)]/30 text-[var(--danger)]"}`}>
          {result.fitsInGpu ? "FITS" : "OOM RISK"}
        </span>
      </div>
      <div className="flex h-3 overflow-hidden rounded-full bg-[var(--bg-canvas)]" aria-label="显存构成">
        <span className="bg-[var(--chart-4)]" style={{ width: `${weightsPct}%` }} title={`权重 ${result.weightsGB} GB`} />
        <span className="bg-[var(--chart-3)]" style={{ width: `${kvPct}%` }} title={`KV Cache ${result.kvCacheGB} GB`} />
        <span className="bg-[var(--chart-2)]" style={{ width: `${activationPct}%` }} title={`激活 ${result.activationGB} GB`} />
      </div>
      <div className="grid grid-cols-3 gap-2 text-[11px] text-[var(--text-muted)]">
        <span>Weights {result.weightsGB}G</span>
        <span>KV {result.kvCacheGB}G</span>
        <span>GPU {result.availableVramGB}G</span>
      </div>
      <MetricLine label="PagedAttention block 内部浪费估算" value={`${result.pagedWastePct}%`} />
    </div>
  );
}

function MachineLearningPreview() {
  const preview = useMemo(() => {
    const points = generateDataset2D("circle", 36, 0.1);
    const model = new MiniMLP([6, 4], "tanh");
    let metrics = { trainLoss: 0, valLoss: 0, acc: 0 };
    for (let epoch = 0; epoch < 45; epoch++) metrics = model.trainEpoch(points, 0.34, 0.002);
    const cells = Array.from({ length: 14 * 9 }, (_, index) => {
      const col = index % 14;
      const row = Math.floor(index / 14);
      const x = (col / 13) * 2.2 - 1.1;
      const y = 1.1 - (row / 8) * 2.2;
      return { col, row, prob: model.forward([x, y]).prob };
    });
    return { points, cells, metrics };
  }, []);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-mono text-[var(--text-muted)]">MLP DECISION FIELD</span>
        <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[var(--accent-text)]">45 real backprop steps</span>
      </div>
      <svg viewBox="0 0 280 150" className="h-[116px] w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)]" role="img" aria-label="教学 MLP 的二维决策边界">
        {preview.cells.map(({ col, row, prob }) => (
          <rect key={`${col}-${row}`} x={col * 20} y={row * 16} width="20" height="16" fill={prob >= 0.5 ? "var(--chart-4)" : "var(--chart-2)"} opacity={(0.1 + Math.abs(prob - 0.5) * 0.34).toFixed(4)} />
        ))}
        {preview.points.map((point, index) => (
          <circle key={index} cx={(point.x + 1.1) / 2.2 * 280} cy={(1.1 - point.y) / 2.2 * 144 + 3} r="2.6" fill={point.label === 0 ? "var(--chart-4)" : "var(--chart-2)"} stroke="var(--bg-canvas)" strokeWidth="1" />
        ))}
      </svg>
      <MetricLine label="训练损失 · 训练集准确率" value={`${preview.metrics.trainLoss.toFixed(3)} · ${preview.metrics.acc}%`} />
      <p className="text-[11px] text-[var(--text-muted)]">36 个可复现样本 · 本地教学 MLP</p>
    </div>
  );
}

export function LabPreview({ slug }: { slug: string }) {
  return (
    <div className="min-h-[132px] rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5">
      {slug === "transformer" && <TransformerPreview />}
      {slug === "vector" && <VectorPreview />}
      {slug === "rag" && <RagPreview />}
      {slug === "workflow" && <WorkflowPreview />}
      {slug === "finetune" && <FinetunePreview />}
      {slug === "inference" && <InferencePreview />}
      {slug === "ml" && <MachineLearningPreview />}
    </div>
  );
}
