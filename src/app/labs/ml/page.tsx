"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { Play, Pause, RotateCcw, StepForward } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from "recharts";
import {
  generateDataset2D,
  MiniMLP,
  runOptimizerRace,
  runKMeans,
  type DatasetKind,
  type ActivationKind,
} from "@/lib/engines/ml-engine";
import { useApp } from "@/components/providers";

const CLUSTER_COLORS = ["#2563eb", "#059669", "#d97706", "#dc2626", "#7c3aed", "#0284c7"];

export default function MlLabPage() {
  const { setAssistantContext } = useApp();
  const [tab, setTab] = useState<"mlp" | "optimizer" | "cluster">("mlp");
  const [mounted, setMounted] = useState(false);

  // MLP state
  const [datasetKind, setDatasetKind] = useState<DatasetKind>("circle");
  const [activation, setActivation] = useState<ActivationKind>("tanh");
  const [h1, setH1] = useState(6);
  const [h2, setH2] = useState(4);
  const [lr, setLr] = useState(0.35);
  const [l2, setL2] = useState(0.002);
  const [running, setRunning] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [metrics, setMetrics] = useState({ trainLoss: 0.7, valLoss: 0.7, acc: 50 });
  const [history, setHistory] = useState<{ epoch: number; trainLoss: number; valLoss: number }[]>([]);

  const dataRef = useRef(generateDataset2D("circle"));
  const mlpRef = useRef(new MiniMLP([6, 4], "tanh"));
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Optimizer & Cluster state
  const [optLr, setOptLr] = useState(0.24);
  const [kClusters, setKClusters] = useState(3);

  const drawBoundary = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const step = 6;
    const mlp = mlpRef.current;

    for (let px = 0; px < w; px += step) {
      for (let py = 0; py < h; py += step) {
        const x = (px / w) * 2.2 - 1.1;
        const y = 1.1 - (py / h) * 2.2;
        const { prob } = mlp.forward([x, y]);
        const r = Math.round(37 * (1 - prob) + 217 * prob);
        const g = Math.round(99 * (1 - prob) + 119 * prob);
        const b = Math.round(235 * (1 - prob) + 6 * prob);
        ctx.fillStyle = `rgba(${r},${g},${b},0.32)`;
        ctx.fillRect(px, py, step, step);
      }
    }
    for (const pt of dataRef.current) {
      const px = ((pt.x + 1.1) / 2.2) * w;
      const py = ((1.1 - pt.y) / 2.2) * h;
      ctx.beginPath();
      ctx.arc(px, py, pt.isVal ? 3.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = pt.label === 0 ? "#1d4ed8" : "#d97706";
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = pt.isVal ? "#0f172a" : "#ffffff";
      ctx.stroke();
    }
  }, []);

  const resetMlp = useCallback(() => {
    setRunning(false);
    dataRef.current = generateDataset2D(datasetKind, 150, 0.14);
    mlpRef.current = new MiniMLP(h2 > 0 ? [h1, h2] : [h1], activation);
    const m = mlpRef.current.trainEpoch(dataRef.current, 0, l2);
    setEpoch(0);
    setMetrics(m);
    setHistory([{ epoch: 0, trainLoss: m.trainLoss, valLoss: m.valLoss }]);
    setTimeout(drawBoundary, 10);
  }, [datasetKind, h1, h2, activation, l2, drawBoundary]);

  useEffect(() => { setMounted(true); setAssistantContext({ type: "lab", slug: "ml", title: "神经网络与机器学习实验室" }); }, [setAssistantContext]);
  useEffect(() => { if (tab === "mlp") resetMlp(); }, [tab, resetMlp]);

  const stepTrain = useCallback((epochs = 5) => {
    let last = metrics;
    let nextEp = epoch;
    for (let i = 0; i < epochs; i++) {
      last = mlpRef.current.trainEpoch(dataRef.current, lr, l2);
      nextEp++;
    }
    setEpoch(nextEp);
    setMetrics(last);
    setHistory((prev) => [...prev.slice(-60), { epoch: nextEp, trainLoss: last.trainLoss, valLoss: last.valLoss }]);
    drawBoundary();
  }, [epoch, lr, l2, metrics, drawBoundary]);

  useEffect(() => {
    if (!running || tab !== "mlp") return;
    const id = setInterval(() => stepTrain(4), 60);
    return () => clearInterval(id);
  }, [running, tab, stepTrain]);

  const optRace = useMemo(() => runOptimizerRace(45, optLr), [optLr]);
  const clusterPts = useMemo(() => generateDataset2D("xor", 90, 0.25), []);
  const kmeans = useMemo(() => runKMeans(clusterPts, kClusters, 12), [clusterPts, kClusters]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link> / <Link href="/knowledge/backprop-activations" className="hover:text-[var(--accent-text)]">关联文档：反向传播与激活函数</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · ML</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.7 神经网络与机器学习实验室</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">浏览器端实时真实反向传播训练 MLP 并绘制决策边界、对比优化器收敛速度与 K-Means 聚类。</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 text-xs">
          {[
            { id: "mlp", label: "MLP 反向传播与决策边界" },
            { id: "optimizer", label: "优化器收敛赛跑" },
            { id: "cluster", label: "K-Means 聚类" },
          ].map((t) => (
            <button key={t.id} type="button" onClick={() => { setRunning(false); setTab(t.id as typeof tab); }} className={`rounded px-3 py-1.5 font-medium ${tab === t.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)]"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "mlp" && (
        <div className="grid gap-5 lg:grid-cols-12">
          <aside className="lg:col-span-3 space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs">
            <div className="flex gap-1.5">
              <button type="button" onClick={() => setRunning((r) => !r)} className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-[var(--accent)] py-2 font-medium text-white">
                {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {running ? "暂停" : "开始训练"}
              </button>
              <button type="button" onClick={() => stepTrain(1)} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5" title="单步 1 Epoch"><StepForward className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={resetMlp} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5" title="重置"><RotateCcw className="h-3.5 w-3.5" /></button>
            </div>
            <div>
              <label className="mb-1 block font-semibold">二维数据集</label>
              <select value={datasetKind} onChange={(e) => setDatasetKind(e.target.value as DatasetKind)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="circle">同心圆 (Circle · 非线性)</option>
                <option value="xor">异或 (XOR)</option>
                <option value="gaussian">双高斯 (线性可分)</option>
                <option value="spiral">双螺旋 (Spiral · 困难)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">激活函数</label>
              <select value={activation} onChange={(e) => setActivation(e.target.value as ActivationKind)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="tanh">Tanh</option>
                <option value="relu">ReLU</option>
                <option value="sigmoid">Sigmoid</option>
              </select>
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>隐藏层 1 神经元</span><span className="font-mono">{h1}</span></div>
              <input type="range" min={1} max={10} value={h1} onChange={(e) => setH1(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>隐藏层 2 神经元 (0=关闭)</span><span className="font-mono">{h2}</span></div>
              <input type="range" min={0} max={10} value={h2} onChange={(e) => setH2(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>学习率 (LR)</span><span className="font-mono">{lr.toFixed(2)}</span></div>
              <input type="range" min={0.02} max={1.2} step={0.02} value={lr} onChange={(e) => setLr(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span>L2 正则系数 λ</span><span className="font-mono">{l2.toFixed(3)}</span></div>
              <input type="range" min={0} max={0.05} step={0.002} value={l2} onChange={(e) => setL2(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono space-y-1">
              <div className="flex justify-between"><span>Epoch</span><strong>{epoch}</strong></div>
              <div className="flex justify-between"><span>Train Loss</span><strong className="text-[var(--accent-text)]">{metrics.trainLoss}</strong></div>
              <div className="flex justify-between"><span>Val Loss</span><strong className="text-rose-500">{metrics.valLoss}</strong></div>
              <div className="flex justify-between"><span>Train Acc</span><strong className="text-emerald-600">{metrics.acc}%</strong></div>
            </div>
          </aside>

          <div className="lg:col-span-9 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 flex flex-col items-center">
              <div className="mb-2 w-full flex justify-between text-xs">
                <span className="font-semibold">实时决策边界 (2 → {h1}{h2 > 0 ? ` → ${h2}` : ""} → 1)</span>
                <span className="text-[10.5px] text-[var(--text-muted)]">黑边=验证集</span>
              </div>
              <canvas ref={canvasRef} width={340} height={340} className="rounded-md border border-[var(--border-strong)] max-w-full" />
            </div>
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <h3 className="text-xs font-semibold mb-2">Train vs Val Loss 曲线（观察欠拟合与过拟合）</h3>
              <div className="h-[320px] w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={history}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
                      <XAxis dataKey="epoch" tick={{ fontSize: 10 }} />
                      <YAxis tick={{ fontSize: 10 }} />
                      <Tooltip contentStyle={{ backgroundColor: "var(--bg-elevated)", fontSize: 11 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="trainLoss" name="Train Loss" stroke="#2563eb" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="valLoss" name="Val Loss" stroke="#dc2626" dot={false} strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "optimizer" && (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold">各向异性二次碗 f(x, y) = 0.15x² + 2.8y² 优化器收敛对比</h2>
              <p className="text-xs text-[var(--text-muted)]">观察 SGD 在陡峭 y 轴上的剧烈震荡 vs Momentum 动量加速 vs AdamW 自适应步长</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span>LR = <strong className="font-mono">{optLr.toFixed(2)}</strong></span>
              <input type="range" min={0.05} max={0.34} step={0.01} value={optLr} onChange={(e) => setOptLr(Number(e.target.value))} className="w-40 accent-[var(--accent)]" />
            </div>
          </div>
          <div className="h-[320px] w-full">
            {mounted && (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={optRace.curves}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
                  <XAxis dataKey="step" />
                  <YAxis />
                  <Tooltip contentStyle={{ backgroundColor: "var(--bg-elevated)", fontSize: 11 }} />
                  <Legend />
                  <Line type="monotone" dataKey="sgd" name="SGD" stroke="#dc2626" dot={false} strokeWidth={2} />
                  <Line type="monotone" dataKey="momentum" name="SGD + Momentum" stroke="#d97706" dot={false} strokeWidth={2} />
                  <Line type="monotone" dataKey="adamw" name="AdamW" stroke="#059669" dot={false} strokeWidth={2.5} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      )}

      {tab === "cluster" && (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">K-Means 无监督聚类动态划分（× 为收敛质心）</h2>
            <div className="flex items-center gap-2 text-xs">
              <span>聚类数 K = <strong className="font-mono text-[var(--accent-text)]">{kClusters}</strong></span>
              <input type="range" min={2} max={6} value={kClusters} onChange={(e) => setKClusters(Number(e.target.value))} className="w-36 accent-[var(--accent)]" />
            </div>
          </div>
          <svg viewBox="0 0 560 320" className="w-full h-[320px] rounded border border-[var(--border-default)] bg-tech-dots">
            {clusterPts.map((pt, i) => {
              const cx = ((pt.x + 1.15) / 2.3) * 520 + 20;
              const cy = ((1.15 - pt.y) / 2.3) * 280 + 20;
              const col = CLUSTER_COLORS[kmeans.assignments[i] % CLUSTER_COLORS.length];
              return <circle key={i} cx={cx} cy={cy} r={4.5} fill={col} opacity={0.85} />;
            })}
            {kmeans.centroids.map((c, ci) => {
              const cx = ((c.x + 1.15) / 2.3) * 520 + 20;
              const cy = ((1.15 - c.y) / 2.3) * 280 + 20;
              return (
                <g key={ci} transform={`translate(${cx},${cy})`}>
                  <circle r={10} fill="var(--bg-canvas)" stroke={CLUSTER_COLORS[ci % CLUSTER_COLORS.length]} strokeWidth={2.5} />
                  <text textAnchor="middle" dy="4" fontSize={12} fontWeight={800} fill={CLUSTER_COLORS[ci % CLUSTER_COLORS.length]}>C{ci + 1}</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
