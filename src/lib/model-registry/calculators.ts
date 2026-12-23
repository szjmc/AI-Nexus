/** Explicit structural calculators. These are not deployment compatibility checks. */
export type CacheLayer =
  | { kind: "full"; kvHeads: number; headDim: number }
  | { kind: "sliding"; kvHeads: number; headDim: number; window: number }
  | { kind: "mla-compressed"; kvLoraRank: number; ropeHeadDim: number }
  | { kind: "unsupported"; architecture: string };
export type Estimate = { ok: true; bytes: number; assumptions: string[] } | { ok: false; reason: string };
function positiveInt(value: number): boolean { return Number.isSafeInteger(value) && value > 0; }
/** Per-layer, per-request accounting. MLA assumes one latent and one shared RoPE vector per token. */
export function estimateCache(layers: CacheLayer[], tokenLengths: number[], bytesPerElement: number): Estimate {
  if (!layers.length || !tokenLengths.length || !tokenLengths.every(positiveInt) || !positiveInt(bytesPerElement)) return { ok: false, reason: "缺少有效的层、请求长度或缓存精度" };
  let elements = 0;
  const assumptions = new Set<string>();
  for (const layer of layers) {
    if (layer.kind === "unsupported") return { ok: false, reason: `尚不支持 ${layer.architecture} 状态计算` };
    if (layer.kind === "mla-compressed") {
      if (!positiveInt(layer.kvLoraRank) || !positiveInt(layer.ropeHeadDim)) return { ok: false, reason: "MLA 缓存维度缺失" };
      assumptions.add("MLA 每 token 缓存一个 KV 潜向量及一个共享 RoPE 向量，不含运行时开销");
      elements += tokenLengths.reduce((sum, tokens) => sum + tokens * (layer.kvLoraRank + layer.ropeHeadDim), 0);
    } else {
      if (!positiveInt(layer.kvHeads) || !positiveInt(layer.headDim) || (layer.kind === "sliding" && !positiveInt(layer.window))) return { ok: false, reason: "注意力缓存维度缺失" };
      elements += tokenLengths.reduce((sum, tokens) => sum + 2 * layer.kvHeads * layer.headDim * (layer.kind === "sliding" ? Math.min(tokens, layer.window) : tokens), 0);
    }
  }
  const bytes = elements * bytesPerElement;
  if (!Number.isSafeInteger(bytes)) return { ok: false, reason: "缓存估算超出安全整数范围" };
  return { ok: true, bytes, assumptions: [...assumptions] };
}
export type LinearModule = { input: number; output: number; count: number };
export function loraParameters(modules: LinearModule[], rank: number): number | null {
  if (!positiveInt(rank) || !modules.length || modules.some(m => !positiveInt(m.input) || !positiveInt(m.output) || !positiveInt(m.count))) return null;
  const total = modules.reduce((sum, m) => sum + rank * (m.input + m.output) * m.count, 0);
  return Number.isSafeInteger(total) ? total : null;
}
/** Total stored parameters must be supplied; activated MoE parameters are not a storage substitute. */
export function weightBytes(totalParameters: number | null, bytesPerParameter: number, metadataBytes: number): number | null {
  if (totalParameters === null || !positiveInt(totalParameters) || !Number.isFinite(bytesPerParameter) || bytesPerParameter <= 0 || !Number.isSafeInteger(metadataBytes) || metadataBytes < 0) return null;
  const bytes = Math.ceil(totalParameters * bytesPerParameter) + metadataBytes;
  return Number.isSafeInteger(bytes) ? bytes : null;
}
