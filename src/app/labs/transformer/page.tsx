"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Play, Save, ChevronLeft, ChevronRight, RefreshCw, Info, Bot } from "lucide-react";
import { runTransformerForward, type TransformerConfig } from "@/lib/engines/transformer-engine";
import { useApp } from "@/components/providers";

const STAGES = [
  { id: 0, label: "1. Tokenizer & IDs" },
  { id: 1, label: "2. Embedding & 位置编码" },
  { id: 2, label: "3. Q / K / V 矩阵" },
  { id: 3, label: "4. Attention 热力图" },
  { id: 4, label: "5. SwiGLU FFN" },
  { id: 5, label: "6. Logits & 采样输出" },
];

const PRESETS = [
  "Transformer 自注意力机制",
  "Attention is all you need",
  "RAG 混合检索与 RRF",
  "vLLM PagedAttention KV Cache",
];

function MatrixTable({ title, rows, rowLabels, colPrefix = "d" }: { title: string; rows: number[][]; rowLabels?: string[]; colPrefix?: string }) {
  const cols = rows[0]?.length ?? 0;
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
      <div className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-[var(--text-primary)]">{title}</span>
        <span className="font-mono text-[var(--text-muted)]">shape [{rows.length}, {cols}]</span>
      </div>
      <div className="overflow-x-auto max-h-[260px]">
        <table className="w-full text-right font-mono text-[11px] tabular-nums">
          <thead className="bg-[var(--bg-surface)]/50 text-[10px] text-[var(--text-muted)]">
            <tr>
              <th className="px-2 py-1 text-left">Token</th>
              {Array.from({ length: cols }, (_, j) => <th key={j} className="px-1.5 py-1">{colPrefix}{j}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="px-2 py-1 text-left font-sans text-[11px] font-medium text-[var(--text-primary)] whitespace-nowrap">{rowLabels?.[i] ?? `#${i}`}</td>
                {r.map((v, j) => (
                  <td
                    key={j}
                    className="px-1.5 py-1"
                    style={{
                      backgroundColor: v >= 0
                        ? `rgba(37, 99, 235, ${Math.min(0.28, Math.abs(v) * 0.22)})`
                        : `rgba(220, 38, 38, ${Math.min(0.26, Math.abs(v) * 0.22)})`,
                    }}
                  >
                    {v.toFixed(2)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function TransformerLabPage() {
  const { setAssistantContext, askAssistant, toast } = useApp();
  const [text, setText] = useState(PRESETS[0]);
  const [config, setConfig] = useState<TransformerConfig>({
    numHeads: 2,
    causalMask: true,
    posEncoding: "rope",
    temperature: 0.7,
    topK: 6,
    topP: 0.9,
    seed: 2025,
  });
  const [step, setStep] = useState(3); // Default open on Attention heatmap for instant visual delight!
  const [viewAll, setViewAll] = useState(false);
  const [selectedHead, setSelectedHead] = useState<number>(0);
  const [saving, setSaving] = useState(false);

  const trace = useMemo(() => runTransformerForward(text, config), [text, config]);

  useEffect(() => {
    setSelectedHead(0);
  }, [config.numHeads]);

  useEffect(() => {
    setAssistantContext({
      type: "lab",
      slug: "transformer",
      title: "Transformer 交互实验室",
      snippet: `输入="${text}", heads=${config.numHeads}, causalMask=${config.causalMask}, pos=${config.posEncoding}, T=${config.temperature}, TopK=${config.topK}, TopP=${config.topP}`,
    });
  }, [text, config, setAssistantContext]);

  const tokenLabels = trace.tokens.map((t) => t.text);
  const activeHead = trace.heads[Math.min(selectedHead, trace.heads.length - 1)] ?? trace.heads[0];
  const heatmapWeights = selectedHead === -1 ? trace.avgAttention : activeHead.weights;

  const saveRun = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/experiments/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          experimentSlug: "transformer",
          title: `Transformer · "${text.slice(0, 16)}" (${config.numHeads}H, T=${config.temperature})`,
          mode: "educational_tiny_model",
          inputJson: { text },
          configJson: config as unknown as Record<string, unknown>,
          outputJson: { sampled: trace.sampledToken, greedy: trace.greedyToken, tokens: trace.tokens.length },
          metricsJson: { durationMs: trace.durationMs, seqLen: trace.tokens.length, dHead: trace.dHead },
          durationMs: Math.max(1, Math.round(trace.durationMs)),
          relatedNodeSlug: "transformer",
        }),
      });
      if (res.ok) toast("实验记录已保存，并同步更新关联掌握度", "success");
      else toast("保存失败", "error");
    } finally {
      setSaving(false);
    }
  };

  const show = (id: number) => viewAll || step === id;

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-6 lg:px-6 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link>
            <span>/</span>
            <Link href="/knowledge/transformer" className="hover:text-[var(--accent-text)]">关联文档：Transformer 架构全景</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · TRANSFORMER</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.1 Transformer 交互式原理实验室</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <Info className="h-3.5 w-3.5 shrink-0" /> {trace.modelNote}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => askAssistant(`我在 Transformer 实验室把 Temperature 设为 ${config.temperature}、Causal Mask 设为 ${config.causalMask}，请解释对输出的影响`, "explain")}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs hover:border-[var(--accent)]"
          >
            <Bot className="h-3.5 w-3.5 text-[var(--accent)]" /> 解释当前参数
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={saveRun}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" /> 保存实验记录
          </button>
        </div>
      </div>

      {/* Main Layout: Parameter Sidebar + Calculation Canvas */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Parameter Controls */}
        <aside className="lg:col-span-3 space-y-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 h-fit">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[var(--text-primary)]">输入文本（最多 14 Token）</label>
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 text-xs focus:border-[var(--accent)] focus:outline-none"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {PRESETS.map((p) => (
                <button key={p} type="button" onClick={() => setText(p)} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)]">
                  {p.slice(0, 12)}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">Attention Heads</label>
              <select
                value={config.numHeads}
                onChange={(e) => setConfig({ ...config, numHeads: Number(e.target.value) as 1 | 2 | 4 })}
                className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs font-mono"
              >
                <option value={1}>1 Head (d_k=8)</option>
                <option value={2}>2 Heads (d_k=4)</option>
                <option value={4}>4 Heads (d_k=2)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">位置编码</label>
              <select
                value={config.posEncoding}
                onChange={(e) => setConfig({ ...config, posEncoding: e.target.value as "rope" | "sinusoidal" })}
                className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs"
              >
                <option value="rope">RoPE 旋转编码</option>
                <option value="sinusoidal">正弦绝对编码</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs cursor-pointer">
            <span className="font-medium text-[var(--text-primary)]">Causal Mask（因果掩码）</span>
            <input
              type="checkbox"
              checked={config.causalMask}
              onChange={(e) => setConfig({ ...config, causalMask: e.target.checked })}
              className="accent-[var(--accent)]"
            />
          </label>

          <div className="space-y-3 border-t border-[var(--border-default)] pt-3">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[var(--text-secondary)]">Temperature</span>
                <span className="font-mono font-semibold text-[var(--accent-text)]">{config.temperature.toFixed(2)}</span>
              </div>
              <input type="range" min={0.1} max={2.0} step={0.05} value={config.temperature} onChange={(e) => setConfig({ ...config, temperature: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[var(--text-secondary)]">Top-K</span>
                <span className="font-mono font-semibold text-[var(--accent-text)]">{config.topK}</span>
              </div>
              <input type="range" min={1} max={12} step={1} value={config.topK} onChange={(e) => setConfig({ ...config, topK: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[var(--text-secondary)]">Top-P (Nucleus)</span>
                <span className="font-mono font-semibold text-[var(--accent-text)]">{config.topP.toFixed(2)}</span>
              </div>
              <input type="range" min={0.1} max={1.0} step={0.05} value={config.topP} onChange={(e) => setConfig({ ...config, topP: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <button
              type="button"
              onClick={() => setConfig({ ...config, seed: Math.floor(Math.random() * 99999) })}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-1.5 text-xs hover:border-[var(--accent)]"
            >
              <RefreshCw className="h-3.5 w-3.5" /> 重新随机采样 (seed={config.seed})
            </button>
          </div>

          <div className="rounded-md bg-[var(--bg-canvas)] border border-[var(--border-default)] p-2.5 font-mono text-[11px] space-y-1">
            <div className="flex justify-between"><span className="text-[var(--text-muted)]">d_model</span><span>{trace.dModel}</span></div>
            <div className="flex justify-between"><span className="text-[var(--text-muted)]">d_head</span><span>{trace.dHead}</span></div>
            <div className="flex justify-between"><span className="text-[var(--text-muted)]">d_ff (SwiGLU)</span><span>{trace.dFF}</span></div>
            <div className="flex justify-between"><span className="text-[var(--text-muted)]">Seq Len (L)</span><span>{trace.tokens.length}</span></div>
            <div className="flex justify-between"><span className="text-[var(--text-muted)]">计算耗时</span><span>{trace.durationMs} ms</span></div>
          </div>
        </aside>

        {/* Execution & Visualization Area */}
        <div className="lg:col-span-9 space-y-4 min-w-0">
          {/* Step switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-2">
            <div className="flex flex-wrap gap-1">
              {STAGES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => { setViewAll(false); setStep(st.id); }}
                  className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    !viewAll && step === st.id
                      ? "bg-[var(--accent)] text-white"
                      : "bg-[var(--bg-canvas)] text-[var(--text-secondary)] border border-[var(--border-default)] hover:border-[var(--accent)]"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => { setViewAll(false); setStep((s) => Math.max(0, s - 1)); }} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1.5 hover:border-[var(--accent)]"><ChevronLeft className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => { setViewAll(false); setStep((s) => Math.min(STAGES.length - 1, s + 1)); }} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1.5 hover:border-[var(--accent)]"><ChevronRight className="h-3.5 w-3.5" /></button>
              <button
                type="button"
                onClick={() => setViewAll((v) => !v)}
                className={`inline-flex items-center gap-1 rounded border px-2.5 py-1.5 text-xs font-medium ${viewAll ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] bg-[var(--bg-canvas)]"}`}
              >
                <Play className="h-3 w-3" /> {viewAll ? "切回单步" : "展开全链路"}
              </button>
            </div>
          </div>

          {/* Stage 1: Tokens */}
          {show(0) && (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <h2 className="text-sm font-semibold mb-2">1. Tokenizer 切分与 Token ID 映射（BPE 教学演示）</h2>
              <div className="flex flex-wrap gap-2">
                {trace.tokens.map((t) => (
                  <div key={t.index} className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-center min-w-[66px]">
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">pos={t.index}</div>
                    <div className="my-0.5 text-sm font-semibold text-[var(--text-primary)]">{t.text}</div>
                    <div className="rounded bg-[var(--accent-soft)] px-1.5 py-0 font-mono text-[10.5px] text-[var(--accent-text)]">ID {t.id}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Stage 2: Embedding & PE */}
          {show(1) && (
            <div className="grid gap-3 xl:grid-cols-2">
              <MatrixTable title="Token Embedding 矩阵 E" rows={trace.embeddings} rowLabels={tokenLabels} />
              <MatrixTable title={config.posEncoding === "rope" ? "RoPE 频率参考（将作用于 Q/K）" : "Embedding + 正弦位置编码"} rows={config.posEncoding === "rope" ? trace.posEncodings : trace.encodedInput} rowLabels={tokenLabels} />
            </div>
          )}

          {/* Stage 3: Q K V */}
          {show(2) && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-medium text-[var(--text-secondary)]">查看注意力头：</span>
                {trace.heads.map((h) => (
                  <button key={h.headIndex} type="button" onClick={() => setSelectedHead(h.headIndex)} className={`rounded border px-2 py-1 font-mono text-xs ${selectedHead === h.headIndex ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)]"}`}>
                    Head {h.headIndex}
                  </button>
                ))}
              </div>
              <div className="grid gap-3 xl:grid-cols-3">
                <MatrixTable title={`Query (Q) · Head ${activeHead.headIndex}`} rows={activeHead.Q} rowLabels={tokenLabels} colPrefix="q" />
                <MatrixTable title={`Key (K) · Head ${activeHead.headIndex}`} rows={activeHead.K} rowLabels={tokenLabels} colPrefix="k" />
                <MatrixTable title={`Value (V) · Head ${activeHead.headIndex}`} rows={activeHead.V} rowLabels={tokenLabels} colPrefix="v" />
              </div>
            </div>
          )}

          {/* Stage 4: Attention Heatmap */}
          {show(3) && (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    4. Softmax Attention 权重热力图（QKᵀ / √{trace.dHead}{config.causalMask ? " + Causal Mask" : " · 双向"}）
                  </h2>
                  <p className="text-[11px] text-[var(--text-muted)]">行 = Query（发起关注），列 = Key（被关注），每行权重之和恒为 1.00</p>
                </div>
                <div className="flex flex-wrap gap-1">
                  {trace.heads.map((h) => (
                    <button key={h.headIndex} type="button" onClick={() => setSelectedHead(h.headIndex)} className={`rounded border px-2 py-1 font-mono text-[11px] ${selectedHead === h.headIndex ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)]"}`}>
                      Head {h.headIndex}
                    </button>
                  ))}
                  <button type="button" onClick={() => setSelectedHead(-1)} className={`rounded border px-2 py-1 text-[11px] ${selectedHead === -1 ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)]"}`}>
                    多头平均
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="border-collapse font-mono text-xs tabular-nums">
                  <thead>
                    <tr>
                      <th className="p-2 text-left text-[10.5px] text-[var(--text-muted)]">Q \ K</th>
                      {trace.tokens.map((t) => (
                        <th key={t.index} className="p-2 text-center font-sans text-xs font-medium min-w-[54px]">{t.text}</th>
                      ))}
                      <th className="p-2 text-right text-[10px] text-[var(--text-muted)]">Σ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {heatmapWeights.map((row, i) => (
                      <tr key={i}>
                        <td className="p-2 font-sans text-xs font-medium whitespace-nowrap">{trace.tokens[i]?.text}</td>
                        {row.map((w, j) => {
                          const masked = config.causalMask && j > i;
                          return (
                            <td
                              key={j}
                              title={`Q="${trace.tokens[i]?.text}" → K="${trace.tokens[j]?.text}" | weight=${w.toFixed(4)}`}
                              className="border border-[var(--bg-canvas)] p-2 text-center transition-colors"
                              style={{
                                backgroundColor: masked ? "var(--bg-subtle)" : `rgba(37, 99, 235, ${Math.max(0.06, w * 0.92)})`,
                                color: !masked && w > 0.48 ? "#ffffff" : masked ? "var(--text-muted)" : "var(--text-primary)",
                              }}
                            >
                              {masked ? "−∞" : w.toFixed(2)}
                            </td>
                          );
                        })}
                        <td className="p-2 text-right text-[10.5px] text-emerald-600 dark:text-emerald-400">
                          {row.reduce((a, b) => a + b, 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <MatrixTable title="加权求和输出 Attention · V (Concat)" rows={trace.concatOutput} rowLabels={tokenLabels} colPrefix="o" />
            </div>
          )}

          {/* Stage 5: SwiGLU FFN */}
          {show(4) && (
            <div className="grid gap-3 xl:grid-cols-2">
              <MatrixTable title="SwiGLU FFN 隐藏层 (SiLU(xWg) ⊙ xWu)" rows={trace.ffnHidden.map((r) => r.slice(0, 8))} rowLabels={tokenLabels} colPrefix="h" />
              <MatrixTable title="最终隐状态 RMSNorm 输出" rows={trace.finalHidden} rowLabels={tokenLabels} colPrefix="y" />
            </div>
          )}

          {/* Stage 6: Sampling */}
          {show(5) && (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">6. LM Head Logits 与 Temperature / Top-K / Top-P 采样</h2>
                  <p className="text-[11px] text-[var(--text-muted)]">基于末位 Token「{trace.tokens[trace.tokens.length - 1]?.text}」隐状态计算的候选词表分布</p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1">
                    Greedy: <strong className="font-mono text-[var(--text-primary)]">{trace.greedyToken.token}</strong>
                  </span>
                  <span className="rounded-md bg-emerald-600 px-3 py-1 font-medium text-white">
                    本次采样输出: {trace.sampledToken.token}
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-muted)]">
                    <tr>
                      <th className="px-3 py-2">候选 Token</th>
                      <th className="px-3 py-2 text-right">Raw Logit</th>
                      <th className="px-3 py-2 text-right">z / T</th>
                      <th className="px-3 py-2 text-right">Softmax 概率</th>
                      <th className="px-3 py-2 w-48">截断后重归一化概率</th>
                      <th className="px-3 py-2">状态</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)] font-mono">
                    {trace.candidates.map((c) => {
                      const picked = c.token === trace.sampledToken.token;
                      return (
                        <tr key={c.token} className={!c.kept ? "opacity-45" : picked ? "bg-emerald-50/70 dark:bg-emerald-950/30" : ""}>
                          <td className="px-3 py-1.5 font-sans font-semibold text-[var(--text-primary)]">{c.token}</td>
                          <td className="px-3 py-1.5 text-right">{c.logit.toFixed(3)}</td>
                          <td className="px-3 py-1.5 text-right">{c.scaledLogit.toFixed(3)}</td>
                          <td className="px-3 py-1.5 text-right">{(c.baseProb * 100).toFixed(1)}%</td>
                          <td className="px-3 py-1.5">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                                <div className={`h-full ${picked ? "bg-emerald-500" : "bg-[var(--accent)]"}`} style={{ width: `${c.filteredProb * 100}%` }} />
                              </div>
                              <span className="w-11 text-right">{(c.filteredProb * 100).toFixed(1)}%</span>
                            </div>
                          </td>
                          <td className="px-3 py-1.5 font-sans text-[11px]">
                            {picked ? <span className="font-semibold text-emerald-600 dark:text-emerald-400">✓ 选中</span> : c.kept ? <span className="text-[var(--text-secondary)]">保留</span> : <span className="text-rose-500">{c.reason}</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
