/**
 * Small, deterministic educational Transformer. Every matrix and probability
 * shown by the lab is computed locally from the provided input and weights.
 * It is deliberately NOT a pretrained language model or production tokenizer.
 */

export type Matrix = number[][];
export type TokenizerKind = "mini-bpe" | "character";
export type ActivationKind = "silu" | "relu" | "gelu";
export type SamplingStrategy = "sample" | "greedy";

export interface TransformerWeights {
  W_Q: Matrix;
  W_K: Matrix;
  W_V: Matrix;
  W_O: Matrix;
  W_gate: Matrix;
  W_up: Matrix;
  W_down: Matrix;
}

export interface TransformerConfig {
  numHeads: 1 | 2 | 4;
  causalMask: boolean;
  posEncoding: "sinusoidal" | "rope";
  temperature: number;
  topK: number;
  topP: number;
  seed?: number;
  tokenizer?: TokenizerKind;
  activation?: ActivationKind;
  samplingStrategy?: SamplingStrategy;
  weights?: TransformerWeights;
  block?: {
    attention: boolean;
    residual: boolean;
    layerNorm: boolean;
    ffn: boolean;
  };
}

export interface TokenItem {
  index: number;
  text: string;
  id: number;
}

export interface TokenizationResult {
  tokens: TokenItem[];
  tokenizer: TokenizerKind;
  totalTokens: number;
  truncated: boolean;
  maxTokens: number;
  note: string;
}

export interface HeadAttentionResult {
  headIndex: number;
  dHead: number;
  Q: Matrix;
  K: Matrix;
  V: Matrix;
  /** Unscaled QK^T scores. */
  dotScores: Matrix;
  /** QK^T / sqrt(dHead). */
  scaledScores: Matrix;
  /** Scaled scores with future positions hidden as null. */
  maskedScores: (number | null)[][];
  weights: Matrix;
  output: Matrix;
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
  tokenization: TokenizationResult;
  tokens: TokenItem[];
  embeddings: Matrix;
  posEncodings: Matrix;
  encodedInput: Matrix;
  W_Q: Matrix;
  W_K: Matrix;
  W_V: Matrix;
  W_O: Matrix;
  W_gate: Matrix;
  W_up: Matrix;
  W_down: Matrix;
  Q_full: Matrix;
  K_full: Matrix;
  V_full: Matrix;
  heads: HeadAttentionResult[];
  avgAttention: Matrix;
  concatOutput: Matrix;
  attentionOutput: Matrix;
  residual1: Matrix;
  norm1Output: Matrix;
  ffnHidden: Matrix;
  ffnOutput: Matrix;
  finalHidden: Matrix;
  candidates: SamplingCandidate[];
  sampledToken: SamplingCandidate;
  greedyToken: SamplingCandidate;
  block: Required<NonNullable<TransformerConfig["block"]>>;
  activation: ActivationKind;
  durationMs: number;
}

const D_MODEL = 8;
const D_FF = 16;
const MAX_SEQUENCE_LENGTH = 64;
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
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function hashString(value: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function round(value: number, digits = 4): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function makeMatrix(rows: number, columns: number, seed: number, scale = 0.7): Matrix {
  const random = seededRandom(seed);
  return Array.from({ length: rows }, () =>
    Array.from({ length: columns }, () => round((random() * 2 - 1) * scale, 3))
  );
}

/** Deterministic weights allow a reset to reproduce the exact same trace. */
export function createInitialTransformerWeights(): TransformerWeights {
  return {
    W_Q: makeMatrix(D_MODEL, D_MODEL, 101, 0.72),
    W_K: makeMatrix(D_MODEL, D_MODEL, 202, 0.72),
    W_V: makeMatrix(D_MODEL, D_MODEL, 303, 0.72),
    W_O: makeMatrix(D_MODEL, D_MODEL, 404, 0.55),
    W_gate: makeMatrix(D_MODEL, D_FF, 505, 0.55),
    W_up: makeMatrix(D_MODEL, D_FF, 606, 0.55),
    W_down: makeMatrix(D_FF, D_MODEL, 707, 0.55),
  };
}

export function multiplyMatrices(left: Matrix, right: Matrix): Matrix {
  const rows = left.length;
  const inner = left[0]?.length ?? 0;
  const columns = right[0]?.length ?? 0;
  if (inner !== (right.length ?? 0)) {
    throw new Error(`矩阵维度不匹配：(${rows}, ${inner}) × (${right.length}, ${columns})`);
  }
  if (left.some((row) => row.length !== inner) || right.some((row) => row.length !== columns)) {
    throw new Error("矩阵必须为规则的二维数组");
  }
  const output = Array.from({ length: rows }, () => new Array<number>(columns).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < columns; j++) {
      let sum = 0;
      for (let k = 0; k < inner; k++) sum += left[i][k] * right[k][j];
      output[i][j] = round(sum, 4);
    }
  }
  return output;
}

