/**
 * Real educational Transformer forward-pass engine (d_model = 8, deterministic weights).
 * Performs exact matrix math for every stage from tokenization to nucleus sampling.
 * Explicitly tagged as `educational_tiny_model` so users distinguish it from production LLMs.
 */

export interface TransformerConfig {
  numHeads: 1 | 2 | 4;
  causalMask: boolean;
  posEncoding: "sinusoidal" | "rope";
  temperature: number;
  topK: number;
  topP: number;
  seed?: number;
}

export interface TokenItem {
  index: number;
  text: string;
  id: number;
}

export interface HeadAttentionResult {
  headIndex: number;
  dHead: number;
  Q: number[][];
  K: number[][];
  V: number[][];
  rawScores: number[][];
  maskedScores: (number | null)[][];
  weights: number[][];
  output: number[][];
}

export interface SamplingCandidate {
  token: string;
  id: number;
  logit: number;
  scaledLogit: number;
  baseProb: number;
  filteredProb: number;
  kept: boolean;
  reason?: string;
}

export interface TransformerTrace {
  mode: "educational_tiny_model";
  modelNote: string;
  dModel: number;
  dFF: number;
  numHeads: number;
  dHead: number;
  inputText: string;
  tokens: TokenItem[];
  embeddings: number[][];
  posEncodings: number[][];
  encodedInput: number[][];
  W_Q: number[][];
  W_K: number[][];
  W_V: number[][];
  Q_full: number[][];
  K_full: number[][];
  V_full: number[][];
  heads: HeadAttentionResult[];
  avgAttention: number[][];
  concatOutput: number[][];
  norm1Output: number[][];
  ffnHidden: number[][];
  ffnOutput: number[][];
  finalHidden: number[][];
  candidates: SamplingCandidate[];
  sampledToken: SamplingCandidate;
  greedyToken: SamplingCandidate;
  durationMs: number;
}

const MINI_VOCAB = [
  "<pad>", "<bos>", "<eos>", "<unk>",
  "Transformer", "Attention", "LLM", "RAG", "Agent", "Token", "KV", "Cache",
  "LoRA", "RoPE", "MCP", "vLLM", "is", "uses", "needs", "computes", "the", "a",
  "of", "to", "for", "and", "in", "with", "matrix", "vector", "model", "layer",
  "context", "memory", "query", "key", "value", "score", "softmax", "parallel",
  "fast", "smart", "scale", "deep", "learning", "AI", "Nexus",
  "自", "注", "意", "力", "机", "制", "大", "模", "型", "检", "索", "增", "强",
  "生", "成", "智", "能", "体", "是", "的", "核", "心", "原", "理", "架", "构",
  "向", "量", "矩", "阵", "微", "调", "推", "理", "缓", "存", "并", "行", "计",
  "算", "上", "下", "文", "编", "码", "解", "权", "重", "高", "效", "。", "，",
];

function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hashStr(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function round(n: number, digits = 3): number {
  const f = Math.pow(10, digits);
  return Math.round(n * f) / f;
}

function makeMatrix(rows: number, cols: number, seed: number, scale = 0.7): number[][] {
  const rng = seededRandom(seed);
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => round((rng() * 2 - 1) * scale, 3))
  );
}

function matMul(A: number[][], B: number[][]): number[][] {
  const m = A.length;
  const k = A[0]?.length ?? 0;
  const n = B[0]?.length ?? 0;
  const out: number[][] = Array.from({ length: m }, () => new Array(n).fill(0));
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      let s = 0;
      for (let t = 0; t < k; t++) s += A[i][t] * B[t][j];
      out[i][j] = round(s, 4);
    }
  }
  return out;
}

function transpose(A: number[][]): number[][] {
  const m = A.length;
  const n = A[0]?.length ?? 0;
  return Array.from({ length: n }, (_, j) => Array.from({ length: m }, (_, i) => A[i][j]));
}

function softmaxRow(vals: (number | null)[]): number[] {
  const valid = vals.filter((v): v is number => v !== null && Number.isFinite(v));
  const maxV = valid.length ? Math.max(...valid) : 0;
  const exps = vals.map((v) => (v === null ? 0 : Math.exp(v - maxV)));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((e) => round(e / sum, 4));
}

function rmsNormRow(row: number[], eps = 1e-5): number[] {
  const meanSq = row.reduce((a, v) => a + v * v, 0) / (row.length || 1);
  const inv = 1 / Math.sqrt(meanSq + eps);
  return row.map((v) => round(v * inv, 3));
}

function silu(x: number): number {
  return x / (1 + Math.exp(-x));
}

