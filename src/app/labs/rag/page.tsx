"use client";

import React, { useState, useMemo, useEffect, useCallback } from "react";
import Link from "next/link";
import { Play, Save, Upload, Download, RotateCcw, GitCompare, CheckCircle2, AlertTriangle, MinusCircle } from "lucide-react";
import {
  runRagPipeline,
  DEFAULT_RAG_DOCUMENT,
  DEFAULT_PROMPT_TEMPLATE,
  type RagConfig,
} from "@/lib/engines/rag-engine";
import { RichMarkdown } from "@/components/math-text";
import { useApp } from "@/components/providers";
import { recordEvent } from "@/lib/learning/store";
import { useMounted } from "@/lib/use-mounted";
import { useExperimentRunRestore, type ExperimentRunRecord } from "@/lib/use-experiment-run-restore";

const EMPTY_LABELS: string[] = [];

function fingerprintDocument(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) hash = Math.imul(hash ^ value.charCodeAt(index), 16777619);
  return (hash >>> 0).toString(16);
}

const BASE_A: RagConfig = {
  label: "Config A (推荐 Hybrid)",
  chunkStrategy: "heading",
  chunkSize: 280,
  chunkOverlap: 40,
  embeddingModel: "bge-m3-sim",
  retrievalMode: "hybrid",
  hybridAlpha: 0.6,
  rrfK: 60,
  fusionMethod: "rrf",
  enableQueryRewrite: true,
  enableReranker: true,
  topK: 3,
  scoreThreshold: 0.25,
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

function mergeRagConfig(value: unknown, fallback: RagConfig): RagConfig {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return fallback;
  return { ...fallback, ...(value as Partial<RagConfig>) };
}

function ConfigForm({ cfg, onChange, idPrefix }: { cfg: RagConfig; onChange: (c: RagConfig) => void; idPrefix: string }) {
  return (
    <div className="grid grid-cols-2 gap-2.5 text-xs">
      <div className="col-span-2">
        <label htmlFor={`${idPrefix}-chunk-strategy`} className="mb-1 block text-[11px] text-[var(--text-muted)]">切片策略</label>
        <select id={`${idPrefix}-chunk-strategy`} value={cfg.chunkStrategy} onChange={(e) => onChange({ ...cfg, chunkStrategy: e.target.value as RagConfig["chunkStrategy"] })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="heading">标题结构切片 (Heading)</option>
          <option value="recursive">递归字符切片 (Recursive)</option>
          <option value="parent_child">父子切片 (Parent-Child)</option>
          <option value="semantic">语义边界切片 (Semantic)</option>
          <option value="fixed">固定长度切片 (Fixed)</option>
        </select>
      </div>
      <div className="col-span-2">
        <label htmlFor={`${idPrefix}-embedding-model`} className="mb-1 block text-[11px] text-[var(--text-muted)]">Embedding 引擎（本地教学向量）</label>
        <select id={`${idPrefix}-embedding-model`} value={cfg.embeddingModel} onChange={(e) => onChange({ ...cfg, embeddingModel: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="bge-m3-sim">BGE-M3 配置 · 本地概念/词项哈希 48d（非模型 API）</option>
          <option value="e5-multi-sim">E5 多语配置 · 本地概念/词项哈希 48d</option>
          <option value="openai-3-small-sim">Embedding-3 配置 · 本地概念/词项哈希 48d</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-chunk-size`} className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Chunk Size</span><span className="font-mono">{cfg.chunkSize}</span></label>
        <input id={`${idPrefix}-chunk-size`} type="range" min={100} max={600} step={20} value={cfg.chunkSize} onChange={(e) => onChange({ ...cfg, chunkSize: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-chunk-overlap`} className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Overlap</span><span className="font-mono">{cfg.chunkOverlap}</span></label>
        <input id={`${idPrefix}-chunk-overlap`} type="range" min={0} max={150} step={10} value={cfg.chunkOverlap} onChange={(e) => onChange({ ...cfg, chunkOverlap: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-retrieval-mode`} className="mb-1 block text-[11px] text-[var(--text-muted)]">检索模式</label>
        <select id={`${idPrefix}-retrieval-mode`} value={cfg.retrievalMode} onChange={(e) => onChange({ ...cfg, retrievalMode: e.target.value as RagConfig["retrievalMode"] })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="hybrid">混合检索 (Hybrid)</option>
          <option value="dense">纯向量 (Dense)</option>
          <option value="bm25">纯关键词 (BM25)</option>
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-fusion-method`} className="mb-1 block text-[11px] text-[var(--text-muted)]">融合算法</label>
        <select id={`${idPrefix}-fusion-method`} value={cfg.fusionMethod} onChange={(e) => onChange({ ...cfg, fusionMethod: e.target.value as RagConfig["fusionMethod"] })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs">
          <option value="rrf">RRF (k=60)</option>
          <option value="weighted">加权融合 (Weighted)</option>
        </select>
      </div>
      {cfg.fusionMethod === "rrf" && (
        <div className="col-span-2">
          <label htmlFor={`${idPrefix}-rrf-k`} className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>RRF 平滑常数 k</span><span className="font-mono">{cfg.rrfK ?? 60}</span></label>
          <input id={`${idPrefix}-rrf-k`} type="range" min={0} max={120} step={1} value={cfg.rrfK ?? 60} onChange={(e) => onChange({ ...cfg, rrfK: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
          <p className="text-[9px] text-[var(--text-muted)]">score = α/(k + rankDense) + (1−α)/(k + rankBM25)</p>
        </div>
      )}
      <div>
        <label htmlFor={`${idPrefix}-dense-weight`} className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Dense 权重 α</span><span className="font-mono">{cfg.hybridAlpha.toFixed(1)}</span></label>
        <input id={`${idPrefix}-dense-weight`} type="range" min={0} max={1} step={0.1} value={cfg.hybridAlpha} onChange={(e) => onChange({ ...cfg, hybridAlpha: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-top-k`} className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>Top-K</span><span className="font-mono">{cfg.topK}</span></label>
        <input id={`${idPrefix}-top-k`} type="range" min={1} max={8} step={1} value={cfg.topK} onChange={(e) => onChange({ ...cfg, topK: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-score-threshold`} className="mb-0.5 flex justify-between text-[11px] text-[var(--text-muted)]"><span>拒答阈值</span><span className="font-mono">{cfg.scoreThreshold.toFixed(2)}</span></label>
        <input id={`${idPrefix}-score-threshold`} type="range" min={0} max={0.95} step={0.05} value={cfg.scoreThreshold} onChange={(e) => onChange({ ...cfg, scoreThreshold: Number(e.target.value) })} className="w-full accent-[var(--accent)]" />
      </div>
      <div className="col-span-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[10px] text-[var(--text-muted)]">未配置真实生成模型：当前输出是可溯源的抽取式教学合成，因此不提供无效的 Temperature 控件。可在学习中心配置模型后再接入生成。</div>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={cfg.enableQueryRewrite} onChange={(e) => onChange({ ...cfg, enableQueryRewrite: e.target.checked })} className="accent-[var(--accent)]" />
        <span>Query Rewrite</span>
      </label>
      <label className="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={cfg.enableReranker} onChange={(e) => onChange({ ...cfg, enableReranker: e.target.checked })} className="accent-[var(--accent)]" />
        <span>教学启发式 Rerank（非模型）</span>
      </label>
    </div>
  );
}

export default function RagLabPage() {
  const { setAssistantContext, toast, user } = useApp();
  const mounted = useMounted();
  const [doc, setDoc] = useState(DEFAULT_RAG_DOCUMENT);
  const [docName, setDocName] = useState("AI Nexus RAG 教学文档.md");
  const [docMeta, setDocMeta] = useState("Markdown · 手动编辑 · 4 个章节");
  const [uploading, setUploading] = useState(false);
  const [groundTruth, setGroundTruth] = useState<{ signature: string; ids: string[] }>({ signature: "", ids: [] });
  const [query, setQuery] = useState("为什么生产环境需要混合检索与 RRF？怎么防范 ERROR_504 漏召回和权限越权？");
  const [learningNote, setLearningNote] = useState("");
  const [cfgA, setCfgA] = useState<RagConfig>(BASE_A);
  const [cfgB, setCfgB] = useState<RagConfig>(BASE_B);
  const [compareMode, setCompareMode] = useState(true);
  const [viewTab, setViewTab] = useState<"stages" | "answer" | "chunks" | "compare" | "prompt">("compare");
  const [runNonce, setRunNonce] = useState(0);

  const documentFingerprint = useMemo(() => fingerprintDocument(doc), [doc]);
  const labelSignature = JSON.stringify([docName, documentFingerprint, query, cfgA.chunkStrategy, cfgA.chunkSize, cfgA.chunkOverlap]);
  const activeGroundTruth = groundTruth.signature === labelSignature ? groundTruth.ids : EMPTY_LABELS;
  const sameChunking = cfgA.chunkStrategy === cfgB.chunkStrategy && cfgA.chunkSize === cfgB.chunkSize && cfgA.chunkOverlap === cfgB.chunkOverlap;
  const comparisonGroundTruth = sameChunking ? activeGroundTruth : EMPTY_LABELS;
  const resA = useMemo(() => {
    void runNonce;
    return runRagPipeline(doc, query, { ...cfgA, documentName: docName }, activeGroundTruth);
  }, [doc, query, cfgA, docName, activeGroundTruth, runNonce]);
  const resB = useMemo(() => {
    void runNonce;
    return compareMode ? runRagPipeline(doc, query, { ...cfgB, documentName: docName }, comparisonGroundTruth) : null;
  }, [doc, query, cfgB, docName, comparisonGroundTruth, compareMode, runNonce]);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "rag", title: "RAG 全链路实验室", snippet: `Query="${query}", A=${cfgA.retrievalMode}/${cfgA.chunkStrategy}/rerank=${cfgA.enableReranker}, k=${cfgA.rrfK ?? 60}` });
  }, [query, cfgA, setAssistantContext]);

  const applySavedRun = useCallback((run: ExperimentRunRecord) => {
    const input = run.inputJson;
    const savedConfig = run.configJson;
    const restoredDoc = typeof input.doc === "string" ? input.doc : doc;
    const restoredDocName = typeof input.docName === "string" ? input.docName : docName;
    const restoredQuery = typeof input.query === "string" ? input.query : query;
    const restoredCfgA = mergeRagConfig(savedConfig.configA, BASE_A);
    const restoredCfgB = savedConfig.configB ? mergeRagConfig(savedConfig.configB, BASE_B) : null;
    const relevanceIds = Array.isArray(input.relevanceLabels) ? input.relevanceLabels.filter((id): id is string => typeof id === "string") : [];
    const signature = JSON.stringify([restoredDocName, fingerprintDocument(restoredDoc), restoredQuery, restoredCfgA.chunkStrategy, restoredCfgA.chunkSize, restoredCfgA.chunkOverlap]);
    setDoc(restoredDoc);
    setDocName(restoredDocName);
    setDocMeta(typeof input.docMeta === "string" ? input.docMeta : "已从实验记录恢复的文档输入");
    setQuery(restoredQuery);
    setLearningNote(typeof input.learningNote === "string" ? input.learningNote.slice(0, 500) : "");
    setCfgA(restoredCfgA);
    setCfgB(restoredCfgB ?? BASE_B);
    setCompareMode(Boolean(restoredCfgB));
    setGroundTruth({ signature, ids: relevanceIds });
    setViewTab(restoredCfgB ? "compare" : "answer");
    setRunNonce((nonce) => nonce + 1);
  }, [doc, docName, query]);
  useExperimentRunRestore("rag", applySavedRun);

  const toggleRelevanceLabel = (chunkId: string, checked: boolean) => {
    setGroundTruth((previous) => {
      const ids = previous.signature === labelSignature ? previous.ids : [];
      return {
        signature: labelSignature,
        ids: checked ? Array.from(new Set([...ids, chunkId])) : ids.filter((id) => id !== chunkId),
      };
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
    if (file.size > 10 * 1024 * 1024) {
      toast("浏览器教学实验上传限制为 10 MB", "error");
      e.target.value = "";
      return;
    }
    if (!["txt", "md", "markdown", "csv", "json", "pdf", "docx"].includes(extension)) {
      toast("支持 TXT、Markdown、CSV、JSON、PDF 与 DOCX", "error");
      e.target.value = "";
      return;
    }

    setUploading(true);
    try {
      let extracted = "";
      let metadata = "";
      if (extension === "pdf") {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const bytes = new Uint8Array(await file.arrayBuffer());
        const loadingTask = pdfjs.getDocument({ data: bytes });
        const pdf = await loadingTask.promise;
        const pages: string[] = [];
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          const page = await pdf.getPage(pageNumber);
          const content = await page.getTextContent();
          const items = content.items as { str?: string; hasEOL?: boolean }[];
          const pageText = items.map((item) => `${item.str ?? ""}${item.hasEOL ? "\n" : " "}`).join("").replace(/[ \t]+\n/g, "\n").trim();
          if (pageText) pages.push(`## Page ${pageNumber}\n\n${pageText}`);
        }
        extracted = pages.join("\n\n");
        metadata = `PDF · ${pdf.numPages} 页 · 已提取 ${pages.length} 页文本 · 图片扫描页未运行 OCR`;
        await loadingTask.destroy();
      } else if (extension === "docx") {
        const mammoth = await import("mammoth");
        const result = await mammoth.convertToMarkdown({ arrayBuffer: await file.arrayBuffer() });
        extracted = result.value;
        const warnings = result.messages.filter((message) => message.type === "warning").length;
        metadata = `DOCX · Markdown 转换 · ${warnings} 个解析提示 · 表格转换结果请检查原文`;
      } else {
        extracted = await file.text();
        metadata = `${extension.toUpperCase()} · 文本文件 · ${extracted.split(/\n/).length} 行`;
      }
      if (!extracted.trim()) {
        toast("文件中没有可检索文本；扫描版 PDF 需要 OCR 服务，当前未伪造 OCR 结果", "error");
        return;
      }
      setDoc(extracted);
      setDocName(file.name);
      setDocMeta(metadata);
      setGroundTruth({ signature: "", ids: [] });
      toast(`文档已解析：${file.name} · ${extracted.length} 字符`, "success");
    } catch (error) {
      console.error("Document parsing failed", error);
      toast("文档解析失败，请确认文件未损坏或尝试文本格式", "error");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const saveRun = async () => {
    const r = await fetch("/api/experiments/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experimentSlug: "rag",
        title: `RAG · ${cfgA.retrievalMode}/${cfgA.chunkStrategy} · "${query.slice(0, 14)}"`,
        mode: "educational_sim",
        inputJson: { query, doc, docName, docMeta, relevanceLabels: activeGroundTruth, learningNote },
        configJson: { configA: cfgA, configB: compareMode ? cfgB : null },
        outputJson: { answer: resA.answer, citations: resA.citations, stages: resA.stages.map((stage) => ({ stage: stage.stage, status: stage.status, outputPreview: stage.outputPreview })) },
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

  const executeAndRecord = async () => {
    try {
      const started = performance.now();
      const resultA = runRagPipeline(doc, query, { ...cfgA, documentName: docName }, activeGroundTruth);
      const resultB = compareMode ? runRagPipeline(doc, query, { ...cfgB, documentName: docName }, comparisonGroundTruth) : null;
      const elapsed = performance.now() - started;
      setRunNonce((n) => n + 1);
      await recordEvent({
        event_id: crypto.randomUUID(), user_id: user ? String(user.id) : null, session_id: crypto.randomUUID(),
        event_type: "experiment.completed", source_module: "rag-lab", resource_id: "rag",
        knowledge_ids: ["hybrid-retrieval-rrf"], runtime_mode: "local", timestamp: new Date().toISOString(),
        duration: elapsed, result: JSON.parse(JSON.stringify({ query, doc, docName, docMeta, learningNote,
          configA: cfgA, configB: compareMode ? cfgB : null, relevanceLabels: activeGroundTruth,
          answer: resultA.answer, metricsA: resultA.metrics, metricsB: resultB?.metrics ?? null })),
        evidence_id: null, schema_version: 1, verification: "local_computation",
      });
      toast("执行结果已保存到本机学习事件", "success");
    } catch {
      toast("执行或本地记录保存失败，请检查浏览器存储后重试", "error");
    }
  };

  const exportRun = () => {
    const payload = { experiment: "rag", exportedAt: new Date().toISOString(), input: { query, doc, docName, docMeta, relevanceLabels: activeGroundTruth, learningNote }, config: { configA: cfgA, configB: compareMode ? cfgB : null }, result: { answer: resA.answer, citations: resA.citations, metrics: { A: resA.metrics, B: resB?.metrics ?? null }, stages: resA.stages } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ai-nexus-rag-${Date.now()}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("RAG 实验 JSON 已导出", "success");
  };

  const restoreDefaults = () => {
    setDoc(DEFAULT_RAG_DOCUMENT);
    setDocName("AI Nexus RAG 教学文档.md");
    setDocMeta("Markdown · 手动编辑 · 4 个章节");
    setQuery("为什么生产环境需要混合检索与 RRF？怎么防范 ERROR_504 漏召回和权限越权？");
    setLearningNote("");
    setCfgA(BASE_A);
    setCfgB(BASE_B);
    setCompareMode(true);
    setGroundTruth({ signature: "", ids: [] });
    setViewTab("compare");
    setRunNonce((nonce) => nonce + 1);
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
          <input aria-label="RAG 学习备注" value={learningNote} onChange={(event) => setLearningNote(event.target.value)} maxLength={500} placeholder="学习备注（随实验记录保存）" className="mt-2 w-full max-w-xl rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[10px]" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={restoreDefaults} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium"><RotateCcw className="h-3.5 w-3.5" />恢复默认</button>
          <button type="button" aria-pressed={compareMode} onClick={() => setCompareMode((v) => !v)} className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${compareMode ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)]"}`}>
            <GitCompare className="h-3.5 w-3.5" /> {compareMode ? "已开启 A/B 对比" : "开启 A/B 对比"}
          </button>
          <button type="button" onClick={executeAndRecord} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)]">
            <Play className="h-3.5 w-3.5 text-[var(--accent-text)]" /> 重新执行
          </button>
          <button type="button" onClick={exportRun} className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent)]"><Download className="h-3.5 w-3.5" />导出 JSON</button>
          <button type="button" onClick={saveRun} className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]">
            <Save className="h-3.5 w-3.5" /> 保存实验与对比
          </button>
        </div>
      </div>

      {/* Input Row: Document + Query */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="rag-document" className="text-xs font-semibold">实验文档 · {docName}（{doc.length.toLocaleString()} 字符）</label>
            <label className={`inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--focus-ring)] ${uploading ? "cursor-wait opacity-60" : "cursor-pointer hover:border-[var(--accent)]"}`}>
              <Upload aria-hidden="true" className="h-3 w-3" /> {uploading ? "正在解析…" : "导入 PDF / DOCX / TXT / MD"}
              <input type="file" accept=".txt,.md,.markdown,.csv,.json,.pdf,.docx" onChange={handleFileUpload} disabled={uploading} className="sr-only" />
            </label>
          </div>
          <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[10px] text-[var(--text-muted)]">{docMeta} · 文件在浏览器本地解析，不上传到服务器；扫描版 PDF 不含 OCR。</div>
          <textarea id="rag-document" rows={6} value={doc} onChange={(e) => { setDoc(e.target.value); setDocName("手动编辑文档.md"); setDocMeta("Markdown · 手动编辑"); }} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11.5px] leading-relaxed focus:border-[var(--accent)] focus:outline-none" />
          <div>
            <label htmlFor="rag-query" className="mb-1 block text-xs font-semibold">测试问题 (Query)</label>
            <input id="rag-query" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs focus:border-[var(--accent)] focus:outline-none" />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {["父子切片的推荐长度是多少？", "PagedAttention 如何减少显存碎片？", "公司年假怎么休？（测试拒答）"].map((q) => (
                <button key={q} type="button" onClick={() => setQuery(q)} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent)]">{q}</button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${compareMode ? "lg:col-span-7 grid sm:grid-cols-2" : "lg:col-span-7"} gap-3`}>
          <div className="rounded-lg border border-[var(--accent)] bg-[var(--bg-surface)] p-3.5">
            <div className="mb-2 text-xs font-bold text-[var(--accent-text)]">配置 A（主实验 · {cfgA.retrievalMode.toUpperCase()}）</div>
            <ConfigForm cfg={cfgA} onChange={setCfgA} idPrefix="rag-config-a" />
          </div>
          {compareMode && (
            <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3.5">
              <div className="mb-2 text-xs font-bold text-[var(--text-secondary)]">配置 B（对照基线 · {cfgB.retrievalMode.toUpperCase()}）</div>
              <ConfigForm cfg={cfgB} onChange={setCfgB} idPrefix="rag-config-b" />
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
          <button key={t.id} type="button" aria-pressed={viewTab === t.id} onClick={() => setViewTab(t.id as typeof viewTab)} className={`rounded-md px-3 py-1.5 font-medium ${viewTab === t.id ? "bg-[var(--accent)] text-[var(--accent-foreground)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)]"}`}>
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
                  {resB && <th className="px-4 py-2.5 text-right text-[var(--text-secondary)]">配置 B（{cfgB.retrievalMode}/{cfgB.chunkStrategy}）</th>}
                  {resB && <th className="px-4 py-2.5 text-right">差值 (A − B)</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] font-mono">
                {[
                  { key: "contextPrecision", label: "Precision@K（需标注集）", format: "ratio", a: resA.metrics.contextPrecision, b: resB?.metrics.contextPrecision ?? null },
                  { key: "contextRecall", label: "Recall@K（需标注集）", format: "ratio", a: resA.metrics.contextRecall, b: resB?.metrics.contextRecall ?? null },
                  { key: "mrr", label: "MRR（需标注集）", format: "score", a: resA.metrics.mrr, b: resB?.metrics.mrr ?? null },
                  { key: "ndcgAtK", label: "NDCG@K（需标注集）", format: "score", a: resA.metrics.ndcgAtK, b: resB?.metrics.ndcgAtK ?? null },
                  { key: "evaluationLabels", label: "匹配的 Ground Truth Chunk 数", format: "raw", a: resA.metrics.evaluationLabels, b: resB?.metrics.evaluationLabels ?? null },
                  { key: "faithfulness", label: "Faithfulness（需评审器）", format: "ratio", a: resA.metrics.faithfulness, b: resB?.metrics.faithfulness ?? null },
                  { key: "answerRelevancy", label: "Answer Relevancy（需评审器）", format: "ratio", a: resA.metrics.answerRelevancy, b: resB?.metrics.answerRelevancy ?? null },
                  { key: "avgScore", label: "最终检索分数均值", format: "score", a: resA.metrics.avgScore, b: resB?.metrics.avgScore ?? null },
                  { key: "chunkCount", label: "切片总数", format: "raw", a: resA.metrics.chunkCount, b: resB?.metrics.chunkCount ?? null },
                  { key: "retrievedCount", label: "最终入 Prompt 切片数", format: "raw", a: resA.metrics.retrievedCount, b: resB?.metrics.retrievedCount ?? null },
                  { key: "totalTokens", label: "Token 数估算（教学规则）", format: "raw", a: resA.metrics.totalTokens, b: resB?.metrics.totalTokens ?? null },
                  { key: "totalLatencyMs", label: "本地流水线实测耗时（ms）", format: "raw", a: resA.metrics.totalLatencyMs, b: resB?.metrics.totalLatencyMs ?? null },
                ].map((row) => {
                  const format = (value: number | null) => {
                    if (row.key === "totalLatencyMs" && !mounted) return "—";
                    if (value === null) {
                      const labelMetric = ["contextPrecision", "contextRecall", "mrr", "ndcgAtK"].includes(row.key);
                      return labelMetric && !sameChunking && activeGroundTruth.length > 0 ? "切片边界不同" : "需标注 / 评审";
                    }
                    return row.format === "ratio" ? `${(value * 100).toFixed(1)}%` : row.format === "raw" ? `${value}` : value.toFixed(4);
                  };
                  const diff = row.key === "totalLatencyMs" && !mounted
                    ? null
                    : row.a !== null && row.b !== null ? row.a - row.b : null;
                  return (
                    <tr key={row.key}>
                      <td className="px-4 py-2 font-sans font-medium text-[var(--text-primary)]">{row.label}</td>
                      <td className="px-4 py-2 text-right font-semibold">{format(row.a)}</td>
                      {resB && <td className="px-4 py-2 text-right">{format(row.b)}</td>}
                      {resB && <td className="px-4 py-2 text-right text-[var(--text-muted)]">{diff === null ? "—" : `${diff > 0 ? "+" : ""}${row.format === "ratio" ? `${(diff * 100).toFixed(1)}%` : row.format === "raw" ? Math.round(diff) : diff.toFixed(4)}`}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="rounded border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2 text-[10px] leading-relaxed text-[var(--text-secondary)]">
            检索指标只有在「文档切片」中为当前 Query 标注相关 Chunk 后才计算；未标注时显示“需标注 / 评审”。配置 B 只有在与 A 的 Chunk 边界完全相同时才复用标签；切片策略、长度或重叠不同则显示“切片边界不同”，避免把 A 的标签错误套到不同的块上。Faithfulness 与 Answer Relevancy 依赖真实 LLM-as-a-Judge 或人工评审，当前不伪造分数。当前 Reranker 与 Embedding 均为明确标记的本地教学实现。
          </p>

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
                    {item.matchedTerms.map((mt) => <span key={mt} className="rounded bg-[var(--success-soft)] px-1.5 py-0 text-[10px] text-[var(--success)]">{mt}</span>)}
                  </div>
                )}
              </div>
            ))}
            {resA.finalContext.length === 0 && <p className="py-8 text-center text-xs text-[var(--warning)]">无切片满足相似度阈值 ≥ {cfgA.scoreThreshold}，已触发安全拒答。</p>}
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
                    {st.status === "completed" && <span className="inline-flex items-center gap-1 text-[var(--success)]"><CheckCircle2 className="h-3.5 w-3.5" /> 完成</span>}
                    {st.status === "skipped" && <span className="inline-flex items-center gap-1 text-[var(--text-muted)]"><MinusCircle className="h-3.5 w-3.5" /> 跳过</span>}
                    {st.status === "warning" && <span className="inline-flex items-center gap-1 text-[var(--warning)]"><AlertTriangle className="h-3.5 w-3.5" /> 告警</span>}
                  </td>
                  <td className="px-3 py-2 text-[var(--text-secondary)]">{st.summary}</td>
                  <td className="px-3 py-2 font-mono text-[10.5px] text-[var(--text-muted)] max-w-[260px] truncate">{st.outputPreview}</td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">{mounted ? st.durationMs : "—"}ms</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewTab === "chunks" && (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          <div className="col-span-full flex flex-wrap items-start justify-between gap-3 rounded-md border border-[var(--border-default)] bg-[var(--surface)] p-3">
            <div>
              <h2 className="text-xs font-semibold">当前文档切片 · {resA.chunks.length} chunks</h2>
              <p className="mt-1 text-[10px] leading-relaxed text-[var(--text-muted)]">Chunk Size / Overlap / 策略变化会重新切片。勾选与当前 Query 相关的块，为 Precision@K、Recall@K、MRR、NDCG@K 建立真实 ground truth；切片或 Query 改变后标签自动失效。</p>
            </div>
            <div className="rounded border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2.5 py-1.5 font-mono text-[10px]">Ground truth: {activeGroundTruth.length} 个相关块</div>
          </div>
          {resA.chunks.map((ck) => (
            <div key={ck.id} className="space-y-2 rounded-md border border-[var(--border-default)] bg-[var(--surface)] p-3 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono text-[10px] text-[var(--text-muted)]">
                    <span className="font-semibold text-[var(--accent-text)]">{ck.id}</span>
                    <span>{ck.charCount} 字 · ~{ck.tokenEstimate} tok</span>
                  </div>
                  {ck.heading && <div className="mt-1 text-[11px] font-medium text-[var(--text-primary)]">{ck.heading}</div>}
                </div>
                <label className="flex shrink-0 items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[9px] text-[var(--text-secondary)]" title="标记此 Chunk 对当前 Query 相关">
                  <input type="checkbox" checked={activeGroundTruth.includes(ck.id)} onChange={(event) => toggleRelevanceLabel(ck.id, event.target.checked)} />相关
                </label>
              </div>
              <div className="flex flex-wrap gap-1 text-[9px] text-[var(--muted-foreground)]">
                <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5">Source: {ck.source ?? docName}</span>
                {ck.page && <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5">Page {ck.page}</span>}
                {ck.parentId && <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5">Parent {ck.parentId}</span>}
                <span className="rounded bg-[var(--surface-secondary)] px-1.5 py-0.5">{cfgA.chunkStrategy}</span>
              </div>
              <p className="whitespace-pre-wrap leading-relaxed text-[var(--text-secondary)]">{ck.text}</p>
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
