"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import Link from "next/link";
import { Play, Pause, RotateCcw, StepForward, Save, Download, Plus } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from "recharts";
import {
  generateDataset2D,
  MiniMLP,
  runOptimizerRace,
  runKMeans,
  runDbscan,
  type DataPoint2D,
  type DatasetKind,
  type ActivationKind,
} from "@/lib/engines/ml-engine";
import { useApp } from "@/components/providers";
import { useMounted } from "@/lib/use-mounted";
import { useExperimentRunRestore, type ExperimentRunRecord } from "@/lib/use-experiment-run-restore";

const CLUSTER_COLORS = ["var(--chart-4)", "var(--chart-2)", "var(--chart-3)", "var(--chart-1)", "var(--chart-5)", "var(--chart-6)"];

function parseHexColor(value: string): { r: number; g: number; b: number } {
  const match = value.trim().match(/^#([\da-f]{6})$/i);
  const hex = match?.[1] ?? "537fa1";
  return { r: Number.parseInt(hex.slice(0, 2), 16), g: Number.parseInt(hex.slice(2, 4), 16), b: Number.parseInt(hex.slice(4, 6), 16) };
}

function clampDataCoordinate(value: number): number {
  return Math.max(-1.05, Math.min(1.05, value));
}

function canvasPointerToData(canvas: HTMLCanvasElement, clientX: number, clientY: number): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const px = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
  const py = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
  return {
    x: clampDataCoordinate((px / canvas.width) * 2.2 - 1.1),
    y: clampDataCoordinate(1.1 - (py / canvas.height) * 2.2),
  };
}

function svgPointerToChart(svg: SVGSVGElement, clientX: number, clientY: number): DOMPoint | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  return point.matrixTransform(matrix.inverse());
}

function chartToData(x: number, y: number): { x: number; y: number } {
  return {
    x: clampDataCoordinate(((x - 20) / 520) * 2.3 - 1.15),
    y: clampDataCoordinate(1.15 - ((y - 20) / 280) * 2.3),
  };
}

function dataToChart(point: { x: number; y: number }): { x: number; y: number } {
  return {
    x: ((point.x + 1.15) / 2.3) * 520 + 20,
    y: ((1.15 - point.y) / 2.3) * 280 + 20,
  };
}

function isDataPoint(value: unknown): value is DataPoint2D {
  if (typeof value !== "object" || value === null) return false;
  const point = value as Record<string, unknown>;
  return typeof point.x === "number" && Number.isFinite(point.x)
    && typeof point.y === "number" && Number.isFinite(point.y)
    && (point.label === 0 || point.label === 1)
    && (point.isVal === undefined || typeof point.isVal === "boolean");
}

function isNumberMatrix(value: unknown): value is number[][] {
  return Array.isArray(value) && value.every((row) => Array.isArray(row) && row.every((item) => typeof item === "number" && Number.isFinite(item)));
}

function isNumberTensor(value: unknown): value is number[][][] {
  return Array.isArray(value) && value.every((layer) => isNumberMatrix(layer));
}

