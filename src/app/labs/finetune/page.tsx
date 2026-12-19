"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { Save, Info, Download, RotateCcw } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, LineChart, Line, CartesianGrid } from "recharts";
import { runFinetuneLab, FINETUNE_MODELS, type FinetuneConfig, type TargetModule } from "@/lib/engines/finetune-engine";
import { CodeBlock } from "@/components/code-block";
import { useApp } from "@/components/providers";
import { useMounted } from "@/lib/use-mounted";
import { useExperimentRunRestore, type ExperimentRunRecord } from "@/lib/use-experiment-run-restore";

const ALL_TARGETS: TargetModule[] = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"];

export default function FinetuneLabPage() {
  const { setAssistantContext, toast } = useApp();
  const mounted = useMounted();
  const [learningNote, setLearningNote] = useState("");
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
    datasetSize: 10000,
    gradientAccumulationSteps: 4,
    gradientCheckpointing: true,
  });

  const res = useMemo(() => runFinetuneLab(cfg), [cfg]);

  const applySavedRun = useCallback((run: ExperimentRunRecord) => {
    const saved = run.configJson;
    setLearningNote(typeof run.inputJson.learningNote === "string" ? run.inputJson.learningNote.slice(0, 500) : "");
    const number = (key: string, fallback: number, min: number, max: number) => {
      const value = saved[key];
      return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    };
    const targetModules = Array.isArray(saved.targetModules)
      ? saved.targetModules.filter((value): value is TargetModule => typeof value === "string" && ALL_TARGETS.includes(value as TargetModule))
      : [];
    setCfg((previous) => ({
      ...previous,
      modelId: typeof saved.modelId === "string" && FINETUNE_MODELS.some((model) => model.id === saved.modelId) ? saved.modelId : previous.modelId,
      method: ["full", "lora", "qlora"].includes(String(saved.method)) ? saved.method as FinetuneConfig["method"] : previous.method,
      rank: number("rank", previous.rank, 1, 256),
      alpha: number("alpha", previous.alpha, 1, 512),
      dropout: number("dropout", previous.dropout, 0, 0.9),
      targetModules: targetModules.length ? targetModules : previous.targetModules,
      batchSize: number("batchSize", previous.batchSize, 1, 128),
      seqLen: [512, 1024, 2048, 4096, 8192].includes(Number(saved.seqLen)) ? Number(saved.seqLen) : previous.seqLen,
      learningRate: number("learningRate", previous.learningRate, 1e-7, 1),
      epochs: number("epochs", previous.epochs, 1, 100),
      datasetSize: number("datasetSize", previous.datasetSize, 1, 1_000_000),
      gradientAccumulationSteps: number("gradientAccumulationSteps", previous.gradientAccumulationSteps, 1, 128),
      gradientCheckpointing: typeof saved.gradientCheckpointing === "boolean" ? saved.gradientCheckpointing : previous.gradientCheckpointing,
    }));
  }, [setCfg]);
  useExperimentRunRestore("finetune", applySavedRun);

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

  const restoreDefaults = () => {
    setLearningNote("");
    setCfg({
      modelId: "qwen2.5-7b",
      method: "lora",
      rank: 16,
      alpha: 32,
      dropout: 0.05,
      targetModules: [...ALL_TARGETS],
      batchSize: 2,
      seqLen: 2048,
      learningRate: 1e-4,
      epochs: 3,
      datasetSize: 10000,
      gradientAccumulationSteps: 4,
      gradientCheckpointing: true,
    });
  };

  const saveRun = async () => {
    const startedAt = performance.now();
    runFinetuneLab(cfg);
    const calculationDurationMs = Math.round(performance.now() - startedAt);
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "finetune",
        title: `微调 · ${res.model.name} ${cfg.method.toUpperCase()} r=${cfg.rank}`,
        mode: "educational_sim",
        inputJson: { learningNote },
        configJson: cfg as unknown as Record<string, unknown>,
        outputJson: { active: res.active, comparison: res.comparison, trainingPlan: res.trainingPlan, curves: res.curves, matrixPreview: res.matrixPreview, yamlConfig: res.yamlConfig, simulationNotice: res.simulationNotice },
        metricsJson: {
          totalVramGB: res.active.totalGB,
          trainableRatioPct: res.active.trainableRatioPct,
          recommendedGpu: res.active.recommendedGpu,
          totalOptimizerSteps: res.trainingPlan.totalOptimizerSteps,
        },
        durationMs: calculationDurationMs,
        relatedNodeSlug: "lora-qlora",
      }),
    });
    toast(r.ok ? "微调估算方案已保存" : "保存失败", r.ok ? "success" : "error");
  };

  const exportRun = () => {
    const payload = { experiment: "finetune", exportedAt: new Date().toISOString(), input: { learningNote }, config: cfg, result: { active: res.active, comparison: res.comparison, trainingPlan: res.trainingPlan, curves: res.curves, matrixPreview: res.matrixPreview, yamlConfig: res.yamlConfig, simulationNotice: res.simulationNotice } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ai-nexus-finetune-${Date.now()}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("微调实验 JSON 已导出", "success");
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
          <p className="nx-text-warning mt-1 flex items-center gap-1.5 text-xs">
            <Info className="h-3.5 w-3.5 shrink-0" /> {res.simulationNotice}
          </p>
          <input aria-label="微调实验学习备注" value={learningNote} onChange={(event) => setLearningNote(event.target.value)} maxLength={500} placeholder="学习备注（随实验记录保存）" className="mt-2 w-full max-w-xl rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[10px]" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={restoreDefaults} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium"><RotateCcw className="h-3.5 w-3.5" />恢复默认</button>
          <button type="button" onClick={exportRun} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium"><Download className="h-3.5 w-3.5" />导出 JSON</button>
          <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white">
            <Save className="h-3.5 w-3.5" /> 保存方案
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4 space-y-3.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs">
          <div>
            <label htmlFor="finetune-model" className="mb-1 block font-semibold">基座模型</label>
            <select id="finetune-model" value={cfg.modelId} onChange={(e) => setCfg({ ...cfg, modelId: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs">
              {FINETUNE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name} ({m.paramsB}B · {m.source})</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(["full", "lora", "qlora"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={cfg.method === m} onClick={() => setCfg({ ...cfg, method: m })} className={`rounded border py-1.5 font-medium ${cfg.method === m ? "border-[var(--accent)] bg-[var(--accent)] text-white" : "border-[var(--border-default)] bg-[var(--bg-canvas)]"}`}>
                {m === "full" ? "Full FT" : m === "lora" ? "LoRA" : "QLoRA (4b)"}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="finetune-rank">Rank (r)</label><span className="font-mono font-semibold text-[var(--accent-text)]">{cfg.rank}</span></div>
              <input id="finetune-rank" type="range" min={4} max={128} step={4} value={cfg.rank} onChange={(e) => setCfg({ ...cfg, rank: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="finetune-alpha">Alpha (α)</label><span className="font-mono font-semibold text-[var(--accent-text)]">{cfg.alpha}</span></div>
              <input id="finetune-alpha" type="range" min={8} max={256} step={8} value={cfg.alpha} onChange={(e) => setCfg({ ...cfg, alpha: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="finetune-dropout">Dropout</label><span className="font-mono">{cfg.dropout.toFixed(2)}</span></div>
              <input id="finetune-dropout" type="range" min={0} max={0.2} step={0.01} value={cfg.dropout} onChange={(e) => setCfg({ ...cfg, dropout: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="finetune-epochs">Epochs</label><span className="font-mono">{cfg.epochs}</span></div>
              <input id="finetune-epochs" type="range" min={1} max={6} step={1} value={cfg.epochs} onChange={(e) => setCfg({ ...cfg, epochs: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <label htmlFor="finetune-dataset-size" className="mb-1 block">训练样本数</label>
              <input id="finetune-dataset-size" type="number" min={1} max={1000000} step={100} value={cfg.datasetSize} onChange={(e) => setCfg({ ...cfg, datasetSize: Math.max(1, Number(e.target.value) || 1) })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="finetune-gradient-accumulation">梯度累积步数</label><span className="font-mono">{cfg.gradientAccumulationSteps}</span></div>
              <input id="finetune-gradient-accumulation" type="range" min={1} max={32} step={1} value={cfg.gradientAccumulationSteps} onChange={(e) => setCfg({ ...cfg, gradientAccumulationSteps: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="finetune-micro-batch">Micro Batch</label><span className="font-mono">{cfg.batchSize}</span></div>
              <input id="finetune-micro-batch" type="range" min={1} max={16} step={1} value={cfg.batchSize} onChange={(e) => setCfg({ ...cfg, batchSize: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <label htmlFor="finetune-sequence-length" className="mb-1 block">序列长度 (cutoff_len)</label>
              <select id="finetune-sequence-length" value={cfg.seqLen} onChange={(e) => setCfg({ ...cfg, seqLen: Number(e.target.value) })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs">
                {[512, 1024, 2048, 4096, 8192].map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 font-medium">LoRA 注入模块 (target_modules)</div>
            <div className="flex flex-wrap gap-1">
              {ALL_TARGETS.map((m) => (
                <button key={m} type="button" aria-pressed={cfg.targetModules.includes(m)} onClick={() => toggleTarget(m)} className={`rounded border px-2 py-0.5 font-mono text-[10.5px] ${cfg.targetModules.includes(m) ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-muted)]"}`}>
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
          <div className="grid grid-cols-2 gap-3 font-mono sm:grid-cols-3 xl:grid-cols-5">
            {[
              { label: "估算总显存", val: `${res.active.totalGB} GB`, sub: res.active.recommendedGpu, accent: "text-[var(--accent-text)]" },
              { label: "可训练参数量", val: `${(res.active.trainableParams / 1e6).toFixed(1)} M`, sub: `占总参 ${res.active.trainableRatioPct}%`, accent: "text-[var(--success)]" },
              { label: "缩放系数 α / r", val: `${res.scalingFactor}`, sub: "矩阵可视化示例，不代表权重初始化", accent: "" },
              { label: "权重 + 优化器", val: `${(res.active.weightsGB + res.active.optimizerGB).toFixed(1)} GB`, sub: `激活 ${res.active.activationsGB} GB`, accent: "" },
              { label: "训练更新步数", val: res.trainingPlan.totalOptimizerSteps.toLocaleString(), sub: `有效批次 ${res.trainingPlan.effectiveBatchSize} 条`, accent: "text-[var(--mastery-teachable)]" },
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
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis type="number" tick={{ fill: "var(--text-muted)", fontSize: 11 }} unit="GB" />
                    <YAxis type="category" dataKey="label" width={145} tick={{ fill: "var(--text-muted)", fontSize: 11 }} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--surface-overlay)", borderColor: "var(--border-strong)", color: "var(--text-primary)", fontSize: 11 }} />
                    <Legend formatter={(value) => <span className="text-[var(--text-secondary)]">{value}</span>} wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="weightsGB" name="权重" stackId="a" fill="var(--chart-4)" />
                    <Bar dataKey="optimizerGB" name="优化器状态" stackId="a" fill="var(--chart-5)" />
                    <Bar dataKey="gradientsGB" name="梯度" stackId="a" fill="var(--chart-6)" />
                    <Bar dataKey="activationsGB" name="激活值" stackId="a" fill="var(--chart-3)" />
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
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                      <XAxis dataKey="step" tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
                      <YAxis tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
                      <Tooltip contentStyle={{ backgroundColor: "var(--surface-overlay)", borderColor: "var(--border-strong)", color: "var(--text-primary)", fontSize: 11 }} />
                      <Legend formatter={(value) => <span className="text-[var(--text-secondary)]">{value}</span>} wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="trainLoss" name="Train Loss" stroke="var(--chart-4)" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="evalLoss" name="Eval Loss" stroke="var(--danger)" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="lr" name="LR (×1e-4)" stroke="var(--chart-2)" dot={false} strokeDasharray="4 4" />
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
            style={{ backgroundColor: `color-mix(in srgb, ${v >= 0 ? "var(--chart-4)" : "var(--danger)"} ${Math.min(90, 15 + Math.abs(v) * 70)}%, var(--surface-card))` }}
          />
        ))}
      </div>
    </div>
  );
}
