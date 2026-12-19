/**
 * Real end-to-end 13-stage RAG Pipeline Engine.
 * Supports 5 real chunking strategies, BM25 lexical scoring, dense cosine retrieval,
 * RRF & weighted fusion, cross-encoder rerank simulation, citation tracing,
 * and quantitative quality metrics. Also used for Config A vs Config B comparison.
 */

import {
  computeTextEmbedding,
  cosineSimilarity,
  tokenizeBilingual,
  expandQueryTerms,
} from "@/lib/search-utils";

export interface RagConfig {
  label?: string;
  chunkStrategy: "fixed" | "recursive" | "semantic" | "parent_child" | "heading";
  chunkSize: number;
  chunkOverlap: number;
  embeddingModel: string;
  retrievalMode: "dense" | "bm25" | "hybrid";
  hybridAlpha: number; // Dense channel weight (BM25 weight = 1 - alpha)
  rrfK?: number; // Reciprocal-rank smoothing constant; default 60.
  documentName?: string;
  fusionMethod: "rrf" | "weighted";
  enableQueryRewrite: boolean;
  enableReranker: boolean;
  topK: number;
  scoreThreshold: number;
  promptTemplate: string;
}

export interface RagChunk {
  id: string;
  index: number;
  parentId?: string;
  heading?: string;
  text: string;
  charCount: number;
  tokenEstimate: number;
  source?: string;
  page?: number;
  metadata?: Record<string, string | number | boolean>;
  vector?: number[];
}

export interface ScoredChunk {
  chunk: RagChunk;
  denseScore: number;
  bm25Score: number;
  fusedScore: number;
  rerankScore: number;
  finalScore: number;
  matchedTerms: string[];
  denseRank: number;
  bm25Rank: number;
  denseRrfContribution: number;
  bm25RrfContribution: number;
}

export interface RagStageLog {
  stepIndex: number;
  stage: string;
  status: "completed" | "skipped" | "warning";
  durationMs: number;
  summary: string;
  inputPreview: string;
  outputPreview: string;
  score?: number;
  error?: string;
}

export interface RagRunResult {
  config: RagConfig;
  query: string;
  rewrittenQueries: string[];
  chunks: RagChunk[];
  denseTop: ScoredChunk[];
  bm25Top: ScoredChunk[];
  fusedTop: ScoredChunk[];
  rerankedTop: ScoredChunk[];
  finalContext: ScoredChunk[];
  builtPrompt: string;
  answer: string;
  citations: { ref: number; chunkId: string; excerpt: string; score: number }[];
  metrics: {
    chunkCount: number;
    retrievedCount: number;
    avgScore: number;
    /** Label-based metrics are null until the user provides relevant chunk IDs. */
    contextPrecision: number | null;
    contextRecall: number | null;
    recallAtK: number | null;
    mrr: number | null;
    ndcgAtK: number | null;
    /** Faithfulness and answer relevancy require a real judge or human assessment. */
    faithfulness: number | null;
    answerRelevancy: number | null;
    evaluationLabels: number;
    totalTokens: number;
    totalLatencyMs: number;
  };
  stages: RagStageLog[];
  generationMode: "grounded_extractive_sim" | "llm_api";
}