export default function MlLabPage() {
  const { setAssistantContext, theme, toast } = useApp();
  const [tab, setTab] = useState<"mlp" | "optimizer" | "cluster">("mlp");
  const mounted = useMounted();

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
  const [trainingSpeed, setTrainingSpeed] = useState(1);
  const [computationMs, setComputationMs] = useState(0);
  const [editingLabel, setEditingLabel] = useState<0 | 1>(0);
  const [dataPointCount, setDataPointCount] = useState(150);
  const [experimentName, setExperimentName] = useState("MLP 分类边界实验");
  const [learningNote, setLearningNote] = useState("");

  const dataRef = useRef(generateDataset2D("circle"));
  const mlpRef = useRef(new MiniMLP([6, 4], "tanh"));
  const preserveNextResetRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragIndexRef = useRef<number | null>(null);

  // Optimizer & Cluster state
  const [optLr, setOptLr] = useState(0.24);
  const [optSteps, setOptSteps] = useState(45);
  const [kClusters, setKClusters] = useState(3);
  const [clusterAlgorithm, setClusterAlgorithm] = useState<"kmeans" | "dbscan">("kmeans");
  const [clusterDatasetKind, setClusterDatasetKind] = useState<DatasetKind>("xor");
  const [clusterPts, setClusterPts] = useState(() => generateDataset2D("xor", 90, 0.25));
  const [dbscanEps, setDbscanEps] = useState(0.36);
  const [dbscanMinPoints, setDbscanMinPoints] = useState(4);
  const clusterDragIndexRef = useRef<number | null>(null);

  const drawBoundary = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const step = 6;
    const mlp = mlpRef.current;
    const rootStyles = getComputedStyle(document.documentElement);
    const positiveColor = rootStyles.getPropertyValue("--chart-4").trim();
    const negativeColor = rootStyles.getPropertyValue("--chart-3").trim();
    const positiveRgb = parseHexColor(positiveColor);
    const negativeRgb = parseHexColor(negativeColor);
    const foreground = rootStyles.getPropertyValue("--foreground").trim();
    const surface = rootStyles.getPropertyValue("--surface-card").trim();

    for (let px = 0; px < w; px += step) {
      for (let py = 0; py < h; py += step) {
        const x = (px / w) * 2.2 - 1.1;
        const y = 1.1 - (py / h) * 2.2;
        const { prob } = mlp.forward([x, y]);
        const r = Math.round(positiveRgb.r * (1 - prob) + negativeRgb.r * prob);
        const g = Math.round(positiveRgb.g * (1 - prob) + negativeRgb.g * prob);
        const b = Math.round(positiveRgb.b * (1 - prob) + negativeRgb.b * prob);
        ctx.fillStyle = `rgba(${r},${g},${b},0.28)`;
        ctx.fillRect(px, py, step, step);
      }
    }
    for (const pt of dataRef.current) {
      const px = ((pt.x + 1.1) / 2.2) * w;
      const py = ((1.1 - pt.y) / 2.2) * h;
      ctx.beginPath();
      ctx.arc(px, py, pt.isVal ? 3.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle = pt.label === 0 ? positiveColor : negativeColor;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = pt.isVal ? foreground : surface;
      ctx.stroke();
    }
  }, []);

  const resetMlp = useCallback(() => {
    setRunning(false);
    dataRef.current = generateDataset2D(datasetKind, 150, 0.14);
    mlpRef.current = new MiniMLP(h2 > 0 ? [h1, h2] : [h1], activation);
    const m = mlpRef.current.evaluate(dataRef.current);
    setEpoch(0);
    setMetrics(m);
    setHistory([{ epoch: 0, trainLoss: m.trainLoss, valLoss: m.valLoss }]);
    setDataPointCount(dataRef.current.length);
    setTimeout(drawBoundary, 10);
  }, [datasetKind, h1, h2, activation, drawBoundary]);

  useEffect(() => { setAssistantContext({ type: "lab", slug: "ml", title: "神经网络与机器学习实验室" }); }, [setAssistantContext]);
  useEffect(() => {
    if (tab !== "mlp") return;
    if (preserveNextResetRef.current) {
      preserveNextResetRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => resetMlp(), 0);
    return () => window.clearTimeout(timer);
  }, [tab, resetMlp]);
  useEffect(() => {
    if (tab === "mlp") drawBoundary();
  }, [theme, tab, drawBoundary]);

  const stepTrain = useCallback((epochs = 1) => {
    const startedAt = performance.now();
    let last = metrics;
    let nextEp = epoch;
    for (let i = 0; i < epochs; i++) {
      last = mlpRef.current.trainEpoch(dataRef.current, lr, l2);
      nextEp++;
    }
    setComputationMs(Math.round(performance.now() - startedAt));
    setEpoch(nextEp);
    setMetrics(last);
    setHistory((prev) => [...prev.slice(-60), { epoch: nextEp, trainLoss: last.trainLoss, valLoss: last.valLoss }]);
    drawBoundary();
  }, [epoch, lr, l2, metrics, drawBoundary]);

  useEffect(() => {
    if (!running || tab !== "mlp") return;
    const id = setInterval(() => stepTrain(4), Math.max(35, Math.round(180 / trainingSpeed)));
    return () => clearInterval(id);
  }, [running, tab, stepTrain, trainingSpeed]);

  const optRace = useMemo(() => runOptimizerRace(optSteps, optLr), [optLr, optSteps]);
  const kmeans = useMemo(() => runKMeans(clusterPts, kClusters, 16), [clusterPts, kClusters]);
  const dbscan = useMemo(() => runDbscan(clusterPts, dbscanEps, dbscanMinPoints), [clusterPts, dbscanEps, dbscanMinPoints]);

  const syncEditedTrainingData = useCallback((next: DataPoint2D[]) => {
    const startedAt = performance.now();
    dataRef.current = next;
    setDataPointCount(next.length);
    const currentMetrics = mlpRef.current.evaluate(next);
    setMetrics(currentMetrics);
    setHistory((prev) => [...prev.filter((point) => point.epoch !== epoch), { epoch, trainLoss: currentMetrics.trainLoss, valLoss: currentMetrics.valLoss }].slice(-61));
    setComputationMs(Math.round(performance.now() - startedAt));
    drawBoundary();
  }, [drawBoundary, epoch]);

  const handleMlpPointerDown = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const position = canvasPointerToData(event.currentTarget, event.clientX, event.clientY);
    const nearest = dataRef.current.reduce<{ index: number; distance: number } | null>((best, point, index) => {
      const distance = Math.hypot(point.x - position.x, point.y - position.y);
      return !best || distance < best.distance ? { index, distance } : best;
    }, null);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (nearest && nearest.distance < 0.12) {
      dragIndexRef.current = nearest.index;
      return;
    }
    const next = [...dataRef.current, { ...position, label: editingLabel, isVal: false }];
    dragIndexRef.current = next.length - 1;
    syncEditedTrainingData(next);
  }, [editingLabel, syncEditedTrainingData]);

  const handleMlpPointerMove = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    const index = dragIndexRef.current;
    if (index === null) return;
    const position = canvasPointerToData(event.currentTarget, event.clientX, event.clientY);
    const next = [...dataRef.current];
    next[index] = { ...next[index], ...position };
    syncEditedTrainingData(next);
  }, [syncEditedTrainingData]);

  const endMlpPointerEdit = useCallback((event: React.PointerEvent<HTMLCanvasElement>) => {
    dragIndexRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }, []);

  const handleClusterPointerDown = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    event.preventDefault();
    const point = svgPointerToChart(event.currentTarget, event.clientX, event.clientY);
    if (!point) return;
    const position = chartToData(point.x, point.y);
    const nearest = clusterPts.reduce<{ index: number; distance: number } | null>((best, candidate, index) => {
      const chart = dataToChart(candidate);
      const distance = Math.hypot(chart.x - point.x, chart.y - point.y);
      return !best || distance < best.distance ? { index, distance } : best;
    }, null);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (nearest && nearest.distance < 15) {
      clusterDragIndexRef.current = nearest.index;
      return;
    }
    const next = [...clusterPts, { ...position, label: 0, isVal: false }];
    clusterDragIndexRef.current = next.length - 1;
    setClusterPts(next);
  }, [clusterPts]);

  const handleClusterPointerMove = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    const index = clusterDragIndexRef.current;
    if (index === null) return;
    const point = svgPointerToChart(event.currentTarget, event.clientX, event.clientY);
    if (!point) return;
    const position = chartToData(point.x, point.y);
    setClusterPts((previous) => previous.map((candidate, candidateIndex) => candidateIndex === index ? { ...candidate, ...position } : candidate));
  }, []);

  const endClusterPointerEdit = useCallback((event: React.PointerEvent<SVGSVGElement>) => {
    clusterDragIndexRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }, []);

  const restoreDefaults = () => {
    setRunning(false);
    setDatasetKind("circle");
    setActivation("tanh");
    setH1(6);
    setH2(4);
    setLr(0.35);
    setL2(0.002);
    setTrainingSpeed(1);
    setEpoch(0);
    setHistory([]);
    setExperimentName("MLP 分类边界实验");
    setLearningNote("");
    setOptLr(0.24);
    setOptSteps(45);
    setKClusters(3);
    setClusterAlgorithm("kmeans");
    setClusterDatasetKind("xor");
    setClusterPts(generateDataset2D("xor", 90, 0.25));
    setDbscanEps(0.36);
    setDbscanMinPoints(4);
  };

  const captureExperiment = () => {
    const startedAt = performance.now();
    let inputJson: Record<string, unknown>;
    let configJson: Record<string, unknown>;
    let outputJson: Record<string, unknown>;
    let metricsJson: Record<string, unknown>;
    if (tab === "mlp") {
      const evaluated = mlpRef.current.evaluate(dataRef.current);
      inputJson = { points: dataRef.current, learningNote };
      configJson = { tab, datasetKind, activation, hiddenLayers: h2 > 0 ? [h1, h2] : [h1], learningRate: lr, l2, epoch };
      outputJson = { ...evaluated, history, weights: mlpRef.current.weights, biases: mlpRef.current.biases };
      metricsJson = { ...evaluated, epoch, computationMs };
    } else if (tab === "optimizer") {
      const result = runOptimizerRace(optSteps, optLr);
      const finalPoint = result.curves.at(-1);
      inputJson = { objective: "0.15x² + 2.8y²", initialPoint: [-3.2, 1.3], learningNote };
      configJson = { tab, learningRate: optLr, steps: optSteps };
      outputJson = result;
      metricsJson = { finalLosses: finalPoint ?? null, steps: optSteps };
    } else {
      const assignments = clusterAlgorithm === "kmeans" ? kmeans.assignments : dbscan.labels;
      inputJson = { points: clusterPts, learningNote };
      configJson = { tab, algorithm: clusterAlgorithm, datasetKind: clusterDatasetKind, k: kClusters, eps: dbscanEps, minPoints: dbscanMinPoints };
      outputJson = clusterAlgorithm === "kmeans" ? { assignments: kmeans.assignments, centroids: kmeans.centroids } : { ...dbscan };
      metricsJson = { algorithm: clusterAlgorithm, pointCount: clusterPts.length, clusterCount: clusterAlgorithm === "kmeans" ? kClusters : dbscan.clusterCount, noiseCount: clusterAlgorithm === "dbscan" ? dbscan.noiseCount : 0, assignedCount: assignments.length };
    }
    return {
      title: experimentName.trim() || `ML · ${tab}`,
      mode: "real_math",
      inputJson,
      configJson,
      outputJson,
      metricsJson,
      durationMs: Math.round(performance.now() - startedAt),
    };
  };

  const saveRun = async () => {
    try {
      const run = captureExperiment();
      const response = await fetch("/api/experiments/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ experimentSlug: "ml", ...run, relatedNodeSlug: "backprop-activations" }),
      });
      toast(response.ok ? "机器学习实验记录已保存" : "保存失败，请确认实验记录服务可用", response.ok ? "success" : "error");
    } catch {
      toast("保存失败，请稍后重试", "error");
    }
  };

  const exportRun = () => {
    const run = captureExperiment();
    const blob = new Blob([JSON.stringify({ ...run, experimentSlug: "ml", createdAt: new Date().toISOString() }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ai-nexus-ml-${tab}-${Date.now()}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("机器学习实验 JSON 已导出", "success");
  };

  const applySavedRun = useCallback((run: ExperimentRunRecord) => {
    const config = run.configJson;
    const input = run.inputJson;
    const output = run.outputJson;
    const readNumber = (key: string, fallback: number, min: number, max: number) => {
      const value = config[key];
      return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
    };
    const restoredTab = config.tab === "optimizer" || config.tab === "cluster" ? config.tab : "mlp";
    const restoredDataset = ["circle", "xor", "gaussian", "spiral"].includes(String(config.datasetKind)) ? config.datasetKind as DatasetKind : "circle";
    const restoredActivation = ["tanh", "relu", "sigmoid"].includes(String(config.activation)) ? config.activation as ActivationKind : "tanh";
    const restoredLayers = Array.isArray(config.hiddenLayers) ? config.hiddenLayers.filter((width): width is number => typeof width === "number" && Number.isFinite(width)).map((width) => Math.max(1, Math.min(10, Math.floor(width)))) : [6, 4];
    const points = Array.isArray(input.points) ? input.points.filter(isDataPoint).slice(0, 1000) : [];
    const restoredPoints = points.length ? points : generateDataset2D(restoredDataset, 150, 0.14);
    setRunning(false);
    setExperimentName(run.title);
    setLearningNote(typeof input.learningNote === "string" ? input.learningNote.slice(0, 500) : "");
    setDatasetKind(restoredDataset);
    setActivation(restoredActivation);
    setH1(restoredLayers[0] ?? 6);
    setH2(restoredLayers[1] ?? 0);
    if (restoredTab === "mlp") {
      setLr(readNumber("learningRate", lr, 0.02, 1.2));
      setL2(readNumber("l2", l2, 0, 0.05));
    }
    if (restoredTab === "optimizer") {
      setOptLr(readNumber("learningRate", optLr, 0.05, 0.34));
      setOptSteps(Math.floor(readNumber("steps", optSteps, 1, 60)));
    }
    if (restoredTab === "cluster") {
      setKClusters(Math.floor(readNumber("k", kClusters, 2, 6)));
      setDbscanEps(readNumber("eps", dbscanEps, 0.08, 0.8));
      setDbscanMinPoints(Math.floor(readNumber("minPoints", dbscanMinPoints, 2, 10)));
      setClusterAlgorithm(config.algorithm === "dbscan" ? "dbscan" : "kmeans");
    }
    if (["circle", "xor", "gaussian", "spiral"].includes(String(config.datasetKind))) setClusterDatasetKind(config.datasetKind as DatasetKind);
    if (points.length) setClusterPts(points);
    if (restoredTab === "mlp") {
      const model = new MiniMLP(restoredLayers, restoredActivation);
      if (isNumberTensor(output.weights) && isNumberMatrix(output.biases)) model.restoreParameters(output.weights, output.biases);
      mlpRef.current = model;
      dataRef.current = restoredPoints;
      setDataPointCount(restoredPoints.length);
      const restoredEpoch = Math.floor(readNumber("epoch", 0, 0, 1_000_000));
      const currentMetrics = model.evaluate(restoredPoints);
      setEpoch(restoredEpoch);
      setMetrics(currentMetrics);
      setHistory(Array.isArray(output.history) ? output.history.filter((point): point is { epoch: number; trainLoss: number; valLoss: number } => typeof point === "object" && point !== null && typeof (point as Record<string, unknown>).epoch === "number" && typeof (point as Record<string, unknown>).trainLoss === "number" && typeof (point as Record<string, unknown>).valLoss === "number").slice(-61) : [{ epoch: restoredEpoch, trainLoss: currentMetrics.trainLoss, valLoss: currentMetrics.valLoss }]);
      setComputationMs(Math.floor(typeof run.metricsJson.computationMs === "number" ? Math.max(0, run.metricsJson.computationMs) : 0));
      preserveNextResetRef.current = true;
    }
    setTab(restoredTab);
    setTimeout(drawBoundary, 0);
  }, [dbscanEps, dbscanMinPoints, drawBoundary, kClusters, l2, lr, optLr, optSteps]);
  useExperimentRunRestore("ml", applySavedRun);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link> / <Link href="/knowledge/backprop-activations" className="hover:text-[var(--accent-text)]">关联文档：反向传播与激活函数</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · ML</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.7 神经网络与机器学习实验室</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">浏览器端真实反向传播训练 MLP，并对比优化器收敛路径与 K-Means / DBSCAN 聚类。分类、优化和聚类均在本地数学引擎计算。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <input aria-label="实验名称" value={experimentName} onChange={(event) => setExperimentName(event.target.value)} maxLength={120} className="w-52 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[10px]" placeholder="实验名称" />
            <input aria-label="学习备注" value={learningNote} onChange={(event) => setLearningNote(event.target.value)} maxLength={500} className="min-w-52 flex-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[10px]" placeholder="学习备注（保存到记录）" />
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap justify-end gap-1.5">
            <button type="button" onClick={restoreDefaults} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[10px] font-medium"><RotateCcw className="h-3 w-3" />默认参数</button>
            <button type="button" onClick={saveRun} className="inline-flex items-center gap-1 rounded border border-[var(--accent)] bg-[var(--accent)] px-2.5 py-1.5 text-[10px] font-medium text-white"><Save className="h-3 w-3" />保存</button>
            <button type="button" onClick={exportRun} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[10px] font-medium"><Download className="h-3 w-3" />导出 JSON</button>
          </div>
          <div className="flex flex-wrap justify-end gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 text-xs">
            {[
              { id: "mlp", label: "MLP 分类边界" },
              { id: "optimizer", label: "优化器对比" },
              { id: "cluster", label: "K-Means / DBSCAN" },
            ].map((t) => (
              <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => { setRunning(false); setTab(t.id as typeof tab); }} className={`rounded px-3 py-1.5 font-medium ${tab === t.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)]"}`}>
                {t.label}
              </button>
            ))}
          </div>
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
              <button type="button" onClick={resetMlp} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5" title="重新初始化网络并重置 Epoch"><RotateCcw className="h-3.5 w-3.5" /></button>
            </div>
            <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
              <div className="mb-1.5 flex items-center justify-between"><span className="font-semibold">训练速度</span><span className="font-mono">{trainingSpeed}×</span></div>
              <input id="ml-training-speed" aria-label="训练播放速度" type="range" min={1} max={5} step={1} value={trainingSpeed} onChange={(event) => setTrainingSpeed(Number(event.target.value))} className="w-full accent-[var(--accent)]" />
              <div className="mt-1 text-[9px] text-[var(--text-muted)]">自动训练按真实 Epoch 更新，不使用假数据动画。</div>
            </div>
            <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2"><span className="font-semibold">编辑训练样本</span><span className="font-mono text-[9px]">{dataPointCount} 点</span></div>
              <div className="mb-2 flex gap-1.5">
                {([0, 1] as const).map((label) => <button key={label} type="button" aria-pressed={editingLabel === label} onClick={() => setEditingLabel(label)} className={`flex-1 rounded border px-2 py-1 text-[9px] font-medium ${editingLabel === label ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] text-[var(--text-secondary)]"}`}>新点类别 {label}</button>)}
              </div>
              <p className="flex items-center gap-1 text-[9px] leading-relaxed text-[var(--text-muted)]"><Plus className="h-3 w-3 shrink-0" />空白处添加所选类别；拖动点修改坐标，误差与边界即时重算。</p>
            </div>
            <div>
              <label htmlFor="ml-dataset-kind" className="mb-1 block font-semibold">二维数据集</label>
              <select id="ml-dataset-kind" value={datasetKind} onChange={(e) => setDatasetKind(e.target.value as DatasetKind)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="circle">同心圆 (Circle · 非线性)</option>
                <option value="xor">异或 (XOR)</option>
                <option value="gaussian">双高斯 (线性可分)</option>
                <option value="spiral">双螺旋 (Spiral · 困难)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ml-activation" className="mb-1 block font-semibold">激活函数</label>
              <select id="ml-activation" value={activation} onChange={(e) => setActivation(e.target.value as ActivationKind)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="tanh">Tanh</option>
                <option value="relu">ReLU</option>
                <option value="sigmoid">Sigmoid</option>
              </select>
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="ml-hidden-layer-1">隐藏层 1 神经元</label><span className="font-mono">{h1}</span></div>
              <input id="ml-hidden-layer-1" type="range" min={1} max={10} value={h1} onChange={(e) => setH1(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="ml-hidden-layer-2">隐藏层 2 神经元 (0=关闭)</label><span className="font-mono">{h2}</span></div>
              <input id="ml-hidden-layer-2" type="range" min={0} max={10} value={h2} onChange={(e) => setH2(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="ml-learning-rate">学习率 (LR)</label><span className="font-mono">{lr.toFixed(2)}</span></div>
              <input id="ml-learning-rate" type="range" min={0.02} max={1.2} step={0.02} value={lr} onChange={(e) => setLr(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <div>
              <div className="flex justify-between mb-1"><label htmlFor="ml-l2-regularization">L2 正则系数 λ</label><span className="font-mono">{l2.toFixed(3)}</span></div>
              <input id="ml-l2-regularization" type="range" min={0} max={0.05} step={0.002} value={l2} onChange={(e) => setL2(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
            </div>
            <p className="text-[9px] leading-relaxed text-[var(--text-muted)]">数据集、激活函数或网络宽度变化会重新初始化当前网络；学习率和 L2 在下一次 Epoch 生效。面板显示的结构即当前计算结构。</p>
            <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono space-y-1">
              <div className="flex justify-between"><span>Epoch</span><strong>{epoch}</strong></div>
              <div className="flex justify-between"><span>Train Loss</span><strong className="text-[var(--accent-text)]">{metrics.trainLoss}</strong></div>
              <div className="flex justify-between"><span>Val Loss</span><strong className="text-[var(--danger)]">{metrics.valLoss}</strong></div>
              <div className="flex justify-between"><span>Train Acc</span><strong className="text-[var(--success)]">{metrics.acc}%</strong></div>
              <div className="flex justify-between"><span>最后一步耗时</span><strong>{computationMs} ms</strong></div>
            </div>
          </aside>

          <div className="lg:col-span-9 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 flex flex-col items-center">
              <div className="mb-2 w-full flex justify-between text-xs">
                <span className="font-semibold">实时决策边界 (2 → {h1}{h2 > 0 ? ` → ${h2}` : ""} → 1)</span>
                <span className="text-[10.5px] text-[var(--text-muted)]">黑边=验证集</span>
              </div>
              <canvas ref={canvasRef} width={340} height={340} aria-label="分类决策边界数据点画布；点击空白处添加样本，拖动已有样本调整位置" onPointerDown={handleMlpPointerDown} onPointerMove={handleMlpPointerMove} onPointerUp={endMlpPointerEdit} onPointerCancel={endMlpPointerEdit} className="max-w-full touch-none select-none cursor-crosshair rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)]" />
            </div>
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
              <h3 className="text-xs font-semibold mb-2">Train vs Val Loss 曲线（观察欠拟合与过拟合）</h3>
              <div className="h-[320px] w-full">
                {mounted && (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={history}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                      <XAxis dataKey="epoch" tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
                      <YAxis tick={{ fill: "var(--text-muted)", fontSize: 10 }} />
                      <Tooltip contentStyle={{ backgroundColor: "var(--surface-overlay)", borderColor: "var(--border-strong)", color: "var(--text-primary)", fontSize: 11 }} />
                      <Legend formatter={(value) => <span className="text-[var(--text-secondary)]">{value}</span>} wrapperStyle={{ fontSize: 11 }} />
                      <Line type="monotone" dataKey="trainLoss" name="Train Loss" stroke="var(--chart-4)" dot={false} strokeWidth={2} />
                      <Line type="monotone" dataKey="valLoss" name="Val Loss" stroke="var(--danger)" dot={false} strokeWidth={2} />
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
            <div className="grid gap-2 text-xs sm:grid-cols-2">
              <div><label htmlFor="ml-optimizer-learning-rate">Learning rate = <strong className="font-mono">{optLr.toFixed(2)}</strong></label><input id="ml-optimizer-learning-rate" type="range" min={0.05} max={0.34} step={0.01} value={optLr} onChange={(e) => setOptLr(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" /></div>
              <div><label htmlFor="ml-optimizer-step-count">重算前 N 步 = <strong className="font-mono">{optSteps}</strong></label><input id="ml-optimizer-step-count" type="range" min={1} max={60} step={1} value={optSteps} onChange={(e) => setOptSteps(Number(e.target.value))} className="mt-1 w-full accent-[var(--accent)]" /></div>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="h-[300px] w-full">
              <div className="mb-1 text-[10px] font-semibold">真实计算损失轨迹 · 展示 {optRace.curves.length} 步</div>
              {mounted && (
                <ResponsiveContainer width="100%" height="94%">
                  <LineChart data={optRace.curves}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                    <XAxis dataKey="step" tick={{ fill: "var(--text-muted)", fontSize: 9 }} />
                    <YAxis tick={{ fill: "var(--text-muted)", fontSize: 9 }} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--surface-overlay)", borderColor: "var(--border-strong)", color: "var(--text-primary)", fontSize: 11 }} />
                    <Legend formatter={(value) => <span className="text-[var(--text-secondary)]">{value}</span>} />
                    <Line type="monotone" dataKey="sgd" name="SGD" stroke="var(--danger)" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="momentum" name="SGD + Momentum" stroke="var(--chart-3)" dot={false} strokeWidth={2} />
                    <Line type="monotone" dataKey="adamw" name="AdamW" stroke="var(--chart-2)" dot={false} strokeWidth={2.5} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
            <div>
              <div className="mb-1 text-[10px] font-semibold">参数空间轨迹 · 等高线来自 f(x,y)</div>
              <svg viewBox="0 0 560 320" role="img" aria-label="SGD、Momentum 和 AdamW 在二次损失面上的已计算参数轨迹" className="h-[300px] w-full rounded border border-[var(--border-default)] bg-tech-dots">
                {[0.25, 0.6, 1.4, 3.2, 6].map((level) => <ellipse key={level} cx="280" cy="160" rx={Math.sqrt(level / 0.15) / 7 * 520} ry={Math.sqrt(level / 2.8) / 3.2 * 280} fill="none" stroke="var(--chart-grid)" strokeWidth="1" />)}
                {(["sgd", "momentum", "adamw"] as const).map((key) => {
                  const colors = { sgd: "var(--danger)", momentum: "var(--chart-3)", adamw: "var(--chart-2)" };
                  const coords = optRace.trajectories[key].map(([x, y]) => `${((x + 3.5) / 7) * 520 + 20},${((1.6 - y) / 3.2) * 280 + 20}`).join(" ");
                  const last = optRace.trajectories[key].at(-1) ?? [0, 0];
                  return <g key={key}><polyline points={coords} fill="none" stroke={colors[key]} strokeWidth="2.5" strokeLinejoin="round" /><circle cx={((last[0] + 3.5) / 7) * 520 + 20} cy={((1.6 - last[1]) / 3.2) * 280 + 20} r="4.5" fill={colors[key]} /></g>;
                })}
                <text x="530" y="308" textAnchor="end" fontSize="9" fill="var(--text-muted)">x parameter →</text>
                <text x="16" y="16" fontSize="9" fill="var(--text-muted)">y</text>
              </svg>
              <p className="mt-1 text-[9px] text-[var(--text-muted)]">滑动步数会重新运行公式并更新位置；轨迹为计算结果，不是时间驱动动画。</p>
            </div>
          </div>
        </div>
      )}

      {tab === "cluster" && (
        <div className="grid gap-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{clusterAlgorithm === "kmeans" ? "K-Means · 逐点分配与质心更新" : "DBSCAN · 密度连通与噪声识别"}</h2>
              <span className="text-[9px] text-[var(--text-muted)]">画布可编辑 · 拖动点或点击空白添加点</span>
            </div>
            <svg viewBox="0 0 560 320" role="img" aria-label={`${clusterAlgorithm === "kmeans" ? "K-Means" : "DBSCAN"} 聚类画布，可拖动样本或点击添加`} onPointerDown={handleClusterPointerDown} onPointerMove={handleClusterPointerMove} onPointerUp={endClusterPointerEdit} onPointerCancel={endClusterPointerEdit} className="h-[320px] w-full touch-none cursor-crosshair rounded border border-[var(--border-default)] bg-tech-dots">
              {clusterPts.map((point, index) => {
                const { x, y } = dataToChart(point);
                const clusterId = clusterAlgorithm === "kmeans" ? kmeans.assignments[index] : dbscan.labels[index];
                const color = clusterId < 0 ? "var(--text-muted)" : CLUSTER_COLORS[clusterId % CLUSTER_COLORS.length];
                const isCore = clusterAlgorithm === "dbscan" && dbscan.coreIndices.includes(index);
                return <circle key={index} cx={x} cy={y} r={isCore ? 6 : 4.5} fill={color} stroke={isCore ? "var(--foreground)" : "var(--bg-canvas)"} strokeWidth={isCore ? 1.7 : 0.8} opacity={clusterId < 0 ? 0.68 : 0.9} />;
              })}
              {clusterAlgorithm === "kmeans" && kmeans.centroids.map((centroid, index) => {
                const { x, y } = dataToChart(centroid);
                return <g key={index} transform={`translate(${x},${y})`}><circle r={10} fill="var(--bg-canvas)" stroke={CLUSTER_COLORS[index % CLUSTER_COLORS.length]} strokeWidth={2.5} /><text textAnchor="middle" dy="4" fontSize={12} fontWeight={800} fill={CLUSTER_COLORS[index % CLUSTER_COLORS.length]}>C{index + 1}</text></g>;
              })}
            </svg>
          </div>
          <aside className="space-y-3 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs">
            <div><label htmlFor="ml-cluster-algorithm" className="mb-1 block font-semibold">聚类算法</label><select id="ml-cluster-algorithm" value={clusterAlgorithm} onChange={(event) => setClusterAlgorithm(event.target.value as typeof clusterAlgorithm)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5"><option value="kmeans">K-Means · 指定 K</option><option value="dbscan">DBSCAN · 密度聚类</option></select></div>
            <div><label htmlFor="ml-cluster-dataset" className="mb-1 block font-semibold">数据分布</label><select id="ml-cluster-dataset" value={clusterDatasetKind} onChange={(event) => { const nextKind = event.target.value as DatasetKind; setClusterDatasetKind(nextKind); setClusterPts(generateDataset2D(nextKind, 90, 0.25)); }} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5"><option value="circle">同心圆</option><option value="xor">XOR 四象限</option><option value="gaussian">双高斯</option><option value="spiral">双螺旋</option></select></div>
            {clusterAlgorithm === "kmeans" ? (
              <div><div className="mb-1 flex justify-between"><label htmlFor="ml-cluster-count">聚类数 K</label><strong className="font-mono text-[var(--accent-text)]">{kClusters}</strong></div><input id="ml-cluster-count" type="range" min={2} max={6} value={kClusters} onChange={(event) => setKClusters(Number(event.target.value))} className="w-full accent-[var(--accent)]" /><p className="mt-1 text-[9px] text-[var(--text-muted)]">最近质心分配 → 均值更新，重复 16 轮。</p></div>
            ) : (
              <>
                <div><div className="mb-1 flex justify-between"><label htmlFor="ml-dbscan-eps">邻域半径 ε</label><strong className="font-mono">{dbscanEps.toFixed(2)}</strong></div><input id="ml-dbscan-eps" type="range" min={0.08} max={0.8} step={0.02} value={dbscanEps} onChange={(event) => setDbscanEps(Number(event.target.value))} className="w-full accent-[var(--accent)]" /></div>
                <div><div className="mb-1 flex justify-between"><label htmlFor="ml-dbscan-min-points">最少邻居点</label><strong className="font-mono">{dbscanMinPoints}</strong></div><input id="ml-dbscan-min-points" type="range" min={2} max={10} step={1} value={dbscanMinPoints} onChange={(event) => setDbscanMinPoints(Number(event.target.value))} className="w-full accent-[var(--accent)]" /></div>
                <p className="text-[9px] text-[var(--text-muted)]">DBSCAN 按二维欧氏距离划分核心点、边界点和噪声点；灰色为噪声，描边点为核心点。</p>
              </>
            )}
            <div className="grid grid-cols-2 gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 font-mono">
              <div><div className="text-[9px] text-[var(--text-muted)]">样本数</div><strong>{clusterPts.length}</strong></div>
              <div><div className="text-[9px] text-[var(--text-muted)]">簇数</div><strong>{clusterAlgorithm === "kmeans" ? kmeans.centroids.length : dbscan.clusterCount}</strong></div>
              {clusterAlgorithm === "dbscan" && <div className="col-span-2"><div className="text-[9px] text-[var(--text-muted)]">噪声点</div><strong>{dbscan.noiseCount}</strong></div>}
            </div>
            <p className="text-[9px] leading-relaxed text-[var(--text-muted)]">无监督聚类不会读取样本类别标签；添加点后，当前算法会根据坐标重新计算。结果只代表本地二维教学数据。</p>
          </aside>
        </div>
      )}
    </div>
  );
}
