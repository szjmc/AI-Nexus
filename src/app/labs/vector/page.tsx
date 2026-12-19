"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Save, Info, ChevronRight, ChevronLeft, Play, Pause, RotateCcw, Download, Plus, Minus } from "lucide-react";
import { runVectorLab, EMBEDDING_MODELS } from "@/lib/engines/vector-engine";
import { useApp } from "@/components/providers";
import { useExperimentRunRestore, type ExperimentRunRecord } from "@/lib/use-experiment-run-restore";

const DEFAULT_QUERY = "如何减少大模型推理显存和 KV Cache？";
const DEFAULT_DOCS = [
  "Transformer 使用多头自注意力机制并行建模长距离依赖",
  "GQA 和 MLA 可以大幅降低大模型推理期的 KV Cache 显存",
  "RAG 混合检索结合 BM25 与 Dense 向量并使用 RRF 融合排序",
  "Cross-Encoder Reranker 对 Query 和文档联合打分提升精排精度",
  "MCP 模型上下文协议基于 JSON-RPC 标准化 Agent 工具调用",
  "Agent Skills 通过 SKILL.md 实现三层渐进式披露节省上下文",
  "LoRA 冻结原权重并训练低秩矩阵 BA 降低大模型微调显存",
  "QLoRA 引入 NF4 4-bit 量化与分页优化器进一步压缩显存",
  "vLLM 通过 PagedAttention 虚拟内存分页消除 KV 碎片",
  "XGBoost 和 LightGBM 在结构化表格分类预测中表现优异",
];