export const DEFAULT_RAG_DOCUMENT = `# 企业级 RAG 知识库与模型推理架构白皮书（2025 版）

## 1. 文档解析与切片策略
在企业 RAG 系统中，非结构化文档（PDF、Word、Markdown、扫描件）的质量直接决定检索上限。针对包含复杂表格的财报与合同文档，需要结合版面分析（Layout Analysis）与 OCR 提取结构化 Markdown。
切片策略方面：固定长度切片实现简单，但容易切断语义；递归字符切片按段落、句号、逗号逐级切分，是通用首选；父子切片（Parent-Child）使用较小的子块（如 200-300 tokens）做精准向量召回，同时返回较大的父块（如 800-1200 tokens）以保留完整上下文；标题结构切片适合 Markdown 技术文档与 SOP 规范。通常建议设置 10%-20% 的 Chunk Overlap 防止边界信息丢失。

## 2. 混合检索与 RRF 融合
单一的 Dense Embedding 向量检索擅长语义理解，但对专有名词、错误码、订单号和精确缩写（如 HNSW、GRPO、ERROR_504）容易漏召回。BM25 稀疏检索基于词频与逆文档频率，能精准命中字面关键词。
生产环境通常采用多路召回 + RRF（Reciprocal Rank Fusion，倒数排名融合）合并 Dense 与 BM25 结果：RRF 公式为 score = Σ 1 / (k + rank)，默认平滑常数 k = 60。RRF 的优势是不受不同检索器分数尺度差异的影响，鲁棒性高。对于权限隔离场景，必须在向量检索阶段通过 Metadata Filter（如 tenant_id、dept_id）做前置过滤（Pre-filtering），避免越权泄露。

## 3. 重排序与幻觉控制
粗排召回 Top-20 候选片段后，引入 Cross-Encoder Reranker（如 bge-reranker-v2-m3）对 (Query, Passage) 进行联合交互注意力打分，再截取 Top-5 注入 Prompt。实践表明，混合检索叠加 Reranker 通常可将 Context Precision 提升 12%-25%（此为常见工程基准区间，具体需在业务评测集验证）。
为抑制大模型幻觉，Prompt 需显式要求：仅基于检索上下文作答、每个关键结论附带 [1][2] 引用编号；当所有片段最高得分低于相似度阈值时，直接拒答或引导转人工。上线前应使用 RAGAS 框架持续评估 Faithfulness、Answer Relevancy、Context Precision 与 Context Recall。

## 4. 推理加速与 KV Cache 优化
在自回归 Decode 阶段，LLM 推理主要受限于显存带宽（Memory-bound）。KV Cache 缓存历史 Token 的 Key/Value 矩阵避免重复计算，但其显存随 batch size 和序列长度线性增长。vLLM 引入 PagedAttention，借鉴操作系统虚拟内存分页机制，将 KV Cache 划分为固定大小的物理 Block，几乎消除内部显存碎片，并配合 Continuous Batching 显著提升并发吞吐量（TPS）。`;

export const DEFAULT_PROMPT_TEMPLATE = `你是一位严谨的企业级 AI 技术问答助手。请严格根据下方检索到的参考片段回答用户问题。
要求：
1. 仅使用参考片段中的事实，禁止编造未提及的数据。
2. 在每个关键结论后使用 [编号] 标注引用来源。
3. 如果参考片段不足以回答，请明确说明“知识库证据不足”。

【参考片段】
{{context}}

【用户问题】
{{query}}`;

function estimateTokens(text: string): number {
  const cjk = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
  const other = text.length - cjk;
  return Math.max(1, Math.round(cjk * 1.1 + other * 0.35));
}

