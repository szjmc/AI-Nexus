"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Braces,
  ChevronLeft,
  ChevronRight,
  Info,
  Pause,
  Play,
  RotateCcw,
  Save,
  Download,
  StepForward,
} from "lucide-react";
import {
  createInitialTransformerWeights,
  runTransformerForward,
  type ActivationKind,
  type Matrix,
  type SamplingCandidate,
  type TransformerConfig,
  type TransformerWeights,
  type TokenizerKind,
} from "@/lib/engines/transformer-engine";
import { useApp } from "@/components/providers";
import { useMounted } from "@/lib/use-mounted";
import { useExperimentRunRestore, type ExperimentRunRecord } from "@/lib/use-experiment-run-restore";

const STAGES = [
  { id: 0, label: "Tokenizer" },
  { id: 1, label: "Embedding" },
  { id: 2, label: "Q / K / V" },
  { id: 3, label: "Attention" },
  { id: 4, label: "Transformer Block" },
  { id: 5, label: "Autoregressive Decode" },
] as const;

const PRESETS = [
  "Transformer 自注意力机制",
  "Attention is all you need",
  "RAG 混合检索与 RRF",
  "vLLM PagedAttention KV Cache",
];

const DEFAULT_CONFIG: TransformerConfig = {
  numHeads: 2,
  causalMask: true,
  posEncoding: "rope",
  temperature: 0.7,
  topK: 6,
  topP: 0.9,
  seed: 2025,
  tokenizer: "mini-bpe",
  activation: "silu",
  samplingStrategy: "sample",
  block: { attention: true, residual: true, layerNorm: true, ffn: true },
};

type QkvKey = "W_Q" | "W_K" | "W_V";
type AttentionView = "dot" | "scaled" | "softmax" | "output";

interface DecodeStep {
  index: number;
  inputText: string;
  token: SamplingCandidate;
  greedy: SamplingCandidate;
  candidates: SamplingCandidate[];
}

function isSamplingCandidate(value: unknown): value is SamplingCandidate {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate.token === "string" && typeof candidate.id === "number"
    && typeof candidate.logit === "number" && typeof candidate.scaledLogit === "number"
    && typeof candidate.baseProb === "number" && typeof candidate.filteredProb === "number"
    && typeof candidate.kept === "boolean";
}

function isDecodeStep(value: unknown): value is DecodeStep {
  if (typeof value !== "object" || value === null) return false;
  const step = value as Record<string, unknown>;
  return typeof step.index === "number" && typeof step.inputText === "string"
    && isSamplingCandidate(step.token) && isSamplingCandidate(step.greedy)
    && Array.isArray(step.candidates) && step.candidates.every(isSamplingCandidate);
}

function isTransformerWeights(value: unknown): value is TransformerWeights {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  const keys: (keyof TransformerWeights)[] = ["W_Q", "W_K", "W_V", "W_O", "W_gate", "W_up", "W_down"];
  return keys.every((key) => Array.isArray(record[key]) && (record[key] as unknown[]).every((row) => Array.isArray(row) && row.every((cell) => typeof cell === "number" && Number.isFinite(cell))));
}

function weightsMatchTemplate(value: unknown, template: TransformerWeights): value is TransformerWeights {
  if (!isTransformerWeights(value)) return false;
  const keys: (keyof TransformerWeights)[] = ["W_Q", "W_K", "W_V", "W_O", "W_gate", "W_up", "W_down"];
  return keys.every((key) => value[key].length === template[key].length && value[key].every((row, index) => row.length === template[key][index]?.length));
}

function matrixShape(rows: Matrix) {
  return `[${rows.length}, ${rows[0]?.length ?? 0}]`;
}