export default function VectorLabPage() {
  const { setAssistantContext, toast } = useApp();
  const [docsText, setDocsText] = useState(DEFAULT_DOCS.join("\n"));
  const [query, setQuery] = useState(DEFAULT_QUERY);
  const [modelId, setModelId] = useState(EMBEDDING_MODELS[0].id);
  const [embeddingMode, setEmbeddingMode] = useState<"teaching" | "real">("teaching");
  const [metric, setMetric] = useState<"cosine" | "euclidean" | "dot">("cosine");
  const [topK, setTopK] = useState(3);
  const [learningNote, setLearningNote] = useState("");
  const [tab, setTab] = useState<"pca2d" | "pca3d" | "tsne" | "umap" | "matrix" | "hnsw">("pca2d");
  const [yaw, setYaw] = useState(0.55);
  const [hnswStep, setHnswStep] = useState<number | null>(0);
  const [hnswPlaying, setHnswPlaying] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pointOffsets, setPointOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const [selectedPointId, setSelectedPointId] = useState("Q");
  const draggingPointRef = useRef<string | null>(null);
  const projectionRef = useRef<SVGGElement | null>(null);

  const docs = useMemo(() => docsText.split("\n").map((s) => s.trim()).filter(Boolean), [docsText]);
  const res = useMemo(() => runVectorLab(docs, query, modelId, topK, metric), [docs, query, modelId, topK, metric]);
  const topSet = useMemo(() => new Set(res.topKIds), [res.topKIds]);

  const lastHnswStep = Math.max(0, res.hnsw.steps.length - 1);
  const activeHnswStep = Math.min(hnswStep ?? lastHnswStep, lastHnswStep);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "vector", title: "Embedding 与向量检索实验室", snippet: `Query="${query}", model=${modelId}, metric=${metric}` });
  }, [query, modelId, metric, setAssistantContext]);

  useEffect(() => {
    if (!hnswPlaying) return;
    const timer = window.setTimeout(() => {
      if (activeHnswStep >= lastHnswStep) setHnswPlaying(false);
      else setHnswStep(activeHnswStep + 1);
    }, 720 / playbackSpeed);
    return () => window.clearTimeout(timer);
  }, [activeHnswStep, hnswPlaying, lastHnswStep, playbackSpeed]);

  const sortedPoints = useMemo(() => [...res.points].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)), [res.points]);

  const applySavedRun = useCallback((run: ExperimentRunRecord) => {
    const input = run.inputJson;
    const config = run.configJson;
    if (typeof input.query === "string") setQuery(input.query);
    setLearningNote(typeof input.learningNote === "string" ? input.learningNote : "");
    if (Array.isArray(input.documents)) setDocsText(input.documents.filter((document): document is string => typeof document === "string").join("\n"));
    if (typeof config.modelId === "string" && EMBEDDING_MODELS.some((model) => model.id === config.modelId)) setModelId(config.modelId);
    if (config.metric === "cosine" || config.metric === "euclidean" || config.metric === "dot") setMetric(config.metric);
    if (typeof config.topK === "number" && Number.isFinite(config.topK)) setTopK(Math.max(1, Math.min(10, Math.floor(config.topK))));
    setEmbeddingMode("teaching");
    setHnswPlaying(false);
    setHnswStep(0);
    setPointOffsets({});
    setSelectedPointId("Q");
  }, []);
  useExperimentRunRestore("vector", applySavedRun);

  // Project calculated vectors to an exploratory SVG plane. Dragging a node changes only its view offset.
  const projectedBase = useMemo(() => {
    const all = [res.queryPoint, ...res.points];
    const coords = all.map((p) => {
      if (tab === "pca3d") {
        const [x, y, z] = p.pca3d;
        const rx = x * Math.cos(yaw) + z * Math.sin(yaw);
        const ry = y * 0.88 - (-x * Math.sin(yaw) + z * Math.cos(yaw)) * 0.35;
        return { p, x: rx, y: ry };
      }
      if (tab === "tsne") return { p, x: p.tsne2d[0], y: p.tsne2d[1] };
      if (tab === "umap") return { p, x: p.umap2d[0], y: p.umap2d[1] };
      return { p, x: p.pca2d[0], y: p.pca2d[1] };
    });
    const xs = coords.map((c) => c.x);
    const ys = coords.map((c) => c.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);
    return coords.map((c) => ({
      ...c,
      sx: 70 + ((c.x - minX) / (maxX - minX)) * 520,
      sy: 350 - ((c.y - minY) / (maxY - minY)) * 300,
    }));
  }, [res, tab, yaw]);
  const projected = useMemo(() => projectedBase.map((point) => {
    const offset = pointOffsets[point.p.id] ?? { x: 0, y: 0 };
    return { ...point, sx: point.sx + offset.x, sy: point.sy + offset.y };
  }), [pointOffsets, projectedBase]);

  const qSvg = projected[0];
  const selectedPoint = [res.queryPoint, ...res.points].find((point) => point.id === selectedPointId) ?? res.queryPoint;

  const handleProjectionPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const pointId = draggingPointRef.current;
    const group = projectionRef.current;
    const transform = group?.getScreenCTM();
    const base = projectedBase.find((point) => point.p.id === pointId);
    if (!pointId || !group || !transform || !base) return;
    const svgPoint = group.ownerSVGElement?.createSVGPoint();
    if (!svgPoint) return;
    svgPoint.x = event.clientX;
    svgPoint.y = event.clientY;
    const local = svgPoint.matrixTransform(transform.inverse());
    setPointOffsets((current) => ({ ...current, [pointId]: { x: local.x - base.sx, y: local.y - base.sy } }));
  };

  const resetLab = () => {
    setHnswPlaying(false);
    setDocsText(DEFAULT_DOCS.join("\n"));
    setQuery(DEFAULT_QUERY);
    setModelId(EMBEDDING_MODELS[0].id);
    setEmbeddingMode("teaching");
    setMetric("cosine");
    setTopK(3);
    setLearningNote("");
    setTab("pca2d");
    setYaw(0.55);
    setHnswStep(0);
    setZoom(1);
    setPointOffsets({});
    setSelectedPointId("Q");
  };

  const exportRun = () => {
    const payload = { experiment: "vector", exportedAt: new Date().toISOString(), input: { query, documents: docs, learningNote }, config: { embeddingMode, modelId, metric, topK }, result: { topK: sortedPoints.slice(0, topK), varianceExplained: res.varianceExplained, hnsw: res.hnsw } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ai-nexus-vector-${Date.now()}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const saveRun = async () => {
    const startedAt = performance.now();
    runVectorLab(docs, query, modelId, topK, metric);
    const calculationDurationMs = Math.round(performance.now() - startedAt);
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "vector",
        title: `向量检索 · ${query.slice(0, 16)} (${metric})`,
        mode: "educational_sim",
        inputJson: { query, documents: docs, learningNote },
        configJson: { embeddingMode, modelId, metric, topK },
        outputJson: { model: res.model, dimension: res.dim, queryEmbedding: res.queryPoint.vector, rankings: sortedPoints.slice(0, topK).map((point) => ({ id: point.id, label: point.label, vector: point.vector, cosine: point.cosine, euclidean: point.euclidean, dot: point.dot, rank: point.rank })), pairwiseCosine: res.pairwiseCosine, varianceExplained: res.varianceExplained, hnsw: res.hnsw },
        metricsJson: { top1Cosine: sortedPoints[0]?.cosine ?? 0 },
        durationMs: calculationDurationMs,
        relatedNodeSlug: "embedding",
      }),
    });
    toast(r.ok ? "实验记录已保存" : "保存失败", r.ok ? "success" : "error");
  };

  return (
    <div className="mx-auto max-w-[1520px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link> / <Link href="/knowledge/hnsw-vector-index" className="hover:text-[var(--accent-text)]">关联文档：HNSW 与向量索引</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · VECTOR</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.2 Embedding 与向量检索实验室</h1>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <Info className="h-3.5 w-3.5 text-[var(--accent)] shrink-0" /> {res.modeNote}
          </p>
          <input aria-label="Embedding 学习备注" value={learningNote} onChange={(event) => setLearningNote(event.target.value)} maxLength={500} placeholder="学习备注（随实验记录保存）" className="mt-2 w-full max-w-xl rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[10px]" />
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={resetLab} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)]"><RotateCcw className="h-3.5 w-3.5" />恢复默认</button>
          <button type="button" onClick={exportRun} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)]"><Download className="h-3.5 w-3.5" />导出</button>
          <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]"><Save className="h-3.5 w-3.5" />保存实验记录</button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2 text-[10px] text-[var(--text-secondary)]">
          <span className={`h-2 w-2 rounded-full ${hnswPlaying ? "animate-pulse bg-[var(--success)]" : "bg-[var(--border-strong)]"}`} />
          <span className="font-semibold">{hnswPlaying ? "HNSW 逐跳执行中" : `HNSW ${activeHnswStep + 1}/${res.hnsw.steps.length || 0}`}</span>
          <span className="hidden text-[var(--text-muted)] sm:inline">· 参数修改后立即使用当前向量重新计算</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1.5 rounded border border-[var(--border-default)] px-2 py-1 text-[9px] text-[var(--text-muted)]">速度 {playbackSpeed.toFixed(2)}×<input aria-label="HNSW 执行速度" type="range" min={0.5} max={2} step={0.25} value={playbackSpeed} onChange={(event) => setPlaybackSpeed(Number(event.target.value))} className="w-16 accent-[var(--accent)]" /></label>
          <button type="button" onClick={() => { setTab("hnsw"); setHnswStep(0); setHnswPlaying(true); }} className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--accent-foreground)]"><Play className="h-3 w-3" />运行</button>
          <button type="button" onClick={() => setHnswPlaying(false)} disabled={!hnswPlaying} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[10px] disabled:opacity-40"><Pause className="h-3 w-3" />暂停</button>
          <button type="button" onClick={() => { setTab("hnsw"); setHnswPlaying(false); setHnswStep(Math.min(lastHnswStep, activeHnswStep + 1)); }} disabled={activeHnswStep >= lastHnswStep} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[10px] disabled:opacity-40">单步 <ChevronRight className="h-3 w-3" /></button>
          <button type="button" onClick={() => { setHnswPlaying(false); setHnswStep(0); }} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[10px]"><RotateCcw className="h-3 w-3" />重置路径</button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4 space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <label htmlFor="vector-query" className="mb-1 block text-xs font-semibold">查询文本 (Query)</label>
            <input id="vector-query" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none" />
          </div>
          <div>
            <label htmlFor="vector-documents" className="mb-1 block text-xs font-semibold">候选文档库（每行 1 条，最多 16 条）</label>
            <textarea id="vector-documents" rows={9} value={docsText} onChange={(e) => setDocsText(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-xs leading-relaxed focus:border-[var(--accent)] focus:outline-none" />
          </div>
          <div>
            <label htmlFor="vector-embedding-mode" className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">向量生成模式</label>
            <select id="vector-embedding-mode" value={embeddingMode} onChange={(event) => setEmbeddingMode(event.target.value as "teaching" | "real")} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
              <option value="teaching">教学模拟向量（当前）</option>
              <option value="real" disabled>真实 Embedding 服务（未配置）</option>
            </select>
            <p className="mt-1 text-[9px] leading-relaxed text-[var(--text-muted)]">当前 BGE / OpenAI / E5 选项均为带语义子空间的确定性教学模拟；不会伪装成真实模型 API 输出。</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="vector-embedding-model" className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">Embedding 模型</label>
              <select id="vector-embedding-model" value={modelId} onChange={(e) => setModelId(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
                {EMBEDDING_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="vector-similarity-metric" className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">排序度量</label>
              <select id="vector-similarity-metric" value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
                <option value="cosine">余弦相似度 (Cosine)</option>
                <option value="dot">点积 (Inner Product)</option>
                <option value="euclidean">欧氏距离 (L2)</option>
              </select>
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1"><label htmlFor="vector-top-k">Top-K 召回数量</label><span className="font-mono font-semibold text-[var(--accent-text)]">K = {topK}</span></div>
            <input id="vector-top-k" type="range" min={1} max={Math.max(1, docs.length)} value={topK} onChange={(e) => setTopK(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-2">
            <div className="flex flex-wrap gap-1">
              {[
                { id: "pca2d", label: "PCA 2D 投影" },
                { id: "pca3d", label: "PCA 3D 旋转视图" },
                { id: "tsne", label: "小样本 t-SNE" },
                { id: "umap", label: "UMAP 模糊图" },
                { id: "matrix", label: "两两余弦矩阵" },
                { id: "hnsw", label: "HNSW 分层图索引演示" },
              ].map((t) => (
                <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id as typeof tab)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === t.id ? "bg-[var(--accent)] text-white" : "border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {tab === "pca2d" || tab === "pca3d" ? `方差解释率：PC1 ${res.varianceExplained[0]}% · PC2 ${res.varianceExplained[1]}% · PC3 ${res.varianceExplained[2]}%` : tab === "tsne" ? "精确小样本 t-SNE · 仅适用于当前轻量文档集" : tab === "umap" ? "基于 fuzzy kNN graph 的教学 UMAP 投影" : "相似度与 HNSW 使用高维向量，不受投影拖动影响"}
            </span>
          </div>

          {(tab === "pca2d" || tab === "pca3d" || tab === "tsne" || tab === "umap") && (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
              {tab === "pca3d" && (
                <div className="mb-2 flex items-center gap-3 text-xs">
                  <label htmlFor="vector-yaw" className="text-[var(--text-muted)]">旋转视角 Yaw</label>
                  <input id="vector-yaw" type="range" min={-3.14} max={3.14} step={0.05} value={yaw} onChange={(e) => setYaw(Number(e.target.value))} className="w-48 accent-[var(--accent)]" />
                </div>
              )}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
                <span>点选查看向量 · 拖动只调整投影布局，不改变原始 Embedding · 滚轮缩放</span>
                <div className="flex items-center gap-1.5">
                  <button type="button" aria-label="缩小向量空间" onClick={() => setZoom((value) => Math.max(0.65, Number((value - 0.15).toFixed(2))))} className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"><Minus className="h-3 w-3" /></button>
                  <span className="w-10 text-center font-mono">{Math.round(zoom * 100)}%</span>
                  <button type="button" aria-label="放大向量空间" onClick={() => setZoom((value) => Math.min(2.5, Number((value + 0.15).toFixed(2))))} className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-1"><Plus className="h-3 w-3" /></button>
                  <button type="button" onClick={() => { setZoom(1); setPointOffsets({}); }} className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1">重置视图</button>
                </div>
              </div>
              <svg
                viewBox="0 0 660 390"
                onPointerMove={handleProjectionPointerMove}
                onPointerUp={() => { draggingPointRef.current = null; }}
                onPointerLeave={() => { draggingPointRef.current = null; }}
                onWheel={(event) => { event.preventDefault(); setZoom((value) => Math.max(0.65, Math.min(2.5, Number((value + (event.deltaY < 0 ? 0.08 : -0.08)).toFixed(2))))); }}
                className="h-[320px] w-full touch-none select-none rounded bg-tech-dots"
                role="img"
                aria-label={`${tab === "tsne" ? "t-SNE" : tab === "umap" ? "UMAP" : "PCA"} 向量空间投影；可选中并拖动文档点`}
              >
                <g ref={projectionRef} transform={`translate(330 195) scale(${zoom}) translate(-330 -195)`}>
                  {qSvg && projected.slice(1).map((item) => {
                    const isTop = topSet.has(item.p.id);
                    return <line key={`l-${item.p.id}`} x1={qSvg.sx} y1={qSvg.sy} x2={item.sx} y2={item.sy} stroke={isTop ? "var(--chart-2)" : "var(--border-strong)"} strokeWidth={isTop ? 2 : 0.7} strokeDasharray={isTop ? undefined : "3,4"} opacity={isTop ? 0.9 : 0.25} />;
                  })}
                  {projected.map((item) => {
                    const isQ = Boolean(item.p.isQuery);
                    const isTop = topSet.has(item.p.id);
                    const selected = selectedPointId === item.p.id;
                    return (
                      <g
                        key={item.p.id}
                        transform={`translate(${item.sx}, ${item.sy})`}
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          setSelectedPointId(item.p.id);
                          if (isQ) return;
                          draggingPointRef.current = item.p.id;
                          event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
                        }}
                        onClick={() => setSelectedPointId(item.p.id)}
                        className={isQ ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"}
                        aria-label={`${item.p.label}: ${item.p.text}`}
                      >
                        <circle r={isQ ? 11 : isTop ? 9 : 6.5} fill={isQ ? "var(--chart-1)" : isTop ? "var(--chart-2)" : "var(--chart-4)"} stroke={selected ? "var(--accent)" : "var(--bg-canvas)"} strokeWidth={selected ? 3 : 2} />
                        <text y={-12} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--text-primary)" pointerEvents="none">{item.p.label}</text>
                        <title>{item.p.text}</title>
                      </g>
                    );
                  })}
                </g>
              </svg>
              <div className="mt-2 grid gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 text-[10px] sm:grid-cols-3">
                <div><span className="text-[var(--text-muted)]">选中节点</span><div className="mt-0.5 truncate font-semibold">{selectedPoint.label} · {selectedPoint.text}</div></div>
                <div><span className="text-[var(--text-muted)]">高维相似度</span><div className="mt-0.5 font-mono">Cos {selectedPoint.cosine.toFixed(4)} · Dot {selectedPoint.dot.toFixed(3)}</div></div>
                <div><span className="text-[var(--text-muted)]">向量前 4 维</span><div className="mt-0.5 truncate font-mono">[{selectedPoint.vector.slice(0, 4).map((value) => value.toFixed(2)).join(", ")}]</div></div>
              </div>
            </div>
          )}

          {tab === "matrix" && (
            <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
              <table className="w-full font-mono text-[11px] tabular-nums text-center">
                <thead><tr><th className="p-1.5"></th>{res.points.map((p) => <th key={p.id} className="p-1.5">{p.id}</th>)}</tr></thead>
                <tbody>
                  {res.pairwiseCosine.map((row, i) => (
                    <tr key={i}>
                      <td className="p-1.5 font-semibold">{res.points[i].id}</td>
                      {row.map((v, j) => (
                        <td key={j} className="p-1.5 border border-[var(--bg-canvas)]" style={{ backgroundColor: `color-mix(in srgb, var(--chart-4) ${Math.round(Math.max(6, Math.min(30, (v + 0.1) * 25)))}%, var(--surface-card))`, color: "var(--text-primary)" }}>
                          {v.toFixed(2)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "hnsw" && (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold">HNSW 分层贪心搜索演示（Layer 2 → Layer 1 → Layer 0）</span>
                <div className="flex items-center gap-1">
                  <button type="button" onClick={() => setHnswStep(Math.max(0, activeHnswStep - 1))} className="rounded border p-1"><ChevronLeft className="h-3.5 w-3.5" /></button>
                  <span className="px-1.5 font-mono">{activeHnswStep + 1}/{res.hnsw.steps.length}</span>
                  <button type="button" onClick={() => setHnswStep(Math.min(lastHnswStep, activeHnswStep + 1))} className="rounded border p-1"><ChevronRight className="h-3.5 w-3.5" /></button>
                </div>
              </div>
              <div className="rounded bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)] font-medium">
                {res.hnsw.steps[activeHnswStep]?.note}
              </div>
              <div className="space-y-2">
                {res.hnsw.layers.map((layer) => {
                  const nMap = new Map(layer.nodes.map((n) => [n.id, n]));
                  const activeStep = res.hnsw.steps[activeHnswStep];
                  const isCurrLayer = activeStep?.level === layer.level;
                  return (
                    <div key={layer.level} className={`rounded border p-2 ${isCurrLayer ? "border-[var(--accent)] bg-[var(--bg-surface)]" : "border-[var(--border-default)]"}`}>
                      <div className="font-mono text-[10.5px] font-semibold text-[var(--text-muted)] mb-1">
                        Layer {layer.level} ({layer.nodes.length} 节点{layer.level === 2 ? " · 顶层高速入口" : layer.level === 0 ? " · 全量底层" : ""})
                      </div>
                      <svg viewBox="0 0 600 95" className="w-full h-[76px]">
                        {layer.edges.map((e, i) => {
                          const a = nMap.get(e.from), b = nMap.get(e.to);
                          if (!a || !b) return null;
                          return <line key={i} x1={a.x} y1={a.y * 0.48 + 12} x2={b.x} y2={b.y * 0.48 + 12} stroke={e.visited ? "var(--chart-2)" : "var(--border-strong)"} strokeWidth={e.visited ? 2.2 : 1} opacity={e.visited ? 0.95 : 0.45} />;
                        })}
                        {layer.nodes.map((n) => {
                          const isCur = isCurrLayer && activeStep?.candidateId === n.id;
                          return (
                            <g key={n.id} transform={`translate(${n.x}, ${n.y * 0.48 + 12})`}>
                              <circle r={isCur ? 9 : 6} fill={isCur ? "var(--chart-1)" : "var(--chart-4)"} />
                              <text y={-9} textAnchor="middle" fontSize={9.5} fill="var(--text-primary)">{n.label}</text>
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ranked Results Table */}
          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-muted)]">
                <tr>
                  <th className="px-3 py-2">排名</th>
                  <th className="px-3 py-2">ID</th>
                  <th className="px-3 py-2">文档内容</th>
                  <th className="px-3 py-2 text-right">余弦 ↑</th>
                  <th className="px-3 py-2 text-right">点积 ↑</th>
                  <th className="px-3 py-2 text-right">欧氏 L2 ↓</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {sortedPoints.map((p) => {
                  const isTop = topSet.has(p.id);
                  return (
                    <tr key={p.id} className={isTop ? "bg-[var(--mastery-production-soft)]" : ""}>
                      <td className="px-3 py-2 font-mono font-semibold">#{p.rank}</td>
                      <td className="px-3 py-2 font-mono text-[var(--accent-text)]">{p.id}</td>
                      <td className="px-3 py-2 text-[var(--text-primary)]">{p.text}</td>
                      <td className="px-3 py-2 text-right font-mono">{p.cosine.toFixed(4)}</td>
                      <td className="px-3 py-2 text-right font-mono">{p.dot.toFixed(4)}</td>
                      <td className="px-3 py-2 text-right font-mono">{p.euclidean.toFixed(4)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
