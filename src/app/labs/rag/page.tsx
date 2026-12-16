"use client";

import React, { useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { Play, Save, Upload, GitCompare, CheckCircle2, AlertTriangle, MinusCircle } from "lucide-react";
import {
  runRagPipeline,
  DEFAULT_RAG_DOCUMENT,
  DEFAULT_PROMPT_TEMPLATE,
  type RagConfig,
} from "@/lib/engines/rag-engine";
import { RichMarkdown } from "@/components/math-text";
import { useApp } from "@/components/providers";

const BASE_A: RagConfig = {
  label: "Config A (推荐 Hybrid)",
  chunkStrategy: "heading",
  chunkSize: 280,
  chunkOverlap: 40,
  embeddingModel: "bge-m3-sim",
  retrievalMode: "hybrid",
  hybridAlpha: 0.6,
  fusionMethod: "rrf",
  enableQueryRewrite: true,
  enableReranker: true,
  topK: 3,
  scoreThreshold: 0.25,
  temperature: 0.1,
  promptTemplate: DEFAULT_PROMPT_TEMPLATE,
};

const BASE_B: RagConfig = {
  ...BASE_A,
  label: "Config B (基线 Dense)",
  chunkStrategy: "fixed",
  chunkSize: 180,
  chunkOverlap: 0,
  retrievalMode: "dense",
  enableQueryRewrite: false,
  enableReranker: false,
  topK: 3,
  scoreThreshold: 0.2,
};

function ConfigForm({ cfg, onChange }: { cfg: RagConfig; onChange: (c: RagConfig) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 text-xs">
      <div className="col-span-2">
        <label className="mb-1 block text-[11px] text-[var(--text-muted)]">切片策略</label>
        <select value={cfg.chunkStrategy} onChange={(e) => onChange({ ...cfg, chunkStrategy: e.target.value as RagConfig["chunkStrategy"] })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="heading">标题结构切片 (Heading)</option>
          <option value="recursive">递归字符切片 (Recursive)</option>
          <option value="parent_child">父子切片 (Parent-Child)</option>
          <option value="semantic">语义边界切片 (Semantic)</option>
          <option value="fixed">固定长度切片 (Fixed)</option>
        </select>
      </div>
      <div>
        <label className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Chunk Size</span><span className="font-mono">{cfg.chunkSize}</span></label>
        <input type="range" min={100} max={600} step={20} value={cfg.chunkSize} onChange={(e) => onChange({ ...cfg, chunkSize: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Overlap</span><span className="font-mono">{cfg.chunkOverlap}</span></label>
        <input type="range" min={0} max={150} step={10} value={cfg.chunkOverlap} onChange={(e) => onChange({ ...cfg, chunkOverlap: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-[var(--text-muted)]">检索模式</label>
        <select value={cfg.retrievalMode} onChange={(e) => onChange({ ...cfg, retrievalMode: e.target.value as RagConfig["retrievalMode"] })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="hybrid">混合检索 (Hybrid)</option>
          <option value="dense">纯向量 (Dense)</option>
          <option value="bm25">纯关键词 (BM25)</option>
        </select>
      </div>
      <div>
        <label className="mb-1 block text-[11px] text-[var(--text-muted)]">融合算法</label>
        <select value={cfg.fusionMethod} onChange={(e) => onChange({ ...cfg, fusionMethod: e.target.value as RagConfig["fusionMethod"] })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="rrf">RRF (k=60)</option>
          <option value="weighted">加权融合 (Weighted)</option>
        </select>
      </div>
      <div>
        <label className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Dense 权重 α</span><span className="font-mono">{cfg.hybridAlpha.toFixed(1)}</span></label>
        <input type="range" min={0} max={1} step={0.1} value={cfg.hybridAlpha} onChange={(e) => onChange({ ...cfg, hybridAlpha: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Top-K</span><span className="font-mono">{cfg.topK}</span></label>
        <input type="range" min={1} max={8} step={1} value={cfg.topK} onChange={(e) => onChange({ ...cfg, topK: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>拒答阈值</span><span className="font-mono">{cfg.scoreThreshold.toFixed(2)}</span></label>
        <input type="range" min={0} max={0.95} step={0.05} value={cfg.scoreThreshold} onChange={(e) => onChange({ ...cfg, scoreThreshold: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Temperature</span><span className="font-mono">{cfg.temperature.toFixed(1)}</span></label>
        <input type="range" min={0} max={1.2} step={0.1} value={cfg.temperature} onChange={(e) => onChange({ ...cfg, temperature: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={cfg.enableQueryRewrite} onChange={(e) => onChange({ ...cfg, enableQueryRewrite: e.target.checked })} className="accent-[var(--accent)]" />
        <span>Query Rewrite</span>
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={cfg.enableReranker} onChange={(e) => onChange({ ...cfg, enableReranker: e.target.checked })} className="accent-[var(--accent)]" />
        <span>Cross-Encoder Rerank</span>
      </label>
    </div>
  );
}

export default function RagLabPage() {
  const { setAssistantContext, toast } = useApp();
  const [doc, setDoc] = useState(DEFAULT_RAG_DOCUMENT);
  const [query, setQuery] = useState("为什么生产环境需要混合检索与 RRF？怎么防范 ERROR_504 漏召回和权限越权？");
  const [cfgA, setCfgA] = useState<RagConfig>(BASE_A);
  const [cfgB, setCfgB] = useState<RagConfig>(BASE_B);
  const [compareMode, setCompareMode] = useState(true);
  const [viewTab, setViewTab] = useState<"stages" | "answer" | "chunks" | "compare" | "prompt">("compare");
  const [runNonce, setRunNonce] = useState(0);

  const resA = useMemo(() => { void runNonce; return runRagPipeline(doc, query, cfgA); }, [doc, query, cfgA, runNonce]);
  const resB = useMemo(() => { void runNonce; return compareMode ? runRagPipeline(doc, query, cfgB) : null; }, [doc, query, cfgB, compareMode, runNonce]);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "rag", title: "RAG 全链路实验室", snippet: `Query="${query}", A=${cfgA.retrievalMode}/${cfgA.chunkStrategy}/rerank=${cfgA.enableReranker}` });
  }, [query, cfgA, setAssistantContext]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) { toast("教学实验上传文件请小于 512KB", "error"); return; }
    if (!/\.(txt|md|markdown|csv|json)$/i.test(file.name)) {
      toast("请上传 .txt / .md / .csv / .json 文本文件", "error");
      return;
    }
    const text = await file.text();
    setDoc(text);
    toast(`已加载文档：${file.name}（${text.length} 字符）`, "success");
  };

  const saveRun = async () => {
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "rag",
        title: `RAG · ${cfgA.retrievalMode}/${cfgA.chunkStrategy} · "${query.slice(0, 14)}"`,
        mode: "educational_sim",
        inputJson: { query, docLength: doc.length },
        configJson: { configA: cfgA, configB: compareMode ? cfgB : null },
        outputJson: { answer: resA.answer.slice(0, 500), citations: resA.citations },
        metricsJson: { A: resA.metrics, B: resB?.metrics ?? null },
        durationMs: resA.metrics.totalLatencyMs,
        relatedNodeSlug: "hybrid-retrieval-rrf",
        steps: resA.stages.map((s) => ({
          stepIndex: s.stepIndex,
          stepName: s.stage,
          status: s.status,
          score: s.score,
          durationMs: s.durationMs,
          inputJson: { preview: s.inputPreview },
          outputJson: { preview: s.outputPreview },
        })),
      }),
    });
    toast(r.ok ? "RAG 实验及 13 阶段轨迹已持久化保存" : "保存失败", r.ok ? "success" : "error");
  };

  return (
    <div className="mx-auto max-w-[1560px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-xs text-[var(--text-muted)] mb-1">
            <Link href="/labs" className="hover:text-[var(--accent-text)]">原理实验室</Link> / <Link href="/knowledge/hybrid-retrieval-rrf" className="hover:text-[var(--accent-text)]">关联文档：混合检索与 RRF</Link>
          </div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">PRINCIPLE LABORATORY · RAG</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">4.3 RAG 全链路实验室（13 阶段 · A/B 并行对比）</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">切片、BM25、Dense 余弦、RRF/加权融合与引用校验为真实计算；最终答案由基于证据的抽取式教学合成引擎生成（防幻觉）。</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCompareMode((v) => !v)} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${compareMode ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)]"}`}>
            <GitCompare className="h-3.5 w-3.5" /> {compareMode ? "已开启 A/B 对比" : "开启 A/B 对比"}
          </button>
          <button type="button" onClick={() => setRunNonce((n) => n + 1)} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)]">
            <Play className="h-3.5 w-3.5 text-emerald-600" /> 重新执行
          </button>
          <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
            <Save className="h-3.5 w-3.5" /> 保存实验与对比
          </button>
        </div>
      </div>

      {/* Input Row: Document + Query */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold">实验文档（{doc.length} 字符）</label>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] hover:border-[var(--accent)]">
              <Upload className="h-3 w-3" /> 上传 TXT/MD
              <input type="file" accept=".txt,.md,.markdown,.csv,.json" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>
          <textarea rows={6} value={doc} onChange={(e) => setDoc(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11.5px] leading-relaxed focus:border-[var(--accent)] focus:outline-none" />
          <div>
            <label className="mb-1 block text-xs font-semibold">测试问题 (Query)</label>
            <input value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none" />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {["父子切片的推荐长度是多少？", "PagedAttention 如何减少显存碎片？", "公司年假怎么休？（测试拒答）"].map((q) => (
                <button key={q} type="button" onClick={() => setQuery(q)} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)]">{q}</button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${compareMode ? "lg:col-span-7 grid sm:grid-cols-2" : "lg:col-span-7"} gap-3`}>
          <div className="rounded-lg border border-blue-300/70 bg-[var(--bg-surface)] p-3.5 dark:border-blue-800/70">
            <div className="mb-2 text-xs font-bold text-[var(--accent-text)]">配置 A（主实验 · {cfgA.retrievalMode.toUpperCase()}）</div>
            <ConfigForm cfg={cfgA} onChange={setCfgA} />
          </div>
          {compareMode && (
            <div className="rounded-lg border border-amber-300/70 bg-[var(--bg-surface)] p-3.5 dark:border-amber-800/70">
              <div className="mb-2 text-xs font-bold text-amber-700 dark:text-amber-400">配置 B（对照基线 · {cfgB.retrievalMode.toUpperCase()}）</div>
              <ConfigForm cfg={cfgB} onChange={setCfgB} />
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 text-xs">
        {[
          { id: "compare", label: "A/B 指标与结果对比" },
          { id: "answer", label: "回答与引用溯源 (A)" },
          { id: "stages", label: "13 阶段全链路日志 (A)" },
          { id: "chunks", label: `文档切片 (${resA.chunks.length})` },
          { id: "prompt", label: "Prompt 模板与组装" },
        ].map((t) => (
          <button key={t.id} type="button" onClick={() => setViewTab(t.id as typeof viewTab)} className={`rounded-md px-3 py-1.5 font-medium ${viewTab === t.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)]"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {viewTab === "compare" && (
        <div className="space-y-4">
          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-2.5">评估指标</th>
                  <th className="px-4 py-2.5 text-right text-[var(--accent-text)]">配置 A（{cfgA.retrievalMode}/{cfgA.chunkStrategy}）</th>
                  {resB && <th className="px-4 py-2.5 text-right text-amber-700 dark:text-amber-400">配置 B（{cfgB.retrievalMode}/{cfgB.chunkStrategy}）</th>}
                  {resB && <th className="px-4 py-2.5 text-right">差值 (A − B)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono">
                {[
                  { k: "contextPrecision", label: "Context Precision (精排纯度)", pct: true },
                  { k: "contextRecallProxy", label: "Context Recall 代理 (关键词覆盖)", pct: true },
                  { k: "faithfulness", label: "Faithfulness (忠实度)", pct: true },
                  { k: "answerRelevancy", label: "Answer Relevancy", pct: true },
                  { k: "mrr", label: "MRR (首条相关倒数排名)", pct: false },
                  { k: "chunkCount", label: "切片总数", raw: true },
                  { k: "retrievedCount", label: "最终入 Prompt 切片数", raw: true },
                  { k: "totalTokens", label: "总 Token 估算", raw: true },
                  { k: "totalLatencyMs", label: "流水线总耗时 (ms · 模拟)", raw: true },
                ].map((row) => {
                  const aVal = (resA.metrics as Record<string, number>)[row.k];
                  const bVal = resB ? (resB.metrics as Record<string, number>)[row.k] : null;
                  const fmt = (v: number) => row.pct ? `${(v * 100).toFixed(1)}%` : row.raw ? `${v}` : v.toFixed(3);
                  const diff = bVal !== null ? aVal - bVal : null;
                  return (
                    <tr key={row.k}>
                      <td className="px-4 py-2 font-sans font-medium text-[var(--text-primary)]">{row.label}</td>
                      <td className="px-4 py-2 text-right font-semibold">{fmt(aVal)}</td>
                      {bVal !== null && <td className="px-4 py-2 text-right">{fmt(bVal)}</td>}
                      {diff !== null && (
                        <td className={`px-4 py-2 text-right ${diff > 0 && row.k !== "totalLatencyMs" && row.k !== "totalTokens" ? "text-emerald-600 dark:text-emerald-400" : diff < 0 && row.k !== "totalLatencyMs" && row.k !== "totalTokens" ? "text-rose-500" : "text-[var(--text-muted)]"}`}>
                          {diff > 0 ? "+" : ""}{row.pct ? `${(diff * 100).toFixed(1)}%` : row.raw ? Math.round(diff) : diff.toFixed(3)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className={`grid gap-4 ${resB ? "lg:grid-cols-2" : ""}`}>
            {[{ title: "配置 A 最终生成与引用", r: resA }, ...(resB ? [{ title: "配置 B 最终生成与引用", r: resB }] : [])].map((box) => (
              <div key={box.title} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
                <h3 className="text-xs font-bold mb-2 text-[var(--text-primary)]">{box.title}</h3>
                <RichMarkdown content={box.r.answer} className="text-xs [&_p]:text-xs [&_li]:text-xs" />
                {box.r.citations.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[var(--border-default)] pt-2">
                    {box.r.citations.map((c) => (
                      <span key={c.ref} className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10.5px]">
                        [{c.ref}] {c.chunkId} · {c.score.toFixed(3)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {viewTab === "answer" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
            <h3 className="text-sm font-semibold mb-2">最终生成回答（含引用角标）</h3>
            <RichMarkdown content={resA.answer} />
          </div>
          <div className="lg:col-span-6 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-2.5">
            <h3 className="text-sm font-semibold">入 Prompt 上下文片段（{resA.finalContext.length} 条）</h3>
            {resA.finalContext.map((item, i) => (
              <div key={item.chunk.id} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
                  <span className="font-bold text-[var(--accent-text)]">[{i + 1}] {item.chunk.id} {item.chunk.heading ? `· ${item.chunk.heading}` : ""}</span>
                  <span>Final={item.finalScore.toFixed(3)} | Dense={item.denseScore.toFixed(2)} | BM25={item.bm25Score.toFixed(2)} | Rerank={item.rerankScore.toFixed(2)}</span>
                </div>
                <p className="text-[var(--text-secondary)] leading-relaxed">{item.chunk.text}</p>
                {item.matchedTerms.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {item.matchedTerms.map((mt) => <span key={mt} className="rounded bg-emerald-100 px-1.5 py-0 text-[10px] text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">{mt}</span>)}
                  </div>
                )}
              </div>
            ))}
            {resA.finalContext.length === 0 && <p className="py-8 text-center text-xs text-amber-600">无切片满足相似度阈值 ≥ {cfgA.scoreThreshold}，已触发安全拒答。</p>}
          </div>
        </div>
      )}

      {viewTab === "stages" && (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-muted)]">
              <tr><th className="px-3 py-2">阶段</th><th className="px-3 py-2">状态</th><th className="px-3 py-2">执行摘要</th><th className="px-3 py-2">输出预览</th><th className="px-3 py-2 text-right">耗时</th></tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {resA.stages.map((st) => (
                <tr key={st.stepIndex}>
                  <td className="px-3 py-2 font-medium whitespace-nowrap">{st.stage}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {st.status === "completed" && <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> 完成</span>}
                    {st.status === "skipped" && <span className="inline-flex items-center gap-1 text-[var(--text-muted)]"><MinusCircle className="h-3.5 w-3.5" /> 跳过</span>}
                    {st.status === "warning" && <span className="inline-flex items-center gap-1 text-amber-600"><AlertTriangle className="h-3.5 w-3.5" /> 告警</span>}
                  </td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{st.summary}</td>
                  <td className="px-3 py-2 font-mono text-[10.5px] text-[var(--text-muted)] max-w-[260px] truncate">{st.outputPreview}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{st.durationMs}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewTab === "chunks" && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {resA.chunks.map((ck) => (
            <div key={ck.id} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between font-mono text-[10.5px] text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--accent-text)]">{ck.id}</span>
                <span>{ck.charCount} 字 · ~{ck.tokenEstimate} tok</span>
              </div>
              {ck.heading && <div className="text-[11px] font-medium text-[var(--text-primary)]">{ck.heading}</div>}
              <p className="text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap">{ck.text}</p>
            </div>
          ))}
        </div>
      )}

      {viewTab === "prompt" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
            <label className="mb-1.5 block text-xs font-semibold">可编辑 Prompt 模板（支持 {"{{context}}"} 与 {"{{query}}"}）</label>
            <textarea rows={14} value={cfgA.promptTemplate} onChange={(e) => setCfgA({ ...cfgA, promptTemplate: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 font-mono text-xs" />
          </div>
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
            <label className="mb-1.5 block text-xs font-semibold">实际组装后发送给模型的完整 Prompt</label>
            <pre className="h-[310px] overflow-auto rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] whitespace-pre-wrap text-[var(--text-secondary)]">
              {resA.builtPrompt}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