function MatrixTable({
  title,
  rows,
  rowLabels,
  colPrefix = "d",
  maxHeight = "max-h-[260px]",
}: {
  title: string;
  rows: Matrix;
  rowLabels?: string[];
  colPrefix?: string;
  maxHeight?: string;
}) {
  const columns = rows[0]?.length ?? 0;
  return (
    <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-[11px]">
        <span className="font-semibold text-[var(--foreground)]">{title}</span>
        <span className="font-mono text-[var(--muted-foreground)]">shape {matrixShape(rows)}</span>
      </div>
      <div className={`overflow-auto ${maxHeight}`}>
        {rows.length === 0 ? (
          <p className="p-5 text-center text-xs text-[var(--muted-foreground)]">暂无 Token，输入文本后会生成矩阵。</p>
        ) : (
          <table className="w-full text-right font-mono text-[11px] tabular-nums">
            <thead className="sticky top-0 bg-[var(--surface-secondary)] text-[10px] text-[var(--muted-foreground)]">
              <tr>
                <th className="px-2 py-1.5 text-left">Token</th>
                {Array.from({ length: columns }, (_, column) => <th key={column} className="px-1.5 py-1.5">{colPrefix}{column}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  <td className="whitespace-nowrap px-2 py-1.5 text-left font-sans text-[var(--text-secondary)]">{rowLabels?.[rowIndex] ?? `#${rowIndex}`}</td>
                  {row.map((value, columnIndex) => {
                    const strength = Math.min(58, Math.abs(value) * 48 + 4);
                    const color = value >= 0 ? "var(--accent)" : "var(--chart-4)";
                    return (
                      <td
                        key={columnIndex}
                        title={`${rowIndex}, ${columnIndex}: ${value.toFixed(5)}`}
                        className="px-1.5 py-1.5"
                        style={{ backgroundColor: `color-mix(in srgb, ${color} ${strength}%, transparent)` }}
                      >
                        {value.toFixed(2)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

function MatrixEditor({
  title,
  rows,
  onChange,
}: {
  title: string;
  rows: Matrix;
  onChange: (row: number, column: number, value: number) => void;
}) {
  const columns = rows[0]?.length ?? 0;
  return (
    <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-[11px]">
        <span className="font-semibold">{title} · 可编辑教学权重</span>
        <span className="font-mono text-[var(--muted-foreground)]">{matrixShape(rows)}</span>
      </div>
      <div className="max-h-[360px] overflow-auto p-2">
        <table className="w-full border-separate border-spacing-1 font-mono text-[10px]">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <th className="w-7 text-right font-normal text-[var(--muted-foreground)]">{rowIndex}</th>
                {row.map((value, columnIndex) => (
                  <td key={columnIndex}>
                    <input
                      aria-label={`${title} 第 ${rowIndex + 1} 行第 ${columnIndex + 1} 列`}
                      type="number"
                      step="0.1"
                      value={value}
                      onChange={(event) => {
                        const nextValue = Number(event.target.value);
                        if (Number.isFinite(nextValue)) onChange(rowIndex, columnIndex, nextValue);
                      }}
                      className="w-[58px] rounded border border-[var(--border)] bg-[var(--background)] px-1 py-1 text-right text-[var(--foreground)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td /><td colSpan={columns} className="pt-1 text-right text-[9px] text-[var(--muted-foreground)]">编辑任意单元格将重新执行 XWq / XWk / XWv 和 Attention。</td></tr></tfoot>
        </table>
      </div>
    </div>
  );
}

function EmbeddingProjection({ tokens, vectors }: { tokens: { text: string }[]; vectors: Matrix }) {
  if (vectors.length === 0) return <div className="flex h-52 items-center justify-center text-xs text-[var(--muted-foreground)]">输入文本后显示投影。</div>;
  const xs = vectors.map((vector) => vector[0] ?? 0);
  const ys = vectors.map((vector) => vector[1] ?? 0);
  const minX = Math.min(...xs), maxX = Math.max(...xs, minX + 1e-5);
  const minY = Math.min(...ys), maxY = Math.max(...ys, minY + 1e-5);
  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-semibold">Embedding 二维投影</span>
        <span className="text-[var(--muted-foreground)]">原始维度 d0 / d1（非 PCA）</span>
      </div>
      <svg viewBox="0 0 520 190" className="h-[190px] w-full" role="img" aria-label="Token embedding 的前两维投影">
        <line x1="30" y1="160" x2="500" y2="160" stroke="var(--border-strong)" />
        <line x1="30" y1="15" x2="30" y2="160" stroke="var(--border-strong)" />
        {vectors.map((vector, index) => {
          const x = 42 + ((vector[0] - minX) / (maxX - minX)) * 440;
          const y = 150 - ((vector[1] - minY) / (maxY - minY)) * 125;
          return (
            <g key={index}>
              <circle cx={x} cy={y} r="5" fill="var(--accent)" fillOpacity="0.76" stroke="var(--background)" strokeWidth="1.5" />
              <text x={x} y={y - 8} textAnchor="middle" fontSize="9" fill="var(--text-secondary)">{tokens[index]?.text}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Heatmap({
  rows,
  tokens,
  maskedScores,
  showWeights,
}: {
  rows: Matrix;
  tokens: { text: string }[];
  maskedScores?: (number | null)[][];
  showWeights: boolean;
}) {
  if (rows.length === 0) return <p className="py-8 text-center text-xs text-[var(--muted-foreground)]">输入 Token 后计算 Attention。</p>;
  return (
    <div className="max-h-[430px] overflow-auto">
      <table className="min-w-full border-separate border-spacing-1 text-center font-mono text-[10px] tabular-nums">
        <thead className="sticky top-0 bg-[var(--background)]">
          <tr>
            <th className="p-1 text-left font-sans text-[var(--muted-foreground)]">Q \ K</th>
            {tokens.map((token, index) => <th key={index} className="min-w-[48px] p-1 font-sans font-medium">{token.text}</th>)}
            {showWeights && <th className="p-1 text-[var(--muted-foreground)]">Σ</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, queryIndex) => (
            <tr key={queryIndex}>
              <th className="whitespace-nowrap px-1 text-left font-sans font-medium">{tokens[queryIndex]?.text}</th>
              {row.map((value, keyIndex) => {
                const isMasked = maskedScores?.[queryIndex]?.[keyIndex] === null;
                const strength = Math.min(86, Math.max(5, Math.abs(value) * (showWeights ? 100 : 14)));
                const color = value >= 0 ? "var(--accent)" : "var(--chart-4)";
                return (
                  <td
                    key={keyIndex}
                    title={isMasked ? "Causal mask: -∞" : `${tokens[queryIndex]?.text} → ${tokens[keyIndex]?.text}: ${value.toFixed(5)}`}
                    className="rounded-sm px-2 py-2"
                    style={{
                      backgroundColor: isMasked ? "var(--surface-secondary)" : `color-mix(in srgb, ${color} ${strength}%, var(--surface))`,
                      color: isMasked ? "var(--muted-foreground)" : undefined,
                    }}
                  >
                    {isMasked ? "−∞" : value.toFixed(showWeights ? 2 : 3)}
                  </td>
                );
              })}
              {showWeights && <td className="px-1 text-[var(--success)]">{row.reduce((sum, value) => sum + value, 0).toFixed(2)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function TransformerLabPage() {
  const { setAssistantContext, askAssistant, toast } = useApp();
  const mounted = useMounted();
  const [text, setText] = useState(PRESETS[0]);
  const [config, setConfig] = useState<TransformerConfig>(DEFAULT_CONFIG);
  const [weights, setWeights] = useState<TransformerWeights>(() => createInitialTransformerWeights());
  const [activeStage, setActiveStage] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [maxNewTokens, setMaxNewTokens] = useState(4);
  const [generation, setGeneration] = useState<DecodeStep[]>([]);
  const [selectedHead, setSelectedHead] = useState(0);
  const [matrixKey, setMatrixKey] = useState<QkvKey>("W_Q");
  const [attentionView, setAttentionView] = useState<AttentionView>("softmax");
  const [saving, setSaving] = useState(false);
  const [learningNote, setLearningNote] = useState("");
  const [log, setLog] = useState<string[]>(["工作台就绪：输入文本后，矩阵与注意力分布会在浏览器本地重新计算。"]);

  const generatedText = generation.map((step) => step.token.token).join(/^[\u4e00-\u9fff]/u.test(text) ? "" : " ");
  const currentText = generatedText ? `${text}${/^[\u4e00-\u9fff]/u.test(text) ? "" : " "}${generatedText}` : text;
  const trace = useMemo(() => runTransformerForward(currentText, { ...config, weights }), [currentText, config, weights]);
  const tokenLabels = trace.tokens.map((token) => token.text);
  const activeHead = trace.heads[Math.min(selectedHead, Math.max(0, trace.heads.length - 1))] ?? trace.heads[0];
  const selectedAttentionRows = useMemo(() => {
    if (!activeHead) return [];
    if (selectedHead === -1) return trace.avgAttention;
    if (attentionView === "dot") return activeHead.dotScores;
    if (attentionView === "scaled") return activeHead.scaledScores;
    if (attentionView === "output") return activeHead.output;
    return activeHead.weights;
  }, [activeHead, attentionView, selectedHead, trace.avgAttention]);

  const appendLog = useCallback((message: string) => {
    const time = new Date().toLocaleTimeString("zh-CN", { hour12: false });
    setLog((previous) => [`${time} · ${message}`, ...previous].slice(0, 24));
  }, []);

  const decodeOneToken = useCallback(() => {
    if (generation.length >= maxNewTokens) {
      setIsPlaying(false);
      return;
    }
    const token = config.samplingStrategy === "greedy" ? trace.greedyToken : trace.sampledToken;
    const step: DecodeStep = {
      index: generation.length + 1,
      inputText: currentText,
      token,
      greedy: trace.greedyToken,
      candidates: trace.candidates,
    };
    setGeneration((previous) => [...previous, step]);
    setActiveStage(0);
    appendLog(`Decode ${step.index}/${maxNewTokens}：${config.samplingStrategy === "greedy" ? "Greedy" : "Top-K / Top-P"} 选择 ${token.token}（p=${(token.filteredProb * 100).toFixed(1)}%）`);
  }, [appendLog, config.samplingStrategy, currentText, generation.length, maxNewTokens, trace]);

  useEffect(() => {
    setAssistantContext({
      type: "lab",
      slug: "transformer",
      title: "Transformer 交互实验室",
      snippet: `输入=${currentText.slice(0, 120)}, heads=${config.numHeads}, causal=${config.causalMask}, position=${config.posEncoding}, tokenizer=${config.tokenizer}, sampling=${config.samplingStrategy}`,
    });
  }, [currentText, config, setAssistantContext]);

  useEffect(() => {
    if (!isPlaying) return;
    const atLimit = generation.length >= maxNewTokens;
    const timer = window.setTimeout(() => {
      if (atLimit) {
        setIsPlaying(false);
      } else if (activeStage >= STAGES.length - 1) {
        decodeOneToken();
      } else {
        setActiveStage((stage) => Math.min(STAGES.length - 1, stage + 1));
      }
    }, atLimit ? 0 : 620 / playbackSpeed);
    return () => window.clearTimeout(timer);
  }, [activeStage, decodeOneToken, generation.length, isPlaying, maxNewTokens, playbackSpeed]);

  function resetGeneration() {
    setIsPlaying(false);
    setGeneration([]);
    setActiveStage(0);
  }

  function updateText(nextText: string) {
    setText(nextText);
    resetGeneration();
  }

  function updateConfig(patch: Partial<TransformerConfig>) {
    setConfig((previous) => ({ ...previous, ...patch }));
    resetGeneration();
  }

  function updateBlock(key: keyof NonNullable<TransformerConfig["block"]>, value: boolean) {
    setConfig((previous) => ({
      ...previous,
      block: {
        attention: key === "attention" ? value : previous.block?.attention ?? true,
        residual: key === "residual" ? value : previous.block?.residual ?? true,
        layerNorm: key === "layerNorm" ? value : previous.block?.layerNorm ?? true,
        ffn: key === "ffn" ? value : previous.block?.ffn ?? true,
      },
    }));
    resetGeneration();
  }

  function updateWeight(key: QkvKey, row: number, column: number, value: number) {
    setWeights((previous) => ({
      ...previous,
      [key]: previous[key].map((line, index) => index === row
        ? line.map((cell, colIndex) => colIndex === column ? value : cell)
        : line),
    }));
    resetGeneration();
  }

  function advanceOneStep() {
    setIsPlaying(false);
    if (activeStage >= STAGES.length - 1) {
      decodeOneToken();
    } else {
      const next = activeStage + 1;
      setActiveStage(next);
      appendLog(`检查 ${STAGES[next].label}：展示由当前输入与权重计算出的中间张量。`);
    }
  }

  function resetLab() {
    setIsPlaying(false);
    setText(PRESETS[0]);
    setConfig(DEFAULT_CONFIG);
    setWeights(createInitialTransformerWeights());
    setGeneration([]);
    setActiveStage(0);
    setSelectedHead(0);
    setMatrixKey("W_Q");
    setAttentionView("softmax");
    setLearningNote("");
    setLog(["已重置为确定性教学参数。"]);
  }

  async function saveRun() {
    setSaving(true);
    try {
      const response = await fetch("/api/experiments/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          experimentSlug: "transformer",
          title: `Transformer · "${text.slice(0, 16)}" (${config.numHeads}H, T=${config.temperature})`,
          mode: "educational_tiny_model",
          inputJson: { text, generatedTokens: generation.map((item) => item.token.token), generation, learningNote },
          configJson: { ...config, weights, maxNewTokens, playbackSpeed },
          outputJson: { sampled: trace.sampledToken, greedy: trace.greedyToken, tokens: trace.tokens.length },
          metricsJson: { durationMs: trace.durationMs, seqLen: trace.tokens.length, dHead: trace.dHead },
          durationMs: Math.max(1, Math.round(trace.durationMs)),
          relatedNodeSlug: "transformer",
        }),
      });
      if (response.ok) toast("实验记录已保存", "success");
      else toast("保存实验失败，请确认服务可用", "error");
    } catch {
      toast("保存实验失败，请检查网络连接", "error");
    } finally {
      setSaving(false);
    }
  }

  function exportRun() {
    const payload = {
      experiment: "transformer",
      exportedAt: new Date().toISOString(),
      input: { text, generatedText, generation },
      config: { ...config, weights, maxNewTokens, playbackSpeed },
      result: { tokens: trace.tokens, heads: trace.heads, block: trace.block, greedyToken: trace.greedyToken, sampledToken: trace.sampledToken, durationMs: trace.durationMs },
      note: learningNote,
      simulationNote: "本地教学矩阵计算；生成 Token 不代表预训练 LLM 输出。",
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ai-nexus-transformer-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const applySavedRun = useCallback((run: ExperimentRunRecord) => {
    const saved = run.configJson;
    const input = run.inputJson;
    const baseText = typeof input.text === "string" ? input.text : PRESETS[0];
    const numberValue = (key: string, fallback: number, min: number, max: number) => {
      const value = saved[key];
      return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    };
    const tokenizer = saved.tokenizer === "character" || saved.tokenizer === "mini-bpe" ? saved.tokenizer : DEFAULT_CONFIG.tokenizer;
    const activation = saved.activation === "relu" || saved.activation === "gelu" || saved.activation === "silu" ? saved.activation : DEFAULT_CONFIG.activation;
    const samplingStrategy = saved.samplingStrategy === "greedy" || saved.samplingStrategy === "sample" ? saved.samplingStrategy : DEFAULT_CONFIG.samplingStrategy;
    const restoredConfig: TransformerConfig = {
      ...DEFAULT_CONFIG,
      numHeads: saved.numHeads === 1 || saved.numHeads === 4 ? saved.numHeads : 2,
      causalMask: typeof saved.causalMask === "boolean" ? saved.causalMask : DEFAULT_CONFIG.causalMask,
      posEncoding: saved.posEncoding === "sinusoidal" ? "sinusoidal" : "rope",
      temperature: numberValue("temperature", DEFAULT_CONFIG.temperature, 0.1, 2),
      topK: Math.round(numberValue("topK", DEFAULT_CONFIG.topK, 1, 12)),
      topP: numberValue("topP", DEFAULT_CONFIG.topP, 0.1, 1),
      seed: Math.round(numberValue("seed", DEFAULT_CONFIG.seed ?? 2025, 0, 1_000_000)),
      tokenizer,
      activation,
      samplingStrategy,
      block: typeof saved.block === "object" && saved.block !== null
        ? { ...DEFAULT_CONFIG.block!, ...(saved.block as Partial<NonNullable<TransformerConfig["block"]>>) }
        : DEFAULT_CONFIG.block,
    };
    const initialWeights = createInitialTransformerWeights();
    const restoredWeights = weightsMatchTemplate(saved.weights, initialWeights) ? saved.weights : initialWeights;
    const maxTokens = Math.round(numberValue("maxNewTokens", 4, 1, 12));
    const savedGeneration = Array.isArray(input.generation) ? input.generation.filter(isDecodeStep).slice(0, maxTokens) : [];
    let restoredGeneration = savedGeneration;
    if (restoredGeneration.length === 0 && Array.isArray(input.generatedTokens)) {
      let currentText = baseText;
      const tokenStrings = input.generatedTokens.filter((token): token is string => typeof token === "string").slice(0, maxTokens);
      for (const tokenString of tokenStrings) {
        const stepTrace = runTransformerForward(currentText, { ...restoredConfig, weights: restoredWeights });
        const selected = stepTrace.candidates.find((candidate) => candidate.token === tokenString);
        if (!selected) break;
        restoredGeneration = [...restoredGeneration, { index: restoredGeneration.length + 1, inputText: currentText, token: selected, greedy: stepTrace.greedyToken, candidates: stepTrace.candidates }];
        currentText = `${currentText}${/^[\u4e00-\u9fff]/u.test(baseText) ? "" : " "}${selected.token}`;
      }
    }
    setIsPlaying(false);
    setText(baseText);
    setLearningNote(typeof input.learningNote === "string" ? input.learningNote.slice(0, 500) : "");
    setConfig(restoredConfig);
    setWeights(restoredWeights);
    setMaxNewTokens(maxTokens);
    setPlaybackSpeed(numberValue("playbackSpeed", 1, 0.5, 2));
    setGeneration(restoredGeneration);
    setActiveStage(restoredGeneration.length ? STAGES.length - 1 : 0);
    setSelectedHead(0);
    setMatrixKey("W_Q");
    setAttentionView("softmax");
    setLog([`已恢复实验记录：${run.title}。当前矩阵与概率基于已保存权重重新计算。`]);
  }, []);
  useExperimentRunRestore("transformer", applySavedRun);

  const runLabel = isPlaying ? "暂停" : generation.length >= maxNewTokens ? "已完成" : generation.length > 0 ? "继续解码" : "运行解码";
  const isEmpty = text.trim().length === 0;

  return (
    <div className="mx-auto max-w-[1760px] px-4 py-5 lg:px-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link><span>/</span>
            <Link href="/knowledge/transformer" className="hover:text-[var(--accent-text)]">Transformer 架构</Link>
            <span className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[9px] tracking-wide">LOCAL COMPUTE</span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Transformer 原理实验室</h1>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-[var(--text-secondary)]">可编辑 Q/K/V 权重，逐层检查矩阵与 Attention；所有数值由本地教学模型计算，生成结果不是预训练大模型输出。</p>
          <input aria-label="Transformer 学习备注" value={learningNote} onChange={(event) => setLearningNote(event.target.value)} maxLength={500} placeholder="学习备注（随实验记录保存）" className="mt-2 w-full max-w-xl rounded border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[10px]" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2 py-1.5 font-mono text-[9px] text-[var(--muted-foreground)]">{isPlaying ? "运行中" : generation.length >= maxNewTokens ? "已完成" : generation.length ? "已暂停" : "就绪"} · {generation.length}/{maxNewTokens} tokens</span>
          <label className="flex items-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[9px] text-[var(--text-secondary)]">速度 {playbackSpeed.toFixed(2)}×<input aria-label="Transformer 执行速度" type="range" min={0.5} max={2} step={0.25} value={playbackSpeed} onChange={(event) => setPlaybackSpeed(Number(event.target.value))} className="w-16 accent-[var(--accent)]" /></label>
          <button type="button" onClick={resetLab} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs hover:bg-[var(--surface-secondary)]"><RotateCcw className="h-3.5 w-3.5" />恢复默认参数</button>
          <button type="button" onClick={() => setIsPlaying((playing) => !playing)} disabled={generation.length >= maxNewTokens && !isPlaying} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-2 text-xs font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] disabled:opacity-50">
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}{runLabel}
          </button>
          <button type="button" onClick={advanceOneStep} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs hover:bg-[var(--surface-secondary)]"><StepForward className="h-3.5 w-3.5" />单步</button>
          <button type="button" onClick={exportRun} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs hover:border-[var(--accent)]"><Download className="h-3.5 w-3.5" />导出</button>
          <button type="button" onClick={saveRun} disabled={saving} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs hover:border-[var(--accent)] disabled:opacity-50"><Save className="h-3.5 w-3.5" />保存</button>
        </div>
      </header>

      <div className="mb-3 flex items-center gap-1 overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-1.5">
        {STAGES.map((stage, index) => (
          <button key={stage.id} type="button" aria-pressed={activeStage === stage.id} onClick={() => { setIsPlaying(false); setActiveStage(stage.id); }} className={`flex shrink-0 items-center gap-2 rounded px-3 py-2 text-xs transition-colors ${activeStage === stage.id ? "bg-[var(--accent)] text-[var(--accent-foreground)]" : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"}`}>
            <span className="font-mono text-[10px]">0{index + 1}</span>{stage.label}
          </button>
        ))}
        <span className="ml-auto hidden shrink-0 px-2 text-[10px] text-[var(--muted-foreground)] sm:inline">Stage {activeStage + 1}/{STAGES.length} · decode {generation.length}/{maxNewTokens}</span>
      </div>

      <div className="grid gap-3 xl:grid-cols-[280px_minmax(420px,1fr)_300px]">
        <aside className="space-y-3 rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs">
          <div>
            <label htmlFor="transformer-input" className="mb-1.5 block font-semibold">Prompt</label>
            <textarea id="transformer-input" rows={4} value={text} onChange={(event) => updateText(event.target.value)} placeholder="输入中英文文本…" className="w-full resize-y rounded border border-[var(--border)] bg-[var(--background)] p-2.5 text-xs leading-relaxed focus:border-[var(--accent)] focus:outline-none" />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {PRESETS.map((preset) => <button key={preset} type="button" onClick={() => updateText(preset)} className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-1.5 py-1 text-[9px] text-[var(--text-secondary)] hover:border-[var(--accent)]">{preset.slice(0, 12)}</button>)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="mb-1 block text-[10px] text-[var(--muted-foreground)]">Tokenizer（教学）</span>
              <select value={config.tokenizer} onChange={(event) => updateConfig({ tokenizer: event.target.value as TokenizerKind })} className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px]">
                <option value="mini-bpe">Mini-BPE</option><option value="character">字符级</option>
              </select>
            </label>
            <label className="block"><span className="mb-1 block text-[10px] text-[var(--muted-foreground)]">Head 数量</span>
              <select value={config.numHeads} onChange={(event) => { updateConfig({ numHeads: Number(event.target.value) as 1 | 2 | 4 }); setSelectedHead(0); }} className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 font-mono text-[10px]">
                <option value={1}>1 · dₖ=8</option><option value={2}>2 · dₖ=4</option><option value={4}>4 · dₖ=2</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block"><span className="mb-1 block text-[10px] text-[var(--muted-foreground)]">位置编码</span>
              <select value={config.posEncoding} onChange={(event) => updateConfig({ posEncoding: event.target.value as TransformerConfig["posEncoding"] })} className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px]">
                <option value="rope">RoPE</option><option value="sinusoidal">正弦绝对编码</option>
              </select>
            </label>
            <label className="block"><span className="mb-1 block text-[10px] text-[var(--muted-foreground)]">FFN 激活</span>
              <select value={config.activation} onChange={(event) => updateConfig({ activation: event.target.value as ActivationKind })} className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px]">
                <option value="silu">SiLU / SwiGLU</option><option value="relu">ReLU</option><option value="gelu">GELU</option>
              </select>
            </label>
          </div>

          <label className="flex cursor-pointer items-center justify-between rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2.5 py-2">
            <span>Causal Mask</span><input type="checkbox" checked={config.causalMask} onChange={(event) => updateConfig({ causalMask: event.target.checked })} />
          </label>

          <div className="space-y-3 border-t border-[var(--border)] pt-3">
            <ParameterSlider label="Temperature" value={config.temperature} display={config.temperature.toFixed(2)} min={0.1} max={2} step={0.05} onChange={(value) => updateConfig({ temperature: value })} />
            <ParameterSlider label="Top-K" value={config.topK} display={`${config.topK}`} min={1} max={12} step={1} onChange={(value) => updateConfig({ topK: value })} />
            <ParameterSlider label="Top-P" value={config.topP} display={config.topP.toFixed(2)} min={0.1} max={1} step={0.05} onChange={(value) => updateConfig({ topP: value })} />
            <ParameterSlider label="最大新 Token" value={maxNewTokens} display={`${maxNewTokens}`} min={1} max={8} step={1} onChange={(value) => { setMaxNewTokens(value); resetGeneration(); }} />
            <label className="block"><span className="mb-1 block text-[10px] text-[var(--muted-foreground)]">采样策略</span>
              <select value={config.samplingStrategy} onChange={(event) => updateConfig({ samplingStrategy: event.target.value as TransformerConfig["samplingStrategy"] })} className="w-full rounded border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-[10px]">
                <option value="sample">Top-K / Top-P 随机采样（固定 Seed）</option><option value="greedy">Greedy</option>
              </select>
            </label>
            <button type="button" onClick={() => updateConfig({ seed: Math.floor(Math.random() * 100000) })} className="w-full rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2 py-1.5 text-left font-mono text-[10px] hover:border-[var(--accent)]">重新抽样种子 · seed={config.seed}</button>
          </div>

          <div className="border-t border-[var(--border)] pt-3">
            <div className="mb-2 flex items-center gap-1.5 font-semibold"><Braces className="h-3.5 w-3.5 text-[var(--accent)]" />Block 结构开关</div>
            <div className="space-y-1.5">
              {([
                ["attention", "Multi-Head Attention"],
                ["residual", "Residual Connection"],
                ["layerNorm", "RMSNorm"],
                ["ffn", "SwiGLU FFN"],
              ] as const).map(([key, label]) => (
                <label key={key} className="flex cursor-pointer items-center justify-between text-[10px] text-[var(--text-secondary)]"><span>{label}</span><input type="checkbox" checked={Boolean(config.block?.[key])} onChange={(event) => updateBlock(key, event.target.checked)} /></label>
              ))}
            </div>
          </div>
        </aside>

        <main className="min-w-0 space-y-3">
          {isEmpty && <div className="rounded-md border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-xs text-[var(--muted-foreground)]">Prompt 为空；模型使用一个教学空输入占位向量展示结构，请输入文本以观察分词和上下文相关计算。</div>}
          {trace.tokenization.truncated && <div className="rounded-md border border-[var(--warning)] bg-[var(--warning-soft)] p-3 text-xs text-[var(--warning)]">输入被教学模型限制为前 {trace.tokenization.maxTokens} 个 Token（共 {trace.tokenization.totalTokens} 个），尾部未参与计算。</div>}
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
            {activeStage === 0 && (
              <div className="space-y-3">
                <SectionHeading title="Tokenizer · 文本 → Token ID" description={trace.tokenization.note} metric={`${trace.tokenization.totalTokens} tokens · ${trace.tokenization.maxTokens} 最大序列`} />
                <div className="flex flex-wrap gap-2">
                  {trace.tokens.map((token) => <div key={`${token.index}-${token.id}`} className="min-w-[70px] rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2.5 py-2 text-center">
                    <div className="font-mono text-[9px] text-[var(--muted-foreground)]">pos {token.index}</div>
                    <div className="my-1 text-sm font-semibold">{token.text}</div>
                    <div className="font-mono text-[10px] text-[var(--accent-text)]">ID {token.id}</div>
                  </div>)}
                </div>
                <div className="flex items-start gap-2 rounded border border-[var(--border)] bg-[var(--surface-secondary)] p-2.5 text-[10px] leading-relaxed text-[var(--text-secondary)]"><Info className="mt-0.5 h-3 w-3 shrink-0 text-[var(--accent)]" />切换左侧 Tokenizer，实际 token 序列、Embedding 和后续矩阵随之重算。当前实现是标注过的教学分词器，不伪装成 GPT、Qwen 或 BGE 官方词表。</div>
              </div>
            )}

            {activeStage === 1 && (
              <div className="space-y-3">
                <SectionHeading title="Token Embedding 与位置编码" description={`向量维度 d_model=${trace.dModel}；位置方式：${config.posEncoding === "rope" ? "RoPE 施加于 Q/K" : "绝对正弦位置编码加到 Embedding"}`} metric={`${trace.tokens.length} × ${trace.dModel}`} />
                <div className="grid gap-3 2xl:grid-cols-2">
                  <MatrixTable title="Embedding E" rows={trace.embeddings} rowLabels={tokenLabels} />
                  <MatrixTable title={config.posEncoding === "rope" ? "RoPE cos/sin 位置基底" : "X = E + 0.5 × PE"} rows={config.posEncoding === "rope" ? trace.posEncodings : trace.encodedInput} rowLabels={tokenLabels} />
                  <MatrixTable title="输入矩阵 X" rows={trace.encodedInput} rowLabels={tokenLabels} />
                  <EmbeddingProjection tokens={trace.tokens} vectors={trace.embeddings} />
                </div>
              </div>
            )}

            {activeStage === 2 && (
              <div className="space-y-3">
                <SectionHeading title="Q / K / V · 可编辑权重的矩阵乘法" description="X、Wq/Wk/Wv 与输出均来自当前输入和可编辑权重；改动任何单元格会立即重算。" metric={`X ${matrixShape(trace.encodedInput)} × W ${matrixShape(weights[matrixKey])}`} />
                <div className="flex flex-wrap gap-1.5">
                  {(["W_Q", "W_K", "W_V"] as QkvKey[]).map((key) => <button key={key} type="button" onClick={() => setMatrixKey(key)} className={`rounded border px-2.5 py-1.5 font-mono text-[11px] ${matrixKey === key ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border)] bg-[var(--surface-secondary)]"}`}>{key}</button>)}
                </div>
                <div className="grid gap-3 2xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.9fr)]">
                  <MatrixEditor title={matrixKey} rows={weights[matrixKey]} onChange={(row, column, value) => updateWeight(matrixKey, row, column, value)} />
                  <div className="space-y-3">
                    <MatrixTable title="输入 X" rows={trace.encodedInput} rowLabels={tokenLabels} />
                    <MatrixTable title={`输出 ${matrixKey === "W_Q" ? "Q" : matrixKey === "W_K" ? "K" : "V"}`} rows={matrixKey === "W_Q" ? trace.Q_full : matrixKey === "W_K" ? trace.K_full : trace.V_full} rowLabels={tokenLabels} colPrefix="d" />
                  </div>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] p-3 font-mono text-[11px]">
                  <div className="font-semibold text-[var(--foreground)]">真实维度与计算</div>
                  <div className="mt-1 text-[var(--text-secondary)]">X ∈ R<sup>{trace.tokens.length}×{trace.dModel}</sup> · W ∈ R<sup>{trace.dModel}×{trace.dModel}</sup> · {matrixKey === "W_Q" ? "Q" : matrixKey === "W_K" ? "K" : "V"} = XW</div>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {[["Q", trace.Q_full], ["K", trace.K_full], ["V", trace.V_full]].map(([label, matrix]) => <div key={String(label)} className="rounded border border-[var(--border)] bg-[var(--surface)] p-2"><div className="text-[var(--muted-foreground)]">{label} shape</div><div className="mt-1 font-semibold">{matrixShape(matrix as Matrix)}</div></div>)}
                  </div>
                </div>
              </div>
            )}

            {activeStage === 3 && (
              <div className="space-y-3">
                <SectionHeading title="Scaled Dot-Product Attention" description="每一格均来自当前 Head 的 QKᵀ、缩放、Mask、Softmax 或加权 V 输出。" metric={`dₖ=${trace.dHead} · causal=${config.causalMask ? "on" : "off"}`} />
                <div className="flex flex-wrap items-center gap-1.5">
                  {trace.heads.map((head) => <button key={head.headIndex} type="button" onClick={() => setSelectedHead(head.headIndex)} className={`rounded border px-2.5 py-1 font-mono text-[10px] ${selectedHead === head.headIndex ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border)] bg-[var(--surface-secondary)]"}`}>Head {head.headIndex + 1}</button>)}
                  <button type="button" onClick={() => setSelectedHead(-1)} className={`rounded border px-2.5 py-1 text-[10px] ${selectedHead === -1 ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border)] bg-[var(--surface-secondary)]"}`}>Heads 平均</button>
                </div>
                <div className="flex flex-wrap gap-1.5 border-b border-[var(--border)] pb-2">
                  {([
                    ["dot", "QKᵀ"], ["scaled", "÷ √dₖ"], ["softmax", "Softmax + Mask"], ["output", "Attention × V"],
                  ] as [AttentionView, string][]).map(([view, label]) => <button key={view} type="button" onClick={() => setAttentionView(view)} className={`rounded px-2.5 py-1.5 text-[10px] ${attentionView === view ? "bg-[var(--foreground)] text-[var(--background)]" : "text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"}`}>{label}</button>)}
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                    <span className="font-semibold">{attentionView === "dot" ? "未缩放点积 QKᵀ" : attentionView === "scaled" ? `缩放分数 QKᵀ / √${trace.dHead}` : attentionView === "softmax" ? "Softmax 注意力权重" : "该 Head 的加权 Value 输出"}</span>
                    <span className="font-mono text-[var(--muted-foreground)]">{activeHead ? matrixShape(selectedHead === -1 ? trace.avgAttention : selectedAttentionRows) : "—"}</span>
                  </div>
                  <Heatmap rows={selectedAttentionRows} tokens={trace.tokens} maskedScores={activeHead?.maskedScores} showWeights={attentionView === "softmax" || selectedHead === -1} />
                </div>
                {activeHead && selectedHead !== -1 && <div className="grid gap-3 xl:grid-cols-3">
                  <MatrixTable title="Q Head" rows={activeHead.Q} rowLabels={tokenLabels} colPrefix="q" />
                  <MatrixTable title="K Head" rows={activeHead.K} rowLabels={tokenLabels} colPrefix="k" />
                  <MatrixTable title="V Head" rows={activeHead.V} rowLabels={tokenLabels} colPrefix="v" />
                </div>}
              </div>
            )}

            {activeStage === 4 && (
              <div className="space-y-3">
                <SectionHeading title="Multi-Head Attention 与 Transformer Block" description="各 Head 分别计算 → Concat → Wo 投影 → Residual → RMSNorm → FFN 激活 → Residual / Norm。" metric={`${trace.numHeads} heads · output ${matrixShape(trace.finalHidden)}`} />
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {trace.heads.map((head) => <MatrixTable key={head.headIndex} title={`Head ${head.headIndex + 1} · 输出`} rows={head.output} rowLabels={tokenLabels} colPrefix="d" />)}
                </div>
                <div className="grid gap-3 xl:grid-cols-2">
                  <MatrixTable title={`Concat Heads · ${matrixShape(trace.concatOutput)}`} rows={trace.concatOutput} rowLabels={tokenLabels} />
                  <MatrixTable title={`Wo 投影 / Attention 输出 · ${matrixShape(trace.attentionOutput)}`} rows={trace.attentionOutput} rowLabels={tokenLabels} />
                  <MatrixTable title="Residual 1 + RMSNorm 后" rows={trace.norm1Output} rowLabels={tokenLabels} />
                  <MatrixTable title={`${trace.activation?.toUpperCase()} FFN 隐层 (前 8 维)`} rows={trace.ffnHidden.map((row) => row.slice(0, 8))} rowLabels={tokenLabels} colPrefix="ff" />
                  <MatrixTable title="FFN 输出 / 第二次 Residual" rows={trace.ffnOutput} rowLabels={tokenLabels} />
                  <MatrixTable title="最终 Block 输出" rows={trace.finalHidden} rowLabels={tokenLabels} />
                </div>
                <div className="grid gap-2 sm:grid-cols-4">
                  {[
                    ["Attention", trace.block.attention], ["Residual", trace.block.residual], ["RMSNorm", trace.block.layerNorm], ["FFN", trace.block.ffn],
                  ].map(([label, enabled]) => <div key={String(label)} className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2.5 py-2 text-[10px]"><span className="text-[var(--muted-foreground)]">{label}</span><span className={`ml-2 font-semibold ${enabled ? "text-[var(--success)]" : "text-[var(--muted-foreground)]"}`}>{enabled ? "启用" : "关闭"}</span></div>)}
                </div>
              </div>
            )}

            {activeStage === 5 && (
              <div className="space-y-3">
                <SectionHeading title="自回归生成 · 每个 Token 都重新计算" description="教学 Decoder 不调用远程 LLM。单步执行会将选出的 Token 追加到上下文，再用更新后的序列重新计算 Prefill / Logits。" metric={`${generation.length}/${maxNewTokens} tokens`} />
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface-secondary)] p-3">
                  <div className="text-[10px] text-[var(--muted-foreground)]">当前输入序列（Prompt + 已生成内容）</div>
                  <div className="mt-1 break-words font-mono text-sm">{currentText || "（空 Prompt）"}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {generation.map((step) => <span key={step.index} className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"><span className="mr-1 font-mono text-[var(--muted-foreground)]">#{step.index}</span>{step.token.token}</span>)}
                    {!generation.length && <span className="text-[10px] text-[var(--muted-foreground)]">还没有生成 Token。点击「单步」或「运行解码」。</span>}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div><h3 className="text-xs font-semibold">下一 Token 的 Logits → Softmax → 采样</h3><p className="mt-0.5 text-[10px] text-[var(--muted-foreground)]">实际计算分布；Seed={config.seed} · 温度={config.temperature} · Top-K={config.topK} · Top-P={config.topP}</p></div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2 py-1 font-mono text-[10px]">Greedy: {trace.greedyToken.token} · 选择: {config.samplingStrategy === "greedy" ? trace.greedyToken.token : trace.sampledToken.token}</div>
                  </div>
                  <div className="space-y-1.5">
                    {trace.candidates.map((candidate) => {
                      const selected = candidate.token === (config.samplingStrategy === "greedy" ? trace.greedyToken.token : trace.sampledToken.token);
                      return <div key={candidate.token} className={`grid grid-cols-[70px_55px_minmax(80px,1fr)_62px] items-center gap-2 rounded px-2 py-1.5 text-[10px] ${selected ? "bg-[var(--accent-soft)]" : ""}`}>
                        <span className="font-semibold">{candidate.token}</span><span className="text-right font-mono text-[var(--muted-foreground)]">{candidate.logit.toFixed(2)}</span>
                        <span className="h-1.5 overflow-hidden rounded bg-[var(--surface-secondary)]"><span className="block h-full rounded bg-[var(--accent)]" style={{ width: `${Math.min(100, candidate.filteredProb * 100)}%` }} /></span>
                        <span className="text-right font-mono">{(candidate.filteredProb * 100).toFixed(1)}%</span>
                      </div>;
                    })}
                  </div>
                </div>
                {generation.length > 0 && <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <h3 className="mb-2 text-xs font-semibold">Decode 历史（每轮各自的候选分布）</h3>
                  <div className="space-y-2">
                    {generation.map((step) => <details key={step.index} className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] p-2">
                      <summary className="cursor-pointer text-[10px]">Step {step.index} · 输入 {step.inputText.length} 字符 · 生成 <strong>{step.token.token}</strong> · 概率 {(step.token.filteredProb * 100).toFixed(1)}%</summary>
                      <div className="mt-2 flex flex-wrap gap-1">{step.candidates.slice(0, 8).map((candidate) => <span key={candidate.token} className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 font-mono text-[9px]">{candidate.token}: {(candidate.filteredProb * 100).toFixed(1)}%</span>)}</div>
                    </details>)}
                  </div>
                </div>}
              </div>
            )}
          </section>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2 text-[10px] text-[var(--text-secondary)]">
            <span>当前 stage: <strong className="text-[var(--foreground)]">{STAGES[activeStage].label}</strong> · 最后一次前向耗时 {mounted ? trace.durationMs : "—"} ms · 数据在浏览器本地计算</span>
            <div className="flex gap-1"><button type="button" aria-label="上一个 Transformer 阶段" onClick={() => setActiveStage((stage) => Math.max(0, stage - 1))} className="rounded border border-[var(--border)] bg-[var(--surface)] p-1"><ChevronLeft className="h-3 w-3" /></button><button type="button" aria-label="下一个 Transformer 阶段" onClick={() => setActiveStage((stage) => Math.min(STAGES.length - 1, stage + 1))} className="rounded border border-[var(--border)] bg-[var(--surface)] p-1"><ChevronRight className="h-3 w-3" /></button></div>
          </div>
        </main>

        <aside className="space-y-3">
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <SectionHeading title="当前计算状态" metric="LOCAL" />
            <div className="mt-3 space-y-2 font-mono text-[10px]">
              {[
                ["d_model", trace.dModel], ["d_ff", trace.dFF], ["Head 数", trace.numHeads], ["d_head", trace.dHead], ["Token 数", trace.tokens.length], ["Tokenizer", config.tokenizer], ["Attention mask", config.causalMask ? "causal" : "bidirectional"], ["采样", config.samplingStrategy],
              ].map(([label, value]) => <div key={String(label)} className="flex justify-between gap-2 border-b border-[var(--border)] pb-1.5"><span className="text-[var(--muted-foreground)]">{label}</span><strong className="text-right">{String(value)}</strong></div>)}
            </div>
            <div className="mt-3 rounded border border-[var(--border)] bg-[var(--surface-secondary)] p-2.5">
              <div className="font-semibold">关键公式</div>
              <div className="mt-1 font-mono text-[10px] leading-6 text-[var(--text-secondary)]">Q = XWq<br />K = XWk<br />V = XWv<br />Attention = softmax(QKᵀ / √dₖ)V<br />W′ = W + Residual + FFN</div>
            </div>
          </section>
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-xs font-semibold">计算日志</h2><span className="font-mono text-[9px] text-[var(--muted-foreground)]">{log.length}</span></div>
            <ol className="max-h-[270px] space-y-2 overflow-auto">
              {log.map((entry, index) => <li key={`${entry}-${index}`} className="border-l-2 border-[var(--border-strong)] pl-2.5 text-[10px] leading-relaxed text-[var(--text-secondary)]">{entry}</li>)}
            </ol>
          </section>
          <section className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3.5">
            <h2 className="mb-2 text-xs font-semibold">实验与模型边界</h2>
            <p className="text-[10px] leading-relaxed text-[var(--text-secondary)]">当前使用固定初始化的 8 维教学模型和简化候选词表。矩阵乘法、Softmax、Mask 和分布采样是真实数值计算；词义与文本续写不代表真实 LLM 的语言能力。</p>
            <button type="button" onClick={() => askAssistant(`解释当前 Transformer 实验：heads=${config.numHeads}, causalMask=${config.causalMask}, tokenizer=${config.tokenizer}, temperature=${config.temperature}。当前模型为本地教学矩阵计算。`, "explain")} className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2.5 py-2 text-[10px] hover:border-[var(--accent)]"><Bot className="h-3.5 w-3.5 text-[var(--accent)]" />解释当前参数<ArrowRight className="h-3 w-3" /></button>
          </section>
        </aside>
      </div>
    </div>
  );
}

function ParameterSlider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[10px] text-[var(--text-secondary)]"><span>{label}</span><span className="font-mono text-[var(--accent-text)]">{display}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full" />
    </label>
  );
}

function SectionHeading({ title, description, metric }: { title: string; description?: string; metric?: string }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] pb-2.5">
      <div><h2 className="text-sm font-semibold tracking-tight">{title}</h2>{description && <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-[var(--muted-foreground)]">{description}</p>}</div>
      {metric && <span className="rounded border border-[var(--border)] bg-[var(--surface-secondary)] px-2 py-1 font-mono text-[9px] text-[var(--muted-foreground)]">{metric}</span>}
    </div>
  );
}