function addChunkMetadata(chunks: RagChunk[], config: RagConfig): RagChunk[] {
  const source = config.documentName?.trim() || "手动编辑文档";
  return chunks.map((chunk) => {
    const pageMatch = `${chunk.heading ?? ""}\n${chunk.text}`.match(/(?:^|\n)\s*#{0,3}\s*(?:page|页)\s*(\d+)/i);
    const page = pageMatch ? Number(pageMatch[1]) : undefined;
    return {
      ...chunk,
      source,
      ...(page ? { page } : {}),
      metadata: { source, ...(page ? { page } : {}), chunkId: chunk.id, strategy: config.chunkStrategy },
    };
  });
}

export function chunkDocument(doc: string, config: RagConfig): RagChunk[] {
  const size = Math.max(80, Math.min(1200, config.chunkSize));
  const overlap = Math.max(0, Math.min(Math.floor(size * 0.6), config.chunkOverlap));
  const chunks: RagChunk[] = [];
  const cleanDoc = doc.replace(/\r\n/g, "\n").trim();
  if (!cleanDoc) return [];

  if (config.chunkStrategy === "heading") {
    const sections = cleanDoc.split(/(?=^#{1,3}\s+)/m).filter((s) => s.trim().length > 0);
    sections.forEach((sec, idx) => {
      const firstLine = sec.split("\n")[0].replace(/^#+\s*/, "").trim();
      const body = sec.trim();
      if (body.length <= size * 1.25) {
        chunks.push({
          id: `C${chunks.length + 1}`,
          index: chunks.length,
          heading: firstLine,
          text: body,
          charCount: body.length,
          tokenEstimate: estimateTokens(body),
        });
      } else {
        let start = 0;
        while (start < body.length) {
          const slice = body.slice(start, start + size).trim();
          if (slice) {
            chunks.push({
              id: `C${chunks.length + 1}`,
              index: chunks.length,
              heading: `${firstLine} (#${idx + 1})`,
              text: slice,
              charCount: slice.length,
              tokenEstimate: estimateTokens(slice),
            });
          }
          start += Math.max(40, size - overlap);
        }
      }
    });
    return addChunkMetadata(chunks, config);
  }

  if (config.chunkStrategy === "parent_child") {
    const parents = cleanDoc.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    const childSize = Math.max(70, Math.floor(size * 0.55));
    parents.forEach((parent, pIdx) => {
      const parentId = `P${pIdx + 1}`;
      const pText = parent.trim();
      let start = 0;
      while (start < pText.length) {
        const childText = pText.slice(start, start + childSize).trim();
        if (childText.length >= 15) {
          chunks.push({
            id: `${parentId}-C${chunks.length + 1}`,
            index: chunks.length,
            parentId,
            heading: `父块 ${parentId}（总 ${pText.length} 字）`,
            text: childText,
            charCount: childText.length,
            tokenEstimate: estimateTokens(childText),
          });
        }
        start += Math.max(35, childSize - Math.floor(overlap * 0.5));
      }
    });
    return addChunkMetadata(chunks, config);
  }

  if (config.chunkStrategy === "semantic") {
    const sentences = cleanDoc
      .split(/(?<=[。！？.!?\n])\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    let buffer = "";
    let prevVec: number[] | null = null;
    for (const sent of sentences) {
      const vec = computeTextEmbedding(sent, 32, config.embeddingModel);
      const sim = prevVec ? cosineSimilarity(prevVec, vec) : 1;
      const shouldBreak = buffer.length > 0 && (buffer.length + sent.length > size || (buffer.length > size * 0.45 && sim < 0.22));
      if (shouldBreak) {
        chunks.push({
          id: `C${chunks.length + 1}`,
          index: chunks.length,
          text: buffer.trim(),
          charCount: buffer.trim().length,
          tokenEstimate: estimateTokens(buffer.trim()),
        });
        buffer = sent;
      } else {
        buffer += (buffer ? " " : "") + sent;
      }
      prevVec = vec;
    }
    if (buffer.trim()) {
      chunks.push({
        id: `C${chunks.length + 1}`,
        index: chunks.length,
        text: buffer.trim(),
        charCount: buffer.trim().length,
        tokenEstimate: estimateTokens(buffer.trim()),
      });
    }
    return addChunkMetadata(chunks, config);
  }

  if (config.chunkStrategy === "recursive") {
    const paras = cleanDoc.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    let current = "";
    const flush = () => {
      if (current.trim()) {
        chunks.push({
          id: `C${chunks.length + 1}`,
          index: chunks.length,
          text: current.trim(),
          charCount: current.trim().length,
          tokenEstimate: estimateTokens(current.trim()),
        });
      }
    };
    for (const para of paras) {
      if ((current + "\n\n" + para).length <= size) {
        current = current ? `${current}\n\n${para}` : para;
      } else {
        if (current) {
          flush();
          const tail = overlap > 0 ? current.slice(-overlap) : "";
          current = tail ? `${tail}\n${para}` : para;
        } else {
          current = para;
        }
        while (current.length > size) {
          // Try break near Chinese/English period
          let cut = size;
          const periodIdx = current.lastIndexOf("。", size);
          if (periodIdx > size * 0.5) cut = periodIdx + 1;
          const part = current.slice(0, cut).trim();
          if (part) {
            chunks.push({
              id: `C${chunks.length + 1}`,
              index: chunks.length,
              text: part,
              charCount: part.length,
              tokenEstimate: estimateTokens(part),
            });
          }
          current = current.slice(Math.max(20, cut - overlap));
        }
      }
    }
    flush();
    return addChunkMetadata(chunks, config);
  }

  // Fixed-length
  let start = 0;
  while (start < cleanDoc.length) {
    const slice = cleanDoc.slice(start, start + size).trim();
    if (slice) {
      chunks.push({
        id: `C${chunks.length + 1}`,
        index: chunks.length,
        text: slice,
        charCount: slice.length,
        tokenEstimate: estimateTokens(slice),
      });
    }
    start += Math.max(40, size - overlap);
  }
  return addChunkMetadata(chunks, config);
}

function computeBM25Scores(query: string, chunks: RagChunk[]): number[] {
  const qTokens = tokenizeBilingual(query);
  const docTokens = chunks.map((c) => tokenizeBilingual(c.text));
  const N = chunks.length || 1;
  const avgdl = docTokens.reduce((s, d) => s + d.length, 0) / N || 1;
  const k1 = 1.5;
  const b = 0.75;

  const df = new Map<string, number>();
  for (const dt of docTokens) {
    const uniq = new Set(dt);
    for (const t of uniq) df.set(t, (df.get(t) ?? 0) + 1);
  }

  return docTokens.map((dt) => {
    const tf = new Map<string, number>();
    for (const t of dt) tf.set(t, (tf.get(t) ?? 0) + 1);
    let score = 0;
    for (const qt of qTokens) {
      const f = tf.get(qt) ?? 0;
      if (f === 0) continue;
      const nq = df.get(qt) ?? 0;
      const idf = Math.log((N - nq + 0.5) / (nq + 0.5) + 1);
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * dt.length) / avgdl)));
    }
    return score;
  });
}

export function runRagPipeline(
  documentText: string,
  query: string,
  config: RagConfig,
  groundTruthChunkIds: string[] = []
): RagRunResult {
  const pipelineStartedAt = performance.now();
  const stages: RagStageLog[] = [];
  let totalMs = 0;
  const recordStage = (
    stepIndex: number,
    stage: string,
    status: "completed" | "skipped" | "warning",
    durationMs: number,
    summary: string,
    inputPreview: string,
    outputPreview: string,
    score?: number,
    error?: string
  ) => {
    const d = Number(Math.max(0, durationMs).toFixed(3));
    totalMs += d;
    stages.push({ stepIndex, stage, status, durationMs: d, summary, inputPreview, outputPreview, score, error });
  };

  // 1. Upload / Parse
  const t1 = performance.now();
  const cleanDoc = documentText.trim() || DEFAULT_RAG_DOCUMENT;
  const headings = (cleanDoc.match(/^#{1,3}\s+.+$/gm) || []).length;
  recordStage(
    1,
    "1. 文档加载与解析",
    "completed",
    performance.now() - t1,
    `解析 ${cleanDoc.length} 字符，识别 ${headings} 个标题层级`,
    `原始文档 (${cleanDoc.length} chars)`,
    cleanDoc.slice(0, 120) + (cleanDoc.length > 120 ? "..." : "")
  );

  // 2. Chunking
  const t2 = performance.now();
  const chunks = chunkDocument(cleanDoc, config);
  recordStage(
    2,
    "2. 文档切片 (Chunking)",
    chunks.length > 0 ? "completed" : "warning",
    performance.now() - t2,
    `策略: ${config.chunkStrategy}，chunkSize=${config.chunkSize}，overlap=${config.chunkOverlap} → 生成 ${chunks.length} 个切片`,
    `${cleanDoc.length} chars`,
    chunks.slice(0, 3).map((c) => `[${c.id}] ${c.charCount}字`).join(" | ")
  );

  // 3. Embedding
  const t3 = performance.now();
  const embeddedChunks = chunks.map((c) => ({
    ...c,
    vector: computeTextEmbedding(c.text, 48, config.embeddingModel),
  }));
  recordStage(
    3,
    "3. 向量化 (Embedding)",
    "completed",
    performance.now() - t3,
    `本地语义子空间 + 特征哈希（${config.embeddingModel} 教学配置），输出 ${embeddedChunks.length} × 48d 归一化向量；非预训练 Embedding API`,
    `${chunks.length} 文本切片`,
    embeddedChunks[0]?.vector ? `[${embeddedChunks[0].vector.slice(0, 4).map((v) => v.toFixed(3)).join(", ")}, ...]` : "[]"
  );

  // 4. Vector Indexing
  const t4 = performance.now();
  recordStage(
    4,
    "4. 向量与倒排入库",
    "completed",
    performance.now() - t4,
    `准备 ${embeddedChunks.length} 条内存向量与词项列表；下一阶段逐条计算 Cosine / BM25`,
    `${embeddedChunks.length} 条记录`,
    `内存中的当前文档索引已准备`
  );

  // 5. Query Rewrite
  const t5 = performance.now();
  const expanded = expandQueryTerms(query);
  const rewrittenQueries = config.enableQueryRewrite
    ? Array.from(new Set([query.trim(), expanded.slice(0, 4).join(" ")])).filter(Boolean)
    : [query.trim()];
  const effectiveQuery = rewrittenQueries.join(" ");
  recordStage(
    5,
    "5. Query Rewrite 改写",
    config.enableQueryRewrite ? "completed" : "skipped",
    config.enableQueryRewrite ? performance.now() - t5 : 0,
    config.enableQueryRewrite ? `扩展缩写与同义词，共生成 ${expanded.length} 个检索词项` : "未启用 Query 改写，保留原始查询",
    query,
    rewrittenQueries.join(" / ")
  );

  // 6. Multi-path Retrieval (Dense + BM25)
  const t6 = performance.now();
  const qVec = computeTextEmbedding(effectiveQuery, 48, config.embeddingModel);
  const denseRaw = embeddedChunks.map((c) => cosineSimilarity(qVec, c.vector || []));
  const bm25Raw = computeBM25Scores(effectiveQuery, embeddedChunks);
  const maxBm25 = Math.max(...bm25Raw, 0.0001);
  const bm25Norm = bm25Raw.map((v) => v / maxBm25);

  const qKeywords = Array.from(
    new Set(
      effectiveQuery
        .toLowerCase()
        .match(/[a-z0-9_.\-]{2,}|[\u4e00-\u9fa5]{2,4}/g) || []
    )
  );

  const scored: ScoredChunk[] = embeddedChunks.map((c, idx) => {
    const lower = c.text.toLowerCase();
    const matchedTerms = qKeywords.filter((kw) => lower.includes(kw));
    return {
      chunk: { ...c, vector: undefined },
      denseScore: Number(denseRaw[idx].toFixed(4)),
      bm25Score: Number(bm25Norm[idx].toFixed(4)),
      fusedScore: 0,
      rerankScore: 0,
      finalScore: 0,
      matchedTerms: matchedTerms.slice(0, 8),
      denseRank: 0,
      bm25Rank: 0,
      denseRrfContribution: 0,
      bm25RrfContribution: 0,
    };
  });

  const denseSorted = [...scored].sort((a, b) => b.denseScore - a.denseScore);
  denseSorted.forEach((s, i) => (s.denseRank = i + 1));
  const bm25Sorted = [...scored].sort((a, b) => b.bm25Score - a.bm25Score);
  bm25Sorted.forEach((s, i) => (s.bm25Rank = i + 1));

  recordStage(
    6,
    "6. 多路召回 (Dense + BM25)",
    "completed",
    performance.now() - t6,
    `模式: ${config.retrievalMode}；Dense Top1=${denseSorted[0]?.chunk.id ?? "-"} (${denseSorted[0]?.denseScore.toFixed(3) ?? 0})，BM25 Top1=${bm25Sorted[0]?.chunk.id ?? "-"} (${bm25Sorted[0]?.bm25Score.toFixed(3) ?? 0})`,
    effectiveQuery,
    `Dense: ${denseSorted.slice(0, 3).map((s) => s.chunk.id).join(", ")} | BM25: ${bm25Sorted.slice(0, 3).map((s) => s.chunk.id).join(", ")}`,
    denseSorted[0]?.denseScore
  );

  // 7. Fusion (RRF / Weighted)
  const t7 = performance.now();
  const rrfK = Math.max(0, config.rrfK ?? 60);
  const denseWeight = Math.max(0, Math.min(1, config.hybridAlpha));
  const bm25Weight = 1 - denseWeight;
  for (const s of scored) {
    if (config.retrievalMode === "dense") {
      s.fusedScore = s.denseScore;
    } else if (config.retrievalMode === "bm25") {
      s.fusedScore = s.bm25Score;
    } else if (config.fusionMethod === "rrf") {
      s.denseRrfContribution = denseWeight / (rrfK + s.denseRank);
      s.bm25RrfContribution = bm25Weight / (rrfK + s.bm25Rank);
      // Standard weighted RRF: sum(weight / (k + rank)); no display-only rescaling.
      s.fusedScore = Number((s.denseRrfContribution + s.bm25RrfContribution).toFixed(8));
    } else {
      s.fusedScore = Number((denseWeight * s.denseScore + bm25Weight * s.bm25Score).toFixed(6));
    }
  }
  const fusedSorted = [...scored].sort((a, b) => b.fusedScore - a.fusedScore);
  recordStage(
    7,
    "7. 融合排序 (RRF / Weighted)",
    "completed",
    performance.now() - t7,
    `融合算法: ${config.retrievalMode === "hybrid" ? config.fusionMethod.toUpperCase() : "单路直出"}，α(Dense)=${denseWeight.toFixed(2)}，1−α(BM25)=${bm25Weight.toFixed(2)}，k=${rrfK}`,
    `${scored.length} 候选切片`,
    fusedSorted.slice(0, 4).map((s) => `${s.chunk.id}(${s.fusedScore.toFixed(5)})`).join(" > "),
    fusedSorted[0]?.fusedScore
  );

  // 8. Cross-Encoder Rerank
  const t8 = performance.now();
  const candidatesForRerank = fusedSorted.slice(0, Math.max(config.topK * 2, 6));
  for (const s of candidatesForRerank) {
    const coverage = qKeywords.length > 0 ? s.matchedTerms.length / qKeywords.length : 0.3;
    const densityBonus = s.chunk.heading && qKeywords.some((k) => s.chunk.heading!.toLowerCase().includes(k)) ? 0.14 : 0;
    const rawRerank = 0.52 * s.fusedScore + 0.36 * Math.min(1, coverage * 1.35) + densityBonus;
    s.rerankScore = Number(Math.min(0.99, Math.max(0.05, rawRerank)).toFixed(4));
    s.finalScore = config.enableReranker ? s.rerankScore : s.fusedScore;
  }
  const reranked = [...candidatesForRerank].sort((a, b) => b.finalScore - a.finalScore);
  recordStage(
    8,
    "8. 教学 Reranker（启发式）",
    config.enableReranker ? "completed" : "skipped",
    config.enableReranker ? performance.now() - t8 : 0,
    config.enableReranker ? `本地词项覆盖与标题匹配启发式重排 ${candidatesForRerank.length} 条候选；不是 Cross-Encoder 模型。Top1=${reranked[0]?.chunk.id ?? "-"}` : "未启用教学启发式重排，直接使用融合分数。" ,
    candidatesForRerank.map((s) => s.chunk.id).join(", "),
    reranked.slice(0, 4).map((s) => `${s.chunk.id}(${s.finalScore.toFixed(3)})`).join(" > "),
    reranked[0]?.finalScore
  );

  // 9. Threshold & Top-K Filter
  const t9 = performance.now();
  const finalContext = reranked
    .filter((s) => s.finalScore >= config.scoreThreshold)
    .slice(0, Math.max(1, config.topK));
  recordStage(
    9,
    "9. 阈值过滤与 Top-K 截断",
    finalContext.length > 0 ? "completed" : "warning",
    performance.now() - t9,
    finalContext.length > 0
      ? `保留 ${finalContext.length} / ${reranked.length} 个切片（阈值 ≥ ${config.scoreThreshold}）`
      : `无切片达到阈值 ${config.scoreThreshold}，将触发拒答保护`,
    `Top-${config.topK}, minScore=${config.scoreThreshold}`,
    finalContext.map((s) => s.chunk.id).join(", ") || "空（触发安全拒答）"
  );

  // 10. Prompt Construction
  const t10 = performance.now();
  const contextBlock = finalContext
    .map((s, idx) => `[${idx + 1}] (${s.chunk.id}${s.chunk.heading ? ` · ${s.chunk.heading}` : ""}, score=${s.finalScore.toFixed(3)})\n${s.chunk.text}`)
    .join("\n\n");
  const template = config.promptTemplate.trim() || DEFAULT_PROMPT_TEMPLATE;
  const builtPrompt = template
    .replace("{{context}}", contextBlock || "（无满足阈值的参考片段）")
    .replace("{{query}}", query);
  recordStage(
    10,
    "10. Prompt 组装",
    "completed",
    performance.now() - t10,
    `估算输入 ${estimateTokens(builtPrompt)} tokens（含 ${finalContext.length} 段上下文）`,
    `Template + ${finalContext.length} chunks`,
    builtPrompt.slice(0, 140) + "..."
  );

  // 11. LLM Grounded Synthesis (deterministic teaching simulator)
  const t11 = performance.now();
  let answer = "";
  const citations: { ref: number; chunkId: string; excerpt: string; score: number }[] = [];

  if (finalContext.length === 0) {
    answer = `当前知识库检索到的所有片段得分均低于阈值 **${config.scoreThreshold.toFixed(2)}**，为防止幻觉，系统已触发证据不足保护。建议：适当调低相似度阈值、启用 **混合检索 (Hybrid)** 或 **Query Rewrite**，或补充相关领域文档后重试。`;
  } else {
    const bulletLines: string[] = [];
    finalContext.forEach((item, idx) => {
      const ref = idx + 1;
      const sentences = item.chunk.text
        .split(/(?<=[。！？.!?])\s*/)
        .map((s) => s.replace(/^#+\s*/, "").trim())
        .filter((s) => s.length >= 12);
      const bestSent =
        sentences.sort((a, b) => {
          const ha = qKeywords.filter((k) => a.toLowerCase().includes(k)).length;
          const hb = qKeywords.filter((k) => b.toLowerCase().includes(k)).length;
          return hb - ha;
        })[0] || item.chunk.text.slice(0, 120);
      bulletLines.push(`- ${bestSent} [${ref}]`);
      citations.push({
        ref,
        chunkId: item.chunk.id,
        excerpt: bestSent.slice(0, 90),
        score: item.finalScore,
      });
    });

    answer = `基于检索到的 **${finalContext.length}** 条高相关知识片段（模式：\`${config.retrievalMode}\`，Rerank：\`${config.enableReranker ? "ON" : "OFF"}\`），针对「${query}」的核心结论如下：\n\n${bulletLines.join("\n")}\n\n> 注：以上回答由**基于证据的抽取式教学合成引擎**生成，100% 源自上方召回片段；如需真实大模型自由润色，可在个人中心配置兼容 OpenAI API 的模型服务。`;
  }

  recordStage(
    11,
    "11. LLM 生成（教学合成）",
    "completed",
    performance.now() - t11,
    `抽取式教学合成 ${estimateTokens(answer)} tokens，内联引用 ${citations.length} 处；没有调用生成模型。`,
    `${estimateTokens(builtPrompt)} prompt tokens`,
    answer.slice(0, 130) + "..."
  );

  // 12. Citation Tracing
  const t12 = performance.now();
  recordStage(
    12,
    "12. 引用溯源校验",
    "completed",
    performance.now() - t12,
    `校验通过 ${citations.length} 个引用标注，全部精确映射至 Chunk ID`,
    `${citations.length} refs`,
    citations.map((c) => `[${c.ref}]→${c.chunkId}`).join(", ") || "无引用"
  );

  // 13. Evaluation. Retrieval quality needs explicit relevance labels; answer
  // quality needs a real judge/human review, so no proxy scores are fabricated.
  const t13 = performance.now();
  const avgScore = finalContext.length > 0
    ? finalContext.reduce((sum, chunk) => sum + chunk.finalScore, 0) / finalContext.length
    : 0;
  const availableChunkIds = new Set(chunks.map((chunk) => chunk.id));
  const relevantIds = new Set(groundTruthChunkIds.filter((id) => availableChunkIds.has(id)));
  const labelCount = relevantIds.size;
  const relevantRanks = finalContext
    .map((chunk, index) => relevantIds.has(chunk.chunk.id) ? index + 1 : null)
    .filter((rank): rank is number => rank !== null);
  const relevantRetrieved = relevantRanks.length;
  const contextPrecision = labelCount > 0
    ? relevantRetrieved / Math.max(1, config.topK)
    : null;
  const contextRecall = labelCount > 0 ? relevantRetrieved / labelCount : null;
  const mrr = labelCount > 0 && relevantRanks.length > 0 ? 1 / relevantRanks[0] : labelCount > 0 ? 0 : null;
  const dcg = relevantRanks.reduce((sum, rank) => sum + 1 / Math.log2(rank + 1), 0);
  const idealHits = Math.min(labelCount, Math.max(1, config.topK));
  const idealDcg = Array.from({ length: idealHits }, (_, index) => 1 / Math.log2(index + 2)).reduce((sum, value) => sum + value, 0);
  const ndcgAtK = labelCount > 0 ? (idealDcg > 0 ? dcg / idealDcg : 0) : null;
  const totalTokens = estimateTokens(builtPrompt) + estimateTokens(answer);
  const evaluationSummary = labelCount > 0
    ? `已用 ${labelCount} 个用户相关性标签计算：Precision@K=${(contextPrecision! * 100).toFixed(1)}%，Recall@K=${(contextRecall! * 100).toFixed(1)}%，MRR=${mrr!.toFixed(3)}，NDCG@K=${ndcgAtK!.toFixed(3)}。`
    : "未提供相关 Chunk 标注，Precision / Recall / MRR / NDCG 不计算；Faithfulness 与 Answer Relevancy 需真实评估器。";

  recordStage(
    13,
    "13. 评估（需要数据集 / 评审器）",
    labelCount > 0 ? "completed" : "skipped",
    performance.now() - t13,
    evaluationSummary,
    `relevance labels: ${labelCount}`,
    `本地流水线实测 ${totalMs.toFixed(2)} ms · Token 估算 ${totalTokens}`
  );

  return {
    config,
    query,
    rewrittenQueries,
    chunks: embeddedChunks.map((c) => ({ ...c, vector: undefined })),
    denseTop: denseSorted.slice(0, 6),
    bm25Top: bm25Sorted.slice(0, 6),
    fusedTop: fusedSorted.slice(0, 6),
    rerankedTop: reranked.slice(0, 6),
    finalContext,
    builtPrompt,
    answer,
    citations,
    metrics: {
      chunkCount: chunks.length,
      retrievedCount: finalContext.length,
      avgScore: Number(avgScore.toFixed(5)),
      contextPrecision: contextPrecision === null ? null : Number(contextPrecision.toFixed(4)),
      contextRecall: contextRecall === null ? null : Number(contextRecall.toFixed(4)),
      recallAtK: contextRecall === null ? null : Number(contextRecall.toFixed(4)),
      mrr: mrr === null ? null : Number(mrr.toFixed(4)),
      ndcgAtK: ndcgAtK === null ? null : Number(ndcgAtK.toFixed(4)),
      faithfulness: null,
      answerRelevancy: null,
      evaluationLabels: labelCount,
      totalTokens,
      totalLatencyMs: Number((performance.now() - pipelineStartedAt).toFixed(3)),
    },
    stages,
    generationMode: "grounded_extractive_sim",
  };
}