function transpose(matrix: Matrix): Matrix {
  const columns = matrix[0]?.length ?? 0;
  return Array.from({ length: columns }, (_, j) => matrix.map((row) => row[j]));
}

function addMatrices(left: Matrix, right: Matrix): Matrix {
  if (left.length !== right.length || left.some((row, i) => row.length !== right[i]?.length)) {
    throw new Error("Residual 相加的矩阵维度不一致");
  }
  return left.map((row, i) => row.map((value, j) => round(value + right[i][j], 4)));
}

function zerosLike(matrix: Matrix): Matrix {
  return matrix.map((row) => row.map(() => 0));
}

function normalizeWeights(input?: TransformerWeights): TransformerWeights {
  const fallback = createInitialTransformerWeights();
  if (!input) return fallback;
  const expected: Record<keyof TransformerWeights, [number, number]> = {
    W_Q: [D_MODEL, D_MODEL],
    W_K: [D_MODEL, D_MODEL],
    W_V: [D_MODEL, D_MODEL],
    W_O: [D_MODEL, D_MODEL],
    W_gate: [D_MODEL, D_FF],
    W_up: [D_MODEL, D_FF],
    W_down: [D_FF, D_MODEL],
  };
  const result = { ...fallback };
  for (const key of Object.keys(expected) as (keyof TransformerWeights)[]) {
    const [rows, columns] = expected[key];
    const candidate = input[key];
    if (
      Array.isArray(candidate) && candidate.length === rows &&
      candidate.every((row) => Array.isArray(row) && row.length === columns && row.every(Number.isFinite))
    ) {
      result[key] = candidate.map((row) => row.map((value) => round(value, 4)));
    }
  }
  return result;
}

function softmaxRow(values: (number | null)[]): number[] {
  const validValues = values.filter((value): value is number => value !== null && Number.isFinite(value));
  if (validValues.length === 0) return values.map(() => 0);
  const maxValue = Math.max(...validValues);
  const exponentials = values.map((value) => value === null ? 0 : Math.exp(value - maxValue));
  const sum = exponentials.reduce((total, value) => total + value, 0) || 1;
  return exponentials.map((value) => round(value / sum, 4));
}

function rmsNormRow(row: number[], epsilon = 1e-5): number[] {
  if (row.length === 0) return [];
  const meanSquare = row.reduce((total, value) => total + value * value, 0) / row.length;
  const scale = 1 / Math.sqrt(meanSquare + epsilon);
  return row.map((value) => round(value * scale, 4));
}

function activate(value: number, kind: ActivationKind): number {
  if (kind === "relu") return Math.max(0, value);
  if (kind === "gelu") {
    const c = Math.sqrt(2 / Math.PI);
    return 0.5 * value * (1 + Math.tanh(c * (value + 0.044715 * value ** 3)));
  }
  return value / (1 + Math.exp(-Math.max(-40, Math.min(40, value))));
}

function embeddingFor(token: TokenItem, dimension: number): number[] {
  const random = seededRandom(token.id * 7919 + 17);
  return Array.from({ length: dimension }, () => round((random() * 2 - 1) * 0.85, 3));
}