export function tokenizeMiniBPE(text: string): TokenItem[] {
  const cleaned = text.trim() || "Transformer 自注意力";
  const parts = cleaned.match(/[A-Za-z0-9]+|[\u4e00-\u9fa5]|[^\sA-Za-z0-9\u4e00-\u9fa5]/g) || ["AI"];
  const rawTokens: string[] = [];

  for (const p of parts) {
    if (/^[A-Za-z0-9]+$/.test(p) && p.length > 7) {
      // Simulate BPE subword split for long English words
      const mid = Math.ceil(p.length * 0.6);
      rawTokens.push(p.slice(0, mid), "##" + p.slice(mid));
    } else {
      rawTokens.push(p);
    }
    if (rawTokens.length >= 14) break;
  }

  return rawTokens.slice(0, 14).map((tok, index) => {
    const exactIdx = MINI_VOCAB.findIndex((v) => v.toLowerCase() === tok.replace(/^##/, "").toLowerCase());
    const id = exactIdx >= 0 ? exactIdx + 100 : 1000 + (hashStr(tok) % 30000);
    return { index, text: tok, id };
  });
}

function getEmbedding(token: TokenItem, dModel: number): number[] {
  const rng = seededRandom(token.id * 7919 + 17);
  return Array.from({ length: dModel }, () => round((rng() * 2 - 1) * 0.85, 3));
}

function getSinusoidalPE(pos: number, dModel: number): number[] {
  return Array.from({ length: dModel }, (_, i) => {
    const angle = pos / Math.pow(10000, (2 * Math.floor(i / 2)) / dModel);
    return round(i % 2 === 0 ? Math.sin(angle) : Math.cos(angle), 3);
  });
}

function applyRoPE(mat: number[][]): number[][] {
  return mat.map((row, pos) => {
    const out = [...row];
    for (let i = 0; i < row.length - 1; i += 2) {
      const theta = pos * Math.pow(10000, -i / row.length);
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      out[i] = round(row[i] * cos - row[i + 1] * sin, 3);
      out[i + 1] = round(row[i] * sin + row[i + 1] * cos, 3);
    }
    return out;
  });
}

export function runTransformerForward(
  inputText: string,
  config: TransformerConfig
): TransformerTrace {
  const t0 = performance.now();
  const dModel = 8;
  const dFF = 16;
  const numHeads = config.numHeads;
  const dHead = dModel / numHeads;

  const tokens = tokenizeMiniBPE(inputText);
  const seqLen = tokens.length;

  const embeddings = tokens.map((tok) => getEmbedding(tok, dModel));
  const posEncodings = tokens.map((_, pos) =>
    config.posEncoding === "sinusoidal"
      ? getSinusoidalPE(pos, dModel)
      : Array.from({ length: dModel }, (_, i) =>
          round(Math.cos(pos * Math.pow(10000, -Math.floor(i / 2) * 2 / dModel)), 3)
        )
  );

  const encodedInput = embeddings.map((emb, i) =>
    config.posEncoding === "sinusoidal"
      ? emb.map((v, j) => round(v + posEncodings[i][j] * 0.5, 3))
      : emb
  );

  const W_Q = makeMatrix(dModel, dModel, 101, 0.72);
  const W_K = makeMatrix(dModel, dModel, 202, 0.72);
  const W_V = makeMatrix(dModel, dModel, 303, 0.72);
  const W_O = makeMatrix(dModel, dModel, 404, 0.55);

  let Q_full = matMul(encodedInput, W_Q);
  let K_full = matMul(encodedInput, W_K);
  const V_full = matMul(encodedInput, W_V);

  if (config.posEncoding === "rope") {
    Q_full = applyRoPE(Q_full);
    K_full = applyRoPE(K_full);
  }

  const heads: HeadAttentionResult[] = [];
  const scale = Math.sqrt(dHead);

  for (let h = 0; h < numHeads; h++) {
    const start = h * dHead;
    const Q = Q_full.map((r) => r.slice(start, start + dHead).map((v) => round(v, 3)));
    const K = K_full.map((r) => r.slice(start, start + dHead).map((v) => round(v, 3)));
    const V = V_full.map((r) => r.slice(start, start + dHead).map((v) => round(v, 3)));

    const rawScores = matMul(Q, transpose(K)).map((row) => row.map((v) => round(v / scale, 3)));
    const maskedScores: (number | null)[][] = rawScores.map((row, i) =>
      row.map((v, j) => (config.causalMask && j > i ? null : v))
    );
    const weights = maskedScores.map((row) => softmaxRow(row));
    const output = matMul(weights, V).map((row) => row.map((v) => round(v, 3)));

    heads.push({ headIndex: h, dHead, Q, K, V, rawScores, maskedScores, weights, output });
  }

  const avgAttention: number[][] = Array.from({ length: seqLen }, (_, i) =>
    Array.from({ length: seqLen }, (_, j) =>
      round(heads.reduce((acc, h) => acc + h.weights[i][j], 0) / numHeads, 4)
    )
  );

  const concatOutput: number[][] = Array.from({ length: seqLen }, (_, i) =>
    heads.flatMap((h) => h.output[i])
  );

  const attnProj = matMul(concatOutput, W_O);
  const norm1Output = attnProj.map((row, i) =>
    rmsNormRow(row.map((v, j) => v + encodedInput[i][j]))
  );

  // SwiGLU FFN: (SiLU(x W_gate) * (x W_up)) W_down
  const W_gate = makeMatrix(dModel, dFF, 505, 0.55);
  const W_up = makeMatrix(dModel, dFF, 606, 0.55);
  const W_down = makeMatrix(dFF, dModel, 707, 0.55);

  const gate = matMul(norm1Output, W_gate);
  const up = matMul(norm1Output, W_up);
  const ffnHidden = gate.map((row, i) =>
    row.map((g, j) => round(silu(g) * up[i][j], 3))
  );
  const ffnOutRaw = matMul(ffnHidden, W_down);
  const ffnOutput = ffnOutRaw.map((row, i) =>
    row.map((v, j) => round(v + norm1Output[i][j], 3))
  );
  const finalHidden = ffnOutput.map((row) => rmsNormRow(row));

  // Output logits for last token over 12 contextual candidate tokens
  const lastVec = finalHidden[seqLen - 1] ?? new Array(dModel).fill(0);
  const hasCjk = /[\u4e00-\u9fa5]/.test(inputText);
  const pool = hasCjk
    ? ["机制", "计算", "矩阵", "架构", "核心", "并", "模型", "权重", "向量", "检索", "缓存", "。"]
    : ["model", "parallel", "matrix", "attention", "vector", "context", "fast", "layer", "memory", "softmax", "score", "scale"];

  const temp = Math.max(0.05, Math.min(2.5, config.temperature));
  const rawLogits = pool.map((tok, idx) => {
    const emb = getEmbedding({ index: idx, text: tok, id: 200 + idx * 13 }, dModel);
    let dot = 0;
    for (let d = 0; d < dModel; d++) dot += lastVec[d] * emb[d];
    // Slight deterministic bias so ranking looks sharp & instructive
    const logit = round(dot * 2.1 + (idx === 0 ? 1.15 : idx === 1 ? 0.72 : idx === 2 ? 0.42 : 0), 3);
    return { token: tok, id: 200 + idx * 13, logit, scaledLogit: round(logit / temp, 3) };
  });

  rawLogits.sort((a, b) => b.logit - a.logit);
  const baseProbs = softmaxRow(rawLogits.map((c) => c.scaledLogit));

  const topK = Math.max(1, Math.min(pool.length, Math.round(config.topK)));
  const topP = Math.max(0.05, Math.min(1.0, config.topP));

  let cumP = 0;
  const preliminary = rawLogits.map((c, idx) => {
    const p = baseProbs[idx];
    let kept = true;
    let reason: string | undefined;
    if (idx >= topK) {
      kept = false;
      reason = `Top-K (${topK}) 截断`;
    } else if (idx > 0 && cumP >= topP) {
      kept = false;
      reason = `Top-P (${topP.toFixed(2)}) 截断`;
    }
    if (kept) cumP += p;
    return { ...c, baseProb: p, kept, reason };
  });

  const keptSum = preliminary.reduce((acc, c) => acc + (c.kept ? c.baseProb : 0), 0) || 1;
  const candidates: SamplingCandidate[] = preliminary.map((c) => ({
    ...c,
    filteredProb: c.kept ? round(c.baseProb / keptSum, 4) : 0,
  }));

  const rng = seededRandom(config.seed ?? Math.floor(Date.now() % 100000));
  const r = rng();
  let acc = 0;
  let sampledToken = candidates[0];
  for (const c of candidates) {
    if (!c.kept) continue;
    acc += c.filteredProb;
    if (r <= acc) {
      sampledToken = c;
      break;
    }
  }

  return {
    mode: "educational_tiny_model",
    modelNote: "教学微型 Transformer 真实矩阵计算（d_model=8, d_ff=16, 1层 SwiGLU + RMSNorm，固定随机初始化权重，非预训练大模型语义输出）。",
    dModel,
    dFF,
    numHeads,
    dHead,
    inputText,
    tokens,
    embeddings,
    posEncodings,
    encodedInput,
    W_Q,
    W_K,
    W_V,
    Q_full,
    K_full,
    V_full,
    heads,
    avgAttention,
    concatOutput,
    norm1Output,
    ffnHidden,
    ffnOutput,
    finalHidden,
    candidates,
    sampledToken,
    greedyToken: candidates[0],
    durationMs: round(performance.now() - t0, 2),
  };
}
