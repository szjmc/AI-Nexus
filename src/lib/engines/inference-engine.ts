/**
 * LLM Inference & Deployment Lab Engine:
 * - Exact KV Cache VRAM calculation (MHA / GQA / MQA / MLA comparison)
 * - Quantization VRAM comparison (FP16 / FP8 / INT8 / INT4)
 * - Continuous Batching vs Static Batching simulation
 * - PagedAttention block allocation visualization
 * - TTFT / TPOT / TPS / QPS roofline estimates
 * - Deployment config generator (vLLM, SGLang, Ollama, Docker Compose)
 */

import { FINETUNE_MODELS, type ModelSpec } from "./finetune-engine";

export interface GpuSpec {
  id: string;
  name: string;
  vramGB: number;
  fp16Tflops: number;
  bandwidthGBs: number;
  source: string;
}

export const GPU_SPECS: GpuSpec[] = [
  { id: "rtx4090", name: "NVIDIA RTX 4090 (24GB)", vramGB: 24, fp16Tflops: 165, bandwidthGBs: 1008, source: "NVIDIA Official Spec" },
  { id: "l40s", name: "NVIDIA L40S (48GB)", vramGB: 48, fp16Tflops: 362, bandwidthGBs: 864, source: "NVIDIA Official Spec" },
  { id: "a100-80", name: "NVIDIA A100 SXM (80GB)", vramGB: 80, fp16Tflops: 312, bandwidthGBs: 2039, source: "NVIDIA Official Spec" },
  { id: "h100-80", name: "NVIDIA H100 SXM (80GB)", vramGB: 80, fp16Tflops: 989, bandwidthGBs: 3350, source: "NVIDIA Official Spec" },
];

export type QuantPrecision = "bf16" | "fp8" | "int8" | "int4";

export interface InferenceConfig {
  modelId: string;
  gpuId: string;
  gpuCount: number;
  precision: QuantPrecision;
  kvPrecision: "bf16" | "fp8";
  promptLen: number;
  outputLen: number;
  batchSize: number;
  blockSize: number; // tokens per PagedAttention block
  /** Optional architecture overrides for KV-cache sensitivity experiments. */
  numLayers?: number;
  numHeads?: number;
  numKvHeads?: number;
  headDim?: number;
}

export interface BatchSlot {
  tick: number;
  staticSlots: { req: string; phase: "prefill" | "decode" | "pad" }[];
  continuousSlots: { req: string; phase: "prefill" | "decode" | "idle" }[];
}

export interface PagedBlock {
  blockId: number;
  owner: string | null;
  logicalIdx: number | null;
  usedTokens: number;
  capacity: number;
  sharedPrefix?: boolean;
}

export interface InferenceResult {
  model: ModelSpec;
  gpu: GpuSpec;
  architecture: { numLayers: number; numHeads: number; numKvHeads: number; headDim: number };
  weightsGB: number;
  kvCacheGB: number;
  kvPerTokenKB: number;
  activationGB: number;
  totalVramGB: number;
  availableVramGB: number;
  fitsInGpu: boolean;
  utilizationPct: number;
  quantComparison: { precision: string; weightsGB: number; totalGB: number; fits: boolean }[];
  attentionComparison: { kind: string; kvHeads: number; kvCacheGB: number; savingPct: number }[];
  latency: {
    ttftMs: number;
    tpotMs: number;
    totalGenSec: number;
    systemTps: number;
    perUserTps: number;
    estQps: number;
  };
  batchTimeline: BatchSlot[];
  pagedBlocks: PagedBlock[];
  pagedWastePct: number;
  contiguousWastePct: number;
  deployConfigs: {
    vllm: string;
    sglang: string;
    dockerCompose: string;
    ollama: string;
  };
  note: string;
}

function bytesPerWeight(p: QuantPrecision): number {
  switch (p) {
    case "bf16": return 2.0;
    case "fp8": return 1.0;
    case "int8": return 1.05;
    case "int4": return 0.56;
  }
}

