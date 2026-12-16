"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Save, Info } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, LineChart, Line, CartesianGrid } from "recharts";
import { runFinetuneLab, FINETUNE_MODELS, type FinetuneConfig, type TargetModule } from "@/lib/engines/finetune-engine";
import { CodeBlock } from "@/components/code-block";
import { useApp } from "@/components/providers";

const ALL_TARGETS: TargetModule[] = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"];

export default function FinetuneLabPage() {
  const { setAssistantContext, toast } = useApp();
  const [mounted, setMounted] = useState(false);
  const [cfg, setCfg] = useState<FinetuneConfig>({
    modelId: "qwen2.5-7b",
    method: "lora",
    rank: 16,
    alpha: 32,
    dropout: 0.05,
    targetModules: ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
    batchSize: 2,
    seqLen: 2048,
    learningRate: 1e-4,
    epochs: 3,
    gradientCheckpointing: true,
  });

  useEffect(() => { setMounted(true); }, []);
  const res = useMemo(() => runFinetuneLab(cfg), [cfg]);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "finetune", title: "模型微调实验室", snippet: `${res.model.name} ${cfg.method} r=${cfg.rank} α=${cfg.alpha} VRAM=${res.active.totalGB}GB` });
  }, [res, cfg, setAssistantContext]);

  const toggleTarget = (m: TargetModule) => {
    setCfg((prev) => {
      const has = prev.targetModules.includes(m);
      const next = has ? prev.targetModules.filter((x) => x !== m) : [...prev.targetModules, m];
      return { ...prev, targetModules: next.length ? next : ["q_proj"] };
    });
  };

  const saveRun = async () => {
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "finetune",
        title: `微调 · ${res.model.name} ${cfg.method.toUpperCase()} r=${cfg.rank}`,
        mode: "educational_sim",
        configJson: cfg as unknown as Record<string, unknown>,
        metricsJson: { totalVramGB: res.active.totalGB, trainableRatioPct: res.active.trainableRatioPct, recommendedGpu: res.active.recommendedGpu },
        durationMs: 2,
        relatedNodeSlug: "lora-qlora",
      }),
    });
    toast(r.ok ? "微调估算方案已保存" : "保存失败", r.ok ? "success" : "error");
  };

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link> / <Link href="/knowledge/lora-qlora" className="hover:text-[var(--accent-text)]">关联文档：LoRA 与 QLoRA</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · FINETUNE</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.5 模型微调实验室（LoRA / QLoRA / 显存估算）</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <Info className="h-3.5 w-3.5 shrink-0" /> {res.simulationNotice}
          </p>
        </div>
        <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">
          <Save className="h-3.5 w-3.5" /> 保存方案
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4 space-y-3.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs">
          <div>
            <label className="mb-1 block font-semibold">基座模型</label>
            <select value={cfg.modelId} onChange={(e) => setCfg({ ...cfg, modelId: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs">
              {FINETUNE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.paramsB}B · {m.source})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(["full", "lora", "qlora"] as const).map((m) => (
              <button key={m} type="button" onClick={() => setCfg({ ...cfg, method: m })} className={`rounded border py-1.5 font-medium ${cfg.method === m ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border-default)] bg-[var(--bg-canvas)]"}`}>
                {m === "full" ? "Full FT" : m === "lora" ? "LoRA" : "QLoRA (4b)"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between mb-1"><span>Rank (r)</span><span className="font-mono font-semibold text-[var(--accent-text)]">{cfg.rank}</span></div>
              <input type="range" min={4} max={128} step={4} value={cfg.rank} onChange={(e) => setCfg({ ...cfg, rank: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Alpha (α)</span><span className="font-mono font-semibold text-[var(--accent-text)]">{cfg.alpha}</span></div>
              <input type="range" min={8} max={256} step={8} value={cfg.alpha} onChange={(e) => setCfg({ ...cfg, alpha: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Dropout</span><span className="font-mono">{cfg.dropout.toFixed(2)}</span></div>
              <input type="range" min={0} max={0.2} step={0.01} value={cfg.dropout} onChange={(e) => setCfg({ ...cfg, dropout: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Epochs</span><span className="font-mono">{cfg.epochs}</span></div>
              <input type="range" min={1} max={6} step={1} value={cfg.epochs} onChange={(e) => setCfg({ ...cfg, epochs: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>Micro Batch</span><span className="font-mono">{cfg.batchSize}</span></div>
              <input type="range" min={1} max={16} step={1} value={cfg.batchSize} onChange={(e) => setCfg({ ...cfg, batchSize: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <label className="mb-1 block">序列长度 (cutoff_len)</label>
              <select value={cfg.seqLen} onChange={(e) => setCfg({ ...cfg, seqLen: Number(e.target.value) })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs">
                {[512, 1024, 2048, 4096, 8192].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 font-medium">LoRA 注入模块 (target_modules)</div>
            <div className="flex flex-wrap gap-1">
              {ALL_TARGETS.map((m) => (
                <button key={m} type="button" onClick={() => toggleTarget(m)} className={`rounded border px-2 py-0.5 font-mono text-[10.5px] ${cfg.targetModules.includes(m) ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-muted)]"}`}>
                  {m}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 cursor-pointer">
            <span>Gradient Checkpointing（大幅省激活显存）</span>
            <input type="checkbox" checked={cfg.gradientCheckpointing} onChange={(e) => setCfg({ ...cfg, gradientCheckpointing: e.target.checked })} className="accent-[var(--accent)]" />
          </label>
        </aside>

        <div className="lg:col-span-8 space-y-4 min-w-0">
          {/* KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            {[
              { label: "估算总显存", val: `${res.active.totalGB} GB`, sub: res.active.recommendedGpu, accent: "text-[var(--accent-text)]" },
              { label: "可训练参数量", val: `${(res.active.trainableParams / 1e6).toFixed(1)} M`, sub: `占总参 ${res.active.trainableRatioPct}%`, accent: "text-emerald-600 dark:text-emerald-400" },
              { label: "缩放系数 α / r", val: `${res.scalingFactor}`, sub: `B 零初始化, A 高斯`, accent: "" },
              { label: "权重 + 优化器", val: `${(res.active.weightsGB + res.active.optimizerGB).toFixed(1)} GB`, sub: `激活 ${res.active.activationsGB} GB`, accent: "" },
            ].map((k) => (
              <div key={k.label} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
                <div className="font-sans text-[11px] text-[var(--text-muted)]">{k.label}</div>
                <div className={`mt-1 text-lg font-bold tabular-nums ${k.accent}`}>{k.val}</div>
                <div className="font-sans text-[10.5px] text-[var(--text-muted)] truncate">{k.sub}</div>
              </div>
            ))}
          </div>

          {/* VRAM Comparison Bar Chart */}
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
            <h2 className="text-xs font-semibold mb-3">Full FT vs LoRA vs QLoRA 显存构成精确对比 (GB)</h2>
            <div className="h-[220px] w-full">
              {mounted && (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={res.comparison} layout="vertical" margin={{ left: 30, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
                    <XAxis type="number" tick={{ fontSize: 11 }} unit="GB" />
                    <YAxis type="category" dataKey="label" width={145} tick={{ fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border-strong)", fontSize: 11 }} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="weightsGB" name="权重" stackId="a" fill="#2563eb" />
                    <Bar dataKey="optimizerGB" name="优化器状态" stackId="a" fill="#7c3aed" />
                    <Bar dataKey="gradientsGB" name="梯度" stackId="a" fill="#0ea5e9" />
                    <Bar dataKey="activationsGB" name="激活值" stackId="a" fill="#f59e0b" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Simulated Loss/LR Curve + Matrix Preview */}
          <div className="grid gap-4 xl:grid-cols-12">
            <div className="xl:col-span-7 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <h2 className="text-xs font-semibold mb-2">Loss & 学习率曲线（教学模拟 · 调低 Dropout 可观察过拟合）</h2>
              <div className="h-[210px] w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={res.curves}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
                      <XAxis dataKey="step" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip contentStyle={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border-strong)", fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="trainLoss" name="Train Loss" stroke="#2563eb" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="evalLoss" name="Eval Loss" stroke="#dc2626" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="lr" name="LR (×1e-4)" stroke="#059669" dot={false} strokeDasharray="4 4" />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="xl:col-span-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <h2 className="text-xs font-semibold mb-2">低秩分解示意：ΔW = (α/r) · B · A</h2>
              <div className="flex items-center justify-center gap-2 pt-2 font-mono text-[9px]">
                <MiniGrid title={`B [${res.matrixPreview.d}×${res.matrixPreview.r}]`} data={res.matrixPreview.B} />
                <span className="text-sm font-bold text-[var(--text-muted)]">×</span>
                <MiniGrid title={`A [${res.matrixPreview.r}×${res.matrixPreview.d}]`} data={res.matrixPreview.A} />
                <span className="text-sm font-bold text-[var(--text-muted)]">=</span>
                <MiniGrid title={`ΔW [${res.matrixPreview.d}×${res.matrixPreview.d}]`} data={res.matrixPreview.deltaW} />
              </div>
              <p className="mt-3 text-[11px] text-[var(--text-muted)] leading-relaxed">
                将 1 个 d×d 稠密更新矩阵拆解为 2 个瘦长矩阵相乘，仅更新极少参数，推理前通过 <code className="font-mono">merge_and_unload()</code> 合并实现零延迟开销。
              </p>
            </div>
          </div>

          <CodeBlock code={res.yamlConfig} language="yaml" title="自动生成的 LLaMA-Factory 微调配置 (train_lora.yaml)" env="LLaMA-Factory >= 0.9" maxHeight="max-h-[260px]" />
        </div>
      </div>
    </div>
  );
}

function MiniGrid({ title, data }: { title: string; data: number[][] }) {
  return (
    <div className="text-center">
      <div className="mb-1 text-[10px] text-[var(--text-muted)]">{title}</div>
      <div className="inline-grid gap-0.5" style={{ gridTemplateColumns: `repeat(${data[0].length}, 18px)` }}>
        {data.flat().map((v, i) => (
          <div
            key={i}
            title={v.toFixed(2)}
            className="h-[18px] w-[18px] rounded-[2px]"
            style={{ backgroundColor: v >= 0 ? `rgba(37,99,235,${Math.min(0.9, 0.15 + Math.abs(v) * 0.7)})` : `rgba(220,38,38,${Math.min(0.9, 0.15 + Math.abs(v) * 0.7)})` }}
          />
        ))}
      </div>
    </div>
  );
}