function positionalSinusoid(position: number, dimension: number): number[] {
  return Array.from({ length: dimension }, (_, index) => {
    const angle = position / 10000 ** ((2 * Math.floor(index / 2)) / dimension);
    return round(index % 2 === 0 ? Math.sin(angle) : Math.cos(angle), 4);
  });
}

function ropePosition(position: number, dimension: number): number[] {
  const result = new Array<number>(dimension).fill(0);
  for (let index = 0; index < dimension; index += 2) {
    const frequency = 10000 ** (-index / dimension);
    const angle = position * frequency;
    result[index] = round(Math.cos(angle), 4);
    if (index + 1 < dimension) result[index + 1] = round(Math.sin(angle), 4);
  }
  return result;
}

function applyRoPE(matrix: Matrix): Matrix {
  return matrix.map((row, position) => {
    const output = [...row];
    for (let index = 0; index + 1 < row.length; index += 2) {
      const angle = position * 10000 ** (-index / row.length);
      const cosine = Math.cos(angle);
      const sine = Math.sin(angle);
      output[index] = round(row[index] * cosine - row[index + 1] * sine, 4);
      output[index + 1] = round(row[index] * sine + row[index + 1] * cosine, 4);
    }
    return output;
  });
}

function tokenId(token: string): number {
  const exactIndex = MINI_VOCAB.findIndex((vocabToken) => vocabToken.toLowerCase() === token.replace(/^##/, "").toLowerCase());
  return exactIndex >= 0 ? exactIndex + 100 : 1000 + hashString(token) % 30000;
}

export function tokenizeTeachingText(text: string, tokenizer: TokenizerKind = "mini-bpe"): TokenizationResult {
  const cleaned = text.trim();
  let pieces: string[] = [];
  if (cleaned) {
    const segments = cleaned.match(/[A-Za-z0-9]+|[\u4e00-\u9fff]|[^\sA-Za-z0-9\u4e00-\u9fff]/gu) || [];
    for (const segment of segments) {
      if (tokenizer === "character" && /^[\u4e00-\u9fff]$/u.test(segment)) {
        pieces.push(segment);
      } else if (/^[A-Za-z0-9]+$/.test(segment) && segment.length > 7) {
        // A visible teaching approximation of a subword split, not a production BPE vocabulary.
        const splitAt = Math.ceil(segment.length * 0.6);
        pieces.push(segment.slice(0, splitAt), `##${segment.slice(splitAt)}`);
      } else {
        pieces.push(segment);
      }
    }
  }
  const totalTokens = pieces.length;
  const tokens = pieces.slice(0, MAX_SEQUENCE_LENGTH).map((piece, index) => ({
    index,
    text: piece,
    id: tokenId(piece),
  }));
  return {
    tokens,
    tokenizer,
    totalTokens,
    truncated: totalTokens > MAX_SEQUENCE_LENGTH,
    maxTokens: MAX_SEQUENCE_LENGTH,
    note: tokenizer === "mini-bpe"
      ? "Mini-BPE 教学分词器：使用简化规则与哈希 OOV ID，不等同于任何厂商模型 Tokenizer。"
      : "字符级教学分词器：中文按单字拆分、英文保留词段；仅用于对比分词粒度。",
  };
}

/** Kept as a small convenience for existing callers. */
export function tokenizeMiniBPE(text: string): TokenItem[] {
  return tokenizeTeachingText(text, "mini-bpe").tokens;
}

function buildLogits(hidden: number[], inputText: string, temperature: number, topK: number, topP: number, seed: number, strategy: SamplingStrategy) {
  const hasCjk = /[\u4e00-\u9fff]/u.test(inputText);
  const vocabulary = hasCjk
    ? ["机制", "计算", "矩阵", "架构", "核心", "并", "模型", "权重", "向量", "检索", "缓存", "。"]
    : ["model", "parallel", "matrix", "attention", "vector", "context", "fast", "layer", "memory", "softmax", "score", "scale"];
  const logits = vocabulary.map((token, index) => {
    const id = 200 + index * 13;
    const vector = embeddingFor({ index, text: token, id }, D_MODEL);
    const dot = hidden.reduce((sum, value, dimension) => sum + value * vector[dimension], 0);
    const logit = round(dot * 2.1 + (index === 0 ? 1.15 : index === 1 ? 0.72 : index === 2 ? 0.42 : 0), 4);
    return { token, id, logit, scaledLogit: round(logit / Math.max(0.05, Math.min(2.5, temperature)), 4) };
  }).sort((a, b) => b.logit - a.logit);

  const baseProbabilities = softmaxRow(logits.map((candidate) => candidate.scaledLogit));
  const keepTopK = Math.max(1, Math.min(vocabulary.length, Math.round(topK)));
  const keepTopP = Math.max(0.05, Math.min(1, topP));
  let cumulativeProbability = 0;
  const filtered = logits.map((candidate, index) => {
    const probability = baseProbabilities[index];
    let kept = true;
    let reason: string | undefined;
    if (index >= keepTopK) {
      kept = false;
      reason = `Top-K (${keepTopK}) 截断`;
    } else if (index > 0 && cumulativeProbability >= keepTopP) {
      kept = false;
      reason = `Top-P (${keepTopP.toFixed(2)}) 截断`;
    }
    if (kept) cumulativeProbability += probability;
    return { ...candidate, baseProb: probability, kept, reason };
  });
  const keptSum = filtered.reduce((sum, candidate) => sum + (candidate.kept ? candidate.baseProb : 0), 0) || 1;
  const candidates: SamplingCandidate[] = filtered.map((candidate) => ({
    ...candidate,
    filteredProb: candidate.kept ? round(candidate.baseProb / keptSum, 4) : 0,
  }));
  const greedyToken = candidates[0];
  let sampledToken = greedyToken;
  if (strategy === "sample") {
    const random = seededRandom(seed >>> 0)();
    let cumulative = 0;
    for (const candidate of candidates) {
      if (!candidate.kept) continue;
      cumulative += candidate.filteredProb;
      if (random <= cumulative) {
        sampledToken = candidate;
        break;
      }
    }
  }
  return { candidates, sampledToken, greedyToken };
}

export function runTransformerForward(inputText: string, config: TransformerConfig): TransformerTrace {
  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  const numHeads = config.numHeads;
  if (![1, 2, 4].includes(numHeads)) throw new Error("d_model=8 时 Head 数仅支持 1、2 或 4，以确保每个 Head 至少包含两个 RoPE 通道。");
  const dHead = D_MODEL / numHeads;
  const tokenizer = config.tokenizer ?? "mini-bpe";
  const tokenization = tokenizeTeachingText(inputText, tokenizer);
  // Keep matrix shapes defined for an empty prompt while leaving the tokenizer's
  // actual token count at zero; the UI labels this as an explicit empty-input sentinel.
  const tokens = tokenization.tokens.length > 0
    ? tokenization.tokens
    : [{ index: 0, text: "<empty>", id: 3 }];
  const weights = normalizeWeights(config.weights);
  const block = {
    attention: config.block?.attention ?? true,
    residual: config.block?.residual ?? true,
    layerNorm: config.block?.layerNorm ?? true,
    ffn: config.block?.ffn ?? true,
  };
  const activation = config.activation ?? "silu";

  const embeddings = tokens.map((token) => embeddingFor(token, D_MODEL));
  const posEncodings = tokens.map((_, position) =>
    config.posEncoding === "sinusoidal"
      ? positionalSinusoid(position, D_MODEL)
      : ropePosition(position, D_MODEL)
  );
  const encodedInput = embeddings.map((embedding, position) =>
    config.posEncoding === "sinusoidal"
      ? embedding.map((value, dimension) => round(value + posEncodings[position][dimension] * 0.5, 4))
      : [...embedding]
  );

  let Q_full = multiplyMatrices(encodedInput, weights.W_Q);
  let K_full = multiplyMatrices(encodedInput, weights.W_K);
  const V_full = multiplyMatrices(encodedInput, weights.W_V);
  if (config.posEncoding === "rope") {
    Q_full = applyRoPE(Q_full);
    K_full = applyRoPE(K_full);
  }

  const heads: HeadAttentionResult[] = [];
  for (let headIndex = 0; headIndex < numHeads; headIndex++) {
    const start = headIndex * dHead;
    const Q = Q_full.map((row) => row.slice(start, start + dHead));
    const K = K_full.map((row) => row.slice(start, start + dHead));
    const V = V_full.map((row) => row.slice(start, start + dHead));
    const dotScores = multiplyMatrices(Q, transpose(K));
    const scaledScores = dotScores.map((row) => row.map((value) => round(value / Math.sqrt(dHead), 4)));
    const maskedScores = scaledScores.map((row, queryIndex) =>
      row.map((value, keyIndex) => config.causalMask && keyIndex > queryIndex ? null : value)
    );
    const weightsForHead = maskedScores.map(softmaxRow);
    const output = multiplyMatrices(weightsForHead, V);
    heads.push({ headIndex, dHead, Q, K, V, dotScores, scaledScores, maskedScores, weights: weightsForHead, output });
  }

  const avgAttention: Matrix = tokens.map((_, queryIndex) =>
    tokens.map((_, keyIndex) => round(
      heads.length ? heads.reduce((sum, head) => sum + head.weights[queryIndex][keyIndex], 0) / heads.length : 0,
      4
    ))
  );
  const concatOutput: Matrix = tokens.map((_, position) => heads.flatMap((head) => head.output[position] ?? []));
  const attentionOutput = multiplyMatrices(concatOutput, weights.W_O);
  const usedAttentionOutput = block.attention ? attentionOutput : zerosLike(encodedInput);
  const residual1 = block.residual ? addMatrices(usedAttentionOutput, encodedInput) : usedAttentionOutput;
  const norm1Output = block.layerNorm ? residual1.map((row) => rmsNormRow(row)) : residual1;

  const gate = multiplyMatrices(norm1Output, weights.W_gate);
  const up = multiplyMatrices(norm1Output, weights.W_up);
  const ffnHidden = gate.map((row, i) => row.map((value, j) => round(activate(value, activation) * (up[i]?.[j] ?? 0), 4)));
  const ffnLinear = multiplyMatrices(ffnHidden, weights.W_down);
  const ffnWithResidual = block.residual ? addMatrices(ffnLinear, norm1Output) : ffnLinear;
  const ffnOutput = block.layerNorm ? ffnWithResidual.map((row) => rmsNormRow(row)) : ffnWithResidual;
  const finalHidden = block.ffn ? ffnOutput : norm1Output;

  const lastHidden = finalHidden[finalHidden.length - 1] ?? new Array<number>(D_MODEL).fill(0);
  const seed = (config.seed ?? 2025) + hashString(inputText);
  const { candidates, sampledToken, greedyToken } = buildLogits(
    lastHidden,
    inputText,
    config.temperature,
    config.topK,
    config.topP,
    seed,
    config.samplingStrategy ?? "sample"
  );

  const finishedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    mode: "educational_tiny_model",
    modelNote: "本地教学微型 Transformer：d_model=8、d_ff=16、固定词表和可编辑教学权重。矩阵 / Attention / 采样为真实浏览器端计算；生成文本不来自预训练大模型。",
    dModel: D_MODEL,
    dFF: D_FF,
    numHeads,
    dHead,
    inputText,
    tokenization,
    tokens,
    embeddings,
    posEncodings,
    encodedInput,
    W_Q: weights.W_Q,
    W_K: weights.W_K,
    W_V: weights.W_V,
    W_O: weights.W_O,
    W_gate: weights.W_gate,
    W_up: weights.W_up,
    W_down: weights.W_down,
    Q_full,
    K_full,
    V_full,
    heads,
    avgAttention,
    concatOutput,
    attentionOutput,
    residual1,
    norm1Output,
    ffnHidden,
    ffnOutput,
    finalHidden,
    candidates,
    sampledToken,
    greedyToken,
    block,
    activation,
    durationMs: round(finishedAt - startedAt, 3),
  };
}
