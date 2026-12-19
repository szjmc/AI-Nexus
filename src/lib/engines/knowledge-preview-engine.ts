export type KnowledgeQuickLabKind = "cosine" | "gradient" | "attention" | "rrf" | "lora" | "kv-cache" | "chunking";

export function cosineFromAngle(degrees: number) {
  const angleDegrees = Math.max(0, Math.min(180, degrees));
  const radians = (angleDegrees * Math.PI) / 180;
  const vector = [Math.cos(radians), Math.sin(radians)] as const;
  return { angleDegrees, vector, cosine: Number(vector[0].toFixed(4)) };
}

export interface GradientPoint {
  step: number;
  x: number;
  loss: number;
  gradient: number;
}

/** Gradient descent on f(x) = x² / 2, so df/dx = x. */
export function runGradientDescent(startX: number, learningRate: number, steps = 8): GradientPoint[] {
  const lr = Math.max(0.001, Math.min(1, learningRate));
  const totalSteps = Math.max(0, Math.min(100, Math.floor(steps)));
  const points: GradientPoint[] = [];
  let x = Math.max(-10, Math.min(10, startX));
  points.push({ step: 0, x, loss: Number((0.5 * x * x).toFixed(5)), gradient: Number(x.toFixed(5)) });
  for (let step = 1; step <= totalSteps; step++) {
    const gradient = x;
    x -= lr * gradient;
    points.push({ step, x, loss: Number((0.5 * x * x).toFixed(5)), gradient: Number(gradient.toFixed(5)) });
  }
  return points;
}

export interface AttentionResult {
  logits: number[];
  weights: number[];
}

export function calculateAttentionRow(
  queries: number[][],
  keys: number[][],
  queryIndex: number,
  temperature = 1
): AttentionResult {
  if (queries.length === 0 || keys.length === 0) return { logits: [], weights: [] };
  const q = queries[Math.max(0, Math.min(queries.length - 1, Math.floor(queryIndex)))];
  const dimension = Math.max(1, q.length);
  const scale = Math.sqrt(dimension) * Math.max(0.1, temperature);
  const logits = keys.map((key) => {
    const length = Math.min(q.length, key.length);
    let dot = 0;
    for (let i = 0; i < length; i++) dot += q[i] * key[i];
    return dot / scale;
  });
  const maxLogit = Math.max(...logits);
  const exponentials = logits.map((value) => Math.exp(value - maxLogit));
  const sum = exponentials.reduce((total, value) => total + value, 0) || 1;
  return { logits, weights: exponentials.map((value) => value / sum) };
}

export interface RrfScore {
  id: string;
  denseRank: number | null;
  lexicalRank: number | null;
  score: number;
}

export function calculateRrfRanking(denseOrder: string[], lexicalOrder: string[], k = 60): RrfScore[] {
  const safeK = Math.max(0, k);
  const ids = Array.from(new Set([...denseOrder, ...lexicalOrder]));
  const denseRanks = new Map(denseOrder.map((id, index) => [id, index + 1]));
  const lexicalRanks = new Map(lexicalOrder.map((id, index) => [id, index + 1]));
  return ids
    .map((id) => {
      const denseRank = denseRanks.get(id) ?? null;
      const lexicalRank = lexicalRanks.get(id) ?? null;
      const score = (denseRank ? 1 / (safeK + denseRank) : 0) + (lexicalRank ? 1 / (safeK + lexicalRank) : 0);
      return { id, denseRank, lexicalRank, score };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export interface LoraParameterStats {
  inputDim: number;
  outputDim: number;
  rank: number;
  baseParams: number;
  adapterParams: number;
  trainablePct: number;
  compressionRatio: number;
}

export function calculateLoraParameterStats(rank: number, inputDim = 4096, outputDim = 4096): LoraParameterStats {
  const safeRank = Math.max(1, Math.min(Math.min(inputDim, outputDim), Math.floor(rank)));
  const baseParams = inputDim * outputDim;
  const adapterParams = safeRank * (inputDim + outputDim);
  return {
    inputDim,
    outputDim,
    rank: safeRank,
    baseParams,
    adapterParams,
    trainablePct: Number(((adapterParams / baseParams) * 100).toFixed(4)),
    compressionRatio: Number((baseParams / adapterParams).toFixed(2)),
  };
}

export function calculateKvCacheGiB(
  tokens: number,
  layers: number,
  kvHeads: number,
  headDim = 128,
  bytesPerElement = 2
): number {
  const totalBytes =
    2 * Math.max(1, tokens) * Math.max(1, layers) * Math.max(1, kvHeads) * Math.max(1, headDim) * Math.max(1, bytesPerElement);
  return Number((totalBytes / 1024 ** 3).toFixed(4));
}

export interface TextChunkPreview {
  index: number;
  start: number;
  end: number;
  text: string;
}

/** Unicode code-point window chunking for a transparent preview (not a model tokenizer). */
export function splitTextByCharacterWindow(text: string, chunkSize: number, overlap: number): TextChunkPreview[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [];
  const size = Math.max(1, Math.floor(chunkSize));
  const safeOverlap = Math.max(0, Math.min(size - 1, Math.floor(overlap)));
  const step = size - safeOverlap;
  const chunks: TextChunkPreview[] = [];
  for (let start = 0; start < chars.length; start += step) {
    const end = Math.min(chars.length, start + size);
    chunks.push({ index: chunks.length + 1, start, end, text: chars.slice(start, end).join("") });
    if (end === chars.length) break;
  }
  return chunks;
}
