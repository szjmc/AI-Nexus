"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Save, Info, ChevronRight, ChevronLeft } from "lucide-react";
import { runVectorLab, EMBEDDING_MODELS } from "@/lib/engines/vector-engine";
import { useApp } from "@/components/providers";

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
  const [query, setQuery] = useState("如何减少大模型推理显存和 KV Cache？");
  const [modelId, setModelId] = useState(EMBEDDING_MODELS[0].id);
  const [metric, setMetric] = useState<"cosine" | "euclidean" | "dot">("cosine");
  const [topK, setTopK] = useState(3);
  const [tab, setTab] = useState<"pca2d" | "pca3d" | "matrix" | "hnsw">("pca2d");
  const [yaw, setYaw] = useState(0.55);
  const [hnswStep, setHnswStep] = useState(0);

  const docs = useMemo(() => docsText.split("\n").map((s) => s.trim()).filter(Boolean), [docsText]);
  const res = useMemo(() => runVectorLab(docs, query, modelId, topK, metric), [docs, query, modelId, topK, metric]);
  const topSet = useMemo(() => new Set(res.topKIds), [res.topKIds]);

  useEffect(() => { setHnswStep(Math.max(0, res.hnsw.steps.length - 1)); }, [res.hnsw.steps.length]);
  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "vector", title: "Embedding 与向量检索实验室", snippet: `Query="${query}", model=${modelId}, metric=${metric}` });
  }, [query, modelId, metric, setAssistantContext]);

  const sortedPoints = useMemo(() => [...res.points].sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)), [res.points]);

  // Project 2D/3D to SVG canvas [60..600] x [40..360]
  const projected = useMemo(() => {
    const all = [res.queryPoint, ...res.points];
    const coords = all.map((p) => {
      if (tab === "pca3d") {
        const [x, y, z] = p.pca3d;
        const rx = x * Math.cos(yaw) + z * Math.sin(yaw);
        const ry = y * 0.88 - (-x * Math.sin(yaw) + z * Math.cos(yaw)) * 0.35;
        return { p, x: rx, y: ry };
      }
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

  const qSvg = projected[0];

  const saveRun = async () => {
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "vector",
        title: `向量检索 · ${query.slice(0, 16)} (${metric})`,
        mode: "real_math",
        inputJson: { query, docCount: docs.length },
        configJson: { modelId, metric, topK },
        outputJson: { topK: sortedPoints.slice(0, topK).map((p) => ({ id: p.id, cosine: p.cosine })) },
        metricsJson: { top1Cosine: sortedPoints[0]?.cosine ?? 0 },
        durationMs: 4,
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
        </div>
        <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
          <Save className="h-3.5 w-3.5" /> 保存实验记录
        </button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="lg:col-span-4 space-y-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">查询文本 (Query)</label>
            <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">候选文档库（每行 1 条，最多 16 条）</label>
            <textarea rows={9} value={docsText} onChange={(e) => setDocsText(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-xs leading-relaxed focus:border-[var(--accent)] focus:outline-none" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">Embedding 模型</label>
              <select value={modelId} onChange={(e) => setModelId(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
                {EMBEDDING_MODELS.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[var(--text-secondary)]">排序度量</label>
              <select value={metric} onChange={(e) => setMetric(e.target.value as typeof metric)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
                <option value="cosine">余弦相似度 (Cosine)</option>
                <option value="dot">点积 (Inner Product)</option>
                <option value="euclidean">欧氏距离 (L2)</option>
              </select>
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[11px] mb-1"><span>Top-K 召回数量</span><span className="font-mono font-semibold text-[var(--accent-text)]">K = {topK}</span></div>
            <input type="range" min={1} max={Math.max(1, docs.length)} value={topK} onChange={(e) => setTopK(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
          </div>
        </aside>

        <div className="lg:col-span-8 space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-2">
            <div className="flex flex-wrap gap-1">
              {[
                { id: "pca2d", label: "PCA 2D 投影" },
                { id: "pca3d", label: "PCA 3D 旋转视图" },
                { id: "matrix", label: "两两余弦矩阵" },
                { id: "hnsw", label: "HNSW 分层图索引演示" },
              ].map((t) => (
                <button key={t.id} type="button" onClick={() => setTab(t.id as typeof tab)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${tab === t.id ? "bg-[var(--accent)] text-white" : "border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
            <span className="font-mono text-[11px] text-[var(--text-muted)]">
              方差解释率：PC1 {res.varianceExplained[0]}% · PC2 {res.varianceExplained[1]}% · PC3 {res.varianceExplained[2]}%
            </span>
          </div>

          {(tab === "pca2d" || tab === "pca3d") && (
            <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
              {tab === "pca3d" && (
                <div className="mb-2 flex items-center gap-3 text-xs">
                  <span className="text-[var(--text-muted)]">旋转视角 Yaw</span>
                  <input type="range" min={-3.14} max={3.14} step={0.05} value={yaw} onChange={(e) => setYaw(Number(e.target.value))} className="w-48 accent-[var(--accent)]" />
                </div>
              )}
              <svg viewBox="0 0 660 390" className="w-full h-[320px] bg-tech-dots rounded">
                {/* Lines from Query to Top-K */}
                {qSvg && projected.slice(1).map((item) => {
                  const isTop = topSet.has(item.p.id);
                  return (
                    <line
                      key={`l-${item.p.id}`}
                      x1={qSvg.sx} y1={qSvg.sy} x2={item.sx} y2={item.sy}
                      stroke={isTop ? "#059669" : "#94a3b8"}
                      strokeWidth={isTop ? 2 : 0.7}
                      strokeDasharray={isTop ? undefined : "3,4"}
                      opacity={isTop ? 0.9 : 0.25}
                    />
                  );
                })}
                {projected.map((item) => {
                  const isQ = Boolean(item.p.isQuery);
                  const isTop = topSet.has(item.p.id);
                  return (
                    <g key={item.p.id} transform={`translate(${item.sx}, ${item.sy})`}>
                      <circle r={isQ ? 11 : isTop ? 9 : 6.5} fill={isQ ? "#dc2626" : isTop ? "#059669" : "#2563eb"} stroke="var(--bg-canvas)" strokeWidth={2} />
                      <text y={-12} textAnchor="middle" fontSize={11} fontWeight={700} fill="var(--text-primary)">
                        {item.p.label}
                      </text>
                      <title>{item.p.text}</title>
                    </g>
                  );
                })}
              </svg>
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
                        <td key={j} className="p-1.5 border border-[var(--bg-canvas)]" style={{ backgroundColor: `rgba(37,99,235,${Math.max(0.05, (v + 0.1) * 0.75)})`, color: v > 0.55 ? "#fff" : "var(--text-primary)" }}>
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
                  <button type="button" onClick={() => setHnswStep((s) => Math.max(0, s - 1))} className="rounded border p-1"><ChevronLeft className="h-3.5 w-3.5" /></button>
                  <span className="font-mono px-1.5">{hnswStep + 1}/{res.hnsw.steps.length}</span>
                  <button type="button" onClick={() => setHnswStep((s) => Math.min(res.hnsw.steps.length - 1, s + 1))} className="rounded border p-1"><ChevronRight className="h-3.5 w-3.5" /></button>
                </div>
              </div>
              <div className="rounded bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--accent-text)] font-medium">
                {res.hnsw.steps[hnswStep]?.note}
              </div>
              <div className="space-y-2">
                {res.hnsw.layers.map((layer) => {
                  const nMap = new Map(layer.nodes.map((n) => [n.id, n]));
                  const activeStep = res.hnsw.steps[hnswStep];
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
                          return <line key={i} x1={a.x} y1={a.y * 0.48 + 12} x2={b.x} y2={b.y * 0.48 + 12} stroke={e.visited ? "#059669" : "#94a3b8"} strokeWidth={e.visited ? 2.2 : 1} opacity={e.visited ? 0.95 : 0.45} />;
                        })}
                        {layer.nodes.map((n) => {
                          const isCur = isCurrLayer && activeStep?.candidateId === n.id;
                          return (
                            <g key={n.id} transform={`translate(${n.x}, ${n.y * 0.48 + 12})`}>
                              <circle r={isCur ? 9 : 6} fill={isCur ? "#dc2626" : "#2563eb"} />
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
                    <tr key={p.id} className={isTop ? "bg-emerald-50/60 dark:bg-emerald-950/25" : ""}>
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
