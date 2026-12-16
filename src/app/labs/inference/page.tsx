"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Save, Info, CheckCircle2, AlertTriangle } from "lucide-react";
import { runInferenceLab, GPU_SPECS, type InferenceConfig, type QuantPrecision } from "@/lib/engines/inference-engine";
import { FINETUNE_MODELS } from "@/lib/engines/finetune-engine";
import { CodeBlock } from "@/components/code-block";
import { useApp } from "@/components/providers";

export default function InferenceLabPage() {
  const { setAssistantContext, toast } = useApp();
  const [cfg, setCfg] = useState<InferenceConfig>({
    modelId: "llama-3.1-8b",
    gpuId: "a100-80",
    gpuCount: 1,
    precision: "bf16",
    kvPrecision: "bf16",
    promptLen: 4096,
    outputLen: 512,
    batchSize: 8,
    blockSize: 16,
  });
  const [deployTab, setDeployTab] = useState<"vllm" | "sglang" | "dockerCompose" | "ollama">("vllm");

  const res = useMemo(() => runInferenceLab(cfg), [cfg]);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "inference", title: "模型推理与部署实验室", snippet: `${res.model.name} on ${cfg.gpuCount}x${res.gpu.name}, total=${res.totalVramGB}GB, KV=${res.kvCacheGB}GB` });
  }, [res, cfg, setAssistantContext]);

  const saveRun = async () => {
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "inference",
        title: `推理 · ${res.model.name} (${cfg.precision.toUpperCase()}) × ${cfg.gpuCount} GPU`,
        mode: "real_math",
        configJson: cfg as unknown as Record<string, unknown>,
        metricsJson: { totalVramGB: res.totalVramGB, kvCacheGB: res.kvCacheGB, ...res.latency },
        durationMs: 2,
        relatedNodeSlug: "kv-cache",
      }),
    });
    toast(r.ok ? "推理部署方案已保存" : "保存失败", r.ok ? "success" : "error");
  };

  const ownerColor = (owner: string | null, shared?: boolean) => {
    if (!owner) return "bg-[var(--bg-surface)] border-dashed border-[var(--border-strong)] text-[var(--text-muted)]";
    if (shared) return "bg-violet-100 border-violet-400 text-violet-900 dark:bg-violet-950/60 dark:text-violet-200";
    if (owner === "Req-A") return "bg-blue-100 border-blue-400 text-blue-900 dark:bg-blue-950/60 dark:text-blue-200";
    if (owner === "Req-B") return "bg-emerald-100 border-emerald-400 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200";
    return "bg-amber-100 border-amber-400 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200";
  };

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link> / <Link href="/knowledge/kv-cache" className="hover:text-[var(--accent-text)]">关联文档：KV Cache 与 Prefill/Decode</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · INFERENCE</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.6 模型推理与部署实验室</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <Info className="h-3.5 w-3.5 shrink-0" /> {res.note}
          </p>
        </div>
        <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">
          <Save className="h-3.5 w-3.5" /> 保存方案
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4 space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs h-fit">
          <div>
            <label className="mb-1 block font-semibold">部署模型</label>
            <select value={cfg.modelId} onChange={(e) => setCfg({ ...cfg, modelId: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs">
              {FINETUNE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.layers}L / {m.numKvHeads} KV头)</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <label className="mb-1 block font-semibold">GPU 型号</label>
              <select value={cfg.gpuId} onChange={(e) => setCfg({ ...cfg, gpuId: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
                {GPU_SPECS.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">卡数 (TP)</label>
              <select value={cfg.gpuCount} onChange={(e) => setCfg({ ...cfg, gpuCount: Number(e.target.value) })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs">
                {[1, 2, 4, 8].map((n) => <option key={n} value={n}>{n}× GPU</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block">权重精度</label>
              <select value={cfg.precision} onChange={(e) => setCfg({ ...cfg, precision: e.target.value as QuantPrecision })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs">
                <option value="bf16">BF16 / FP16</option>
                <option value="fp8">FP8 (H100/Ada)</option>
                <option value="int8">INT8 (W8A8)</option>
                <option value="int4">INT4 (AWQ/GPTQ)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block">KV Cache 精度</label>
              <select value={cfg.kvPrecision} onChange={(e) => setCfg({ ...cfg, kvPrecision: e.target.value as "bf16" | "fp8" })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs">
                <option value="bf16">BF16 (2B)</option>
                <option value="fp8">FP8 (1B · 省50%)</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex justify-between mb-1"><span>Prompt 长度 (Prefill)</span><span className="font-mono font-semibold">{cfg.promptLen} tok</span></div>
            <input type="range" min={256} max={32768} step={256} value={cfg.promptLen} onChange={(e) => setCfg({ ...cfg, promptLen: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          </div>
          <div>
            <div className="flex justify-between mb-1"><span>生成长度 (Decode)</span><span className="font-mono font-semibold">{cfg.outputLen} tok</span></div>
            <input type="range" min={64} max={4096} step={64} value={cfg.outputLen} onChange={(e) => setCfg({ ...cfg, outputLen: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          </div>
          <div>
            <div className="flex justify-between mb-1"><span>并发请求数 (Batch Size)</span><span className="font-mono font-semibold text-[var(--accent-text)]">{cfg.batchSize}</span></div>
            <input type="range" min={1} max={128} step={1} value={cfg.batchSize} onChange={(e) => setCfg({ ...cfg, batchSize: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          </div>
          <div>
            <div className="flex justify-between mb-1"><span>PagedAttention Block Size</span><span className="font-mono">{cfg.blockSize} tok</span></div>
            <input type="range" min={8} max={32} step={8} value={cfg.blockSize} onChange={(e) => setCfg({ ...cfg, blockSize: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* VRAM Status Banner */}
          <div className={`rounded-lg border p-4 ${res.fitsInGpu ? "border-emerald-300 bg-emerald-50/40 dark:border-emerald-800 dark:bg-emerald-950/20" : "border-rose-300 bg-rose-50/50 dark:border-rose-800 dark:bg-rose-950/25"}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                {res.fitsInGpu ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertTriangle className="h-4 w-4 text-rose-600" />}
                {res.fitsInGpu ? "显存充裕，可安全装载" : "显存超限 (OOM 风险)！请增加 GPU 卡数、开启 FP8/INT4 量化或降低并发"}
              </span>
              <span className="font-mono font-bold tabular-nums">{res.totalVramGB} GB / {res.availableVramGB} GB ({res.utilizationPct}%)</span>
            </div>
            <div className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div className="bg-blue-600" style={{ width: `${Math.min(100, (res.weightsGB / res.availableVramGB) * 100)}%` }} title={`权重 ${res.weightsGB}GB`} />
              <div className="bg-amber-500" style={{ width: `${Math.min(100, (res.kvCacheGB / res.availableVramGB) * 100)}%` }} title={`KV Cache ${res.kvCacheGB}GB`} />
              <div className="bg-slate-400" style={{ width: `${Math.min(100, (res.activationGB / res.availableVramGB) * 100)}%` }} title={`激活/缓冲 ${res.activationGB}GB`} />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] font-mono text-[var(--text-secondary)]">
              <span>■ 权重: {res.weightsGB} GB</span>
              <span>■ KV Cache: {res.kvCacheGB} GB ({res.kvPerTokenKB} KB/tok)</span>
              <span>■ 激活/开销: {res.activationGB} GB</span>
            </div>
          </div>

          {/* Roofline Latency KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 font-mono text-center">
            {[
              { l: "TTFT (首字)", v: `${res.latency.ttftMs} ms` },
              { l: "TPOT (每字)", v: `${res.latency.tpotMs} ms` },
              { l: "单用户速度", v: `${res.latency.perUserTps} t/s` },
              { l: "系统总吞吐", v: `${res.latency.systemTps} t/s` },
              { l: "估算 QPS", v: `${res.latency.estQps}` },
            ].map((k) => (
              <div key={k.l} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
                <div className="font-sans text-[10.5px] text-[var(--text-muted)]">{k.l}</div>
                <div className="mt-0.5 text-sm font-bold text-[var(--text-primary)] tabular-nums">{k.v}</div>
              </div>
            ))}
          </div>

          {/* MHA/GQA/MLA & Quant Comparison */}
          <div className="grid gap-4 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
              <h3 className="font-semibold mb-2">MHA / GQA / MQA / MLA KV Cache 对比</h3>
              <div className="space-y-1.5 font-mono text-[11px]">
                {res.attentionComparison.map((a) => (
                  <div key={a.kind} className="flex items-center justify-between border-b border-[var(--border-default)] py-1 last:border-0">
                    <span className="font-sans text-[var(--text-secondary)]">{a.kind}</span>
                    <span><strong>{a.kvCacheGB} GB</strong> <span className="text-emerald-600 dark:text-emerald-400">(-{a.savingPct}%)</span></span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
              <h3 className="font-semibold mb-2">不同量化精度显存对比</h3>
              <div className="space-y-1.5 font-mono text-[11px]">
                {res.quantComparison.map((q) => (
                  <div key={q.precision} className="flex items-center justify-between border-b border-[var(--border-default)] py-1 last:border-0">
                    <span className="font-semibold">{q.precision}</span>
                    <span>权重 {q.weightsGB}GB · 总 {q.totalGB}GB</span>
                    <span className={q.fits ? "text-emerald-600" : "text-rose-500"}>{q.fits ? "✓ 适配" : "✕ 超限"}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Continuous Batching vs Static Batching */}
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
            <h3 className="text-xs font-semibold mb-2">Continuous Batching vs Static Batching 调度演示（4 槽位 × 8 迭代步）</h3>
            <div className="grid gap-4 md:grid-cols-2 text-[10px] font-mono">
              {[{ label: "Static Batching（存在大量 PAD 空等浪费）", key: "staticSlots" as const }, { label: "Continuous Batching（完成即插入 R5~R9）", key: "continuousSlots" as const }].map((box) => (
                <div key={box.key}>
                  <div className="font-sans text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">{box.label}</div>
                  <div className="space-y-1">
                    {[0, 1, 2, 3].map((lane) => (
                      <div key={lane} className="grid grid-cols-8 gap-1">
                        {res.batchTimeline.map((slot) => {
                          const cell = slot[box.key][lane];
                          const cls = cell.phase === "prefill" ? "bg-indigo-600 text-white" : cell.phase === "decode" ? "bg-sky-500 text-white" : "bg-[var(--bg-subtle)] text-[var(--text-muted)]";
                          return <div key={slot.tick} className={`rounded py-1 text-center ${cls}`}>{cell.phase === "pad" ? "PAD" : cell.req}</div>;
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* PagedAttention Physical Blocks */}
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
              <h3 className="font-semibold">PagedAttention 物理显存 Block 池（24 块 × {cfg.blockSize} tok · 含 Shared Prefix）</h3>
              <span className="font-mono text-[11px]">分页内部碎片 <strong className="text-emerald-600">{res.pagedWastePct}%</strong> vs 传统连续预留 <strong className="text-rose-500">{res.contiguousWastePct}%</strong></span>
            </div>
            <div className="grid grid-cols-6 sm:grid-cols-8 md:grid-cols-12 gap-1.5">
              {res.pagedBlocks.map((b) => (
                <div key={b.blockId} className={`rounded border p-1.5 text-center font-mono text-[9.5px] ${ownerColor(b.owner, b.sharedPrefix)}`}>
                  <div className="opacity-70">P{b.blockId}</div>
                  <div className="font-bold truncate">{b.owner ?? "Free"}</div>
                  <div>{b.owner ? `${b.usedTokens}/${b.capacity}` : "—"}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Deployment Config Generator */}
          <div className="space-y-2">
            <div className="flex gap-1 text-xs">
              {[
                { id: "vllm", label: "vLLM CLI", lang: "bash" },
                { id: "sglang", label: "SGLang CLI", lang: "bash" },
                { id: "dockerCompose", label: "Docker Compose", lang: "yaml" },
                { id: "ollama", label: "Ollama Modelfile", lang: "bash" },
              ].map((t) => (
                <button key={t.id} type="button" onClick={() => setDeployTab(t.id as typeof deployTab)} className={`rounded border px-2.5 py-1 ${deployTab === t.id ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border-default)] bg-[var(--bg-surface)]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <CodeBlock code={res.deployConfigs[deployTab]} language={deployTab === "dockerCompose" ? "yaml" : "bash"} title={`一键生成部署配置 (${deployTab})`} />
          </div>
        </div>
      </div>
    </div>
  );
}