export function runInferenceLab(config: InferenceConfig): InferenceResult {
  const model = FINETUNE_MODELS.find((m) => m.id === config.modelId) ?? FINETUNE_MODELS[0];
  const gpu = GPU_SPECS.find((g) => g.id === config.gpuId) ?? GPU_SPECS[2];
  const architecture = {
    numLayers: Math.max(1, Math.min(160, Math.floor(config.numLayers ?? model.layers))),
    numHeads: Math.max(1, Math.min(128, Math.floor(config.numHeads ?? model.numHeads))),
    numKvHeads: Math.max(1, Math.min(128, Math.floor(config.numKvHeads ?? model.numKvHeads))),
    headDim: Math.max(16, Math.min(512, Math.floor(config.headDim ?? model.headDim))),
  };
  architecture.numKvHeads = Math.min(architecture.numKvHeads, architecture.numHeads);
  const totalSeq = config.promptLen + config.outputLen;
  const kvBytes = config.kvPrecision === "fp8" ? 1 : 2;
  const GB = 1024 ** 3;

  // KV cache per token: 2 (K,V) * layers * numKvHeads * headDim * bytes
  const kvPerTokenBytes = 2 * architecture.numLayers * architecture.numKvHeads * architecture.headDim * kvBytes;
  const kvPerTokenKB = Number((kvPerTokenBytes / 1024).toFixed(1));
  const kvCacheGB = Number(((kvPerTokenBytes * totalSeq * config.batchSize) / GB).toFixed(2));
  const weightsGB = Number(((model.paramsB * 1e9 * bytesPerWeight(config.precision)) / GB).toFixed(2));
  const activationGB = Number((0.9 + (config.batchSize * Math.min(totalSeq, 4096) * model.hiddenSize * 4) / GB * 0.15).toFixed(2));
  const totalVramGB = Number((weightsGB + kvCacheGB + activationGB).toFixed(2));
  const availableVramGB = gpu.vramGB * config.gpuCount;
  const fitsInGpu = totalVramGB <= availableVramGB * 0.96;
  const utilizationPct = Number(((totalVramGB / availableVramGB) * 100).toFixed(1));

  const quantComparison: { precision: string; weightsGB: number; totalGB: number; fits: boolean }[] = (
    ["bf16", "fp8", "int8", "int4"] as QuantPrecision[]
  ).map((p) => {
    const w = Number(((model.paramsB * 1e9 * bytesPerWeight(p)) / GB).toFixed(2));
    const t = Number((w + kvCacheGB + activationGB).toFixed(2));
    return { precision: p.toUpperCase(), weightsGB: w, totalGB: t, fits: t <= availableVramGB * 0.96 };
  });

  const mhaKv = (2 * architecture.numLayers * architecture.numHeads * architecture.headDim * kvBytes * totalSeq * config.batchSize) / GB;
  const attentionComparison = [
    { kind: "MHA (传统多头)", kvHeads: architecture.numHeads, kvCacheGB: Number(mhaKv.toFixed(2)), savingPct: 0 },
    {
      kind: `GQA (当前配置 ${architecture.numKvHeads} KV头)`,
      kvHeads: architecture.numKvHeads,
      kvCacheGB,
      savingPct: Number(((1 - kvCacheGB / Math.max(mhaKv, 0.01)) * 100).toFixed(1)),
    },
    {
      kind: "MQA (单 KV 头)",
      kvHeads: 1,
      kvCacheGB: Number((mhaKv / architecture.numHeads).toFixed(2)),
      savingPct: Number(((1 - 1 / architecture.numHeads) * 100).toFixed(1)),
    },
    {
      kind: "MLA (低秩潜在压缩 ~1/12 估算)",
      kvHeads: 1,
      kvCacheGB: Number((mhaKv / 12).toFixed(2)),
      savingPct: 91.7,
    },
  ];

  // Roofline-based approximate TTFT (compute-bound prefill) & TPOT (memory-bandwidth-bound decode)
  const effectiveTflops = gpu.fp16Tflops * config.gpuCount * (config.precision === "fp8" ? 1.65 : 1.0) * 0.42;
  const effectiveBW = gpu.bandwidthGBs * config.gpuCount * 0.68; // GB/s

  const prefillFlops = 2 * model.paramsB * 1e9 * config.promptLen * Math.min(config.batchSize, 4);
  const ttftMs = Math.max(12, Math.round((prefillFlops / (effectiveTflops * 1e12)) * 1000 + 8 * Math.log2(config.batchSize + 1)));

  const bytesPerDecodeStepGB = weightsGB + kvCacheGB * 0.85;
  const tpotMs = Math.max(2.5, Number(((bytesPerDecodeStepGB / effectiveBW) * 1000).toFixed(1)));
  const perUserTps = Number((1000 / tpotMs).toFixed(1));
  const systemTps = Number((perUserTps * config.batchSize * (fitsInGpu ? 1 : 0.15)).toFixed(0));
  const totalGenSec = Number(((ttftMs + tpotMs * config.outputLen) / 1000).toFixed(2));
  const estQps = Number((config.batchSize / Math.max(0.2, totalGenSec)).toFixed(2));

  // Continuous Batching vs Static Batching timeline (8 ticks, 4 lanes)
  const batchTimeline: BatchSlot[] = Array.from({ length: 8 }, (_, tick) => ({
    tick: tick + 1,
    staticSlots: [
      { req: "R1", phase: tick === 0 ? "prefill" : tick <= 2 ? "decode" : "pad" },
      { req: "R2", phase: tick === 0 ? "prefill" : tick <= 6 ? "decode" : "pad" },
      { req: "R3", phase: tick === 0 ? "prefill" : tick <= 4 ? "decode" : "pad" },
      { req: "R4", phase: tick === 0 ? "prefill" : tick <= 3 ? "decode" : "pad" },
    ],
    continuousSlots: [
      { req: tick <= 2 ? "R1" : tick <= 5 ? "R5" : "R8", phase: tick === 0 || tick === 3 || tick === 6 ? "prefill" : "decode" },
      { req: tick <= 6 ? "R2" : "R9", phase: tick === 0 || tick === 7 ? "prefill" : "decode" },
      { req: tick <= 4 ? "R3" : "R6", phase: tick === 0 || tick === 5 ? "prefill" : "decode" },
      { req: tick <= 3 ? "R4" : "R7", phase: tick === 0 || tick === 4 ? "prefill" : "decode" },
    ],
  }));

  // PagedAttention 24 physical blocks demo
  const bs = Math.max(8, config.blockSize);
  const reqLens = [
    { owner: "Req-A", tokens: Math.round(bs * 3.4) },
    { owner: "Req-B", tokens: Math.round(bs * 2.2) },
    { owner: "Req-C", tokens: Math.round(bs * 4.7) },
  ];
  const pagedBlocks: PagedBlock[] = Array.from({ length: 24 }, (_, idx) => ({
    blockId: idx,
    owner: null,
    logicalIdx: null,
    usedTokens: 0,
    capacity: bs,
  }));

  // Shared system prompt prefix blocks (Prefix Caching!)
  const placements: { slot: number; owner: string; logical: number; used: number; shared?: boolean }[] = [
    { slot: 0, owner: "Shared", logical: 0, used: bs, shared: true },
    { slot: 1, owner: "Shared", logical: 1, used: bs, shared: true },
  ];
  const freeOrder = [2, 5, 9, 12, 3, 7, 14, 4, 8, 11, 16, 19, 6, 10, 15, 18, 20, 22];
  let cursor = 0;
  let totalUsed = 2 * bs;
  let totalAllocated = 2 * bs;

  for (const r of reqLens) {
    const blocksNeeded = Math.ceil(r.tokens / bs);
    for (let b = 0; b < blocksNeeded && cursor < freeOrder.length; b++) {
      const used = b === blocksNeeded - 1 ? r.tokens - b * bs || bs : bs;
      placements.push({ slot: freeOrder[cursor++], owner: r.owner, logical: b + 2, used });
      totalUsed += used;
      totalAllocated += bs;
    }
  }
  for (const p of placements) {
    pagedBlocks[p.slot] = {
      blockId: p.slot,
      owner: p.owner,
      logicalIdx: p.logical,
      usedTokens: p.used,
      capacity: bs,
      sharedPrefix: p.shared,
    };
  }
  const pagedWastePct = Number((((totalAllocated - totalUsed) / Math.max(1, totalAllocated)) * 100).toFixed(1));
  const contiguousWastePct = 61.5;

  const quantFlag =
    config.precision === "fp8"
      ? " --quantization fp8"
      : config.precision === "int4"
      ? " --quantization awq"
      : "";

  const deployConfigs = {
    vllm: `vllm serve ${model.name} \\
  --tensor-parallel-size ${config.gpuCount} \\
  --max-model-len ${Math.min(32768, Math.max(4096, totalSeq))} \\
  --gpu-memory-utilization 0.90 \\
  --max-num-seqs ${config.batchSize} \\
  --block-size ${config.blockSize} \\
  --enable-prefix-caching${quantFlag} \\
  --port 8000`,
    sglang: `python3 -m sglang.launch_server \\
  --model-path ${model.name} \\
  --tp ${config.gpuCount} \\
  --context-length ${Math.min(32768, Math.max(4096, totalSeq))} \\
  --mem-fraction-static 0.88 \\
  --port 30000`,
    dockerCompose: `services:
  llm-engine:
    image: vllm/vllm-openai:latest
    runtime: nvidia
    ports:
      - "8000:8000"
    environment:
      - HUGGING_FACE_HUB_TOKEN=\${HF_TOKEN}
    command: >
      --model ${model.name}
      --tensor-parallel-size ${config.gpuCount}
      --max-num-seqs ${config.batchSize}
      --enable-prefix-caching
    deploy:
      resources:
        reservations:
          devices:
            - driver: nvidia
              count: ${config.gpuCount}
              capabilities: [gpu]`,
    ollama: `# 适用于本地开发/中小并发场景
FROM ${model.id.toLowerCase()}
PARAMETER num_ctx ${Math.min(16384, totalSeq)}
PARAMETER temperature 0.2
SYSTEM "你是一个严谨的 AI 技术助手。"`,
  };

  return {
    model,
    gpu,
    architecture,
    weightsGB,
    kvCacheGB,
    kvPerTokenKB,
    activationGB,
    totalVramGB,
    availableVramGB,
    fitsInGpu,
    utilizationPct,
    quantComparison,
    attentionComparison,
    latency: { ttftMs, tpotMs, totalGenSec, systemTps, perUserTps, estQps },
    batchTimeline,
    pagedBlocks,
    pagedWastePct,
    contiguousWastePct,
    deployConfigs,
    note: "显存占用为精确结构公式计算；TTFT/TPOT/TPS 为基于 Roofline 模型的理论近似估算（假设 42% MFU 与 68% 显存带宽利用率），非实机压测数据。",
  };
}
