/** Structures used by the existing teaching calculators. Historical rows remain unverified; Qwen3 rows are pinned in catalog.ts. */
export interface ModelSpec {
  id: string;
  name: string;
  paramsB: number;
  layers: number;
  hiddenSize: number;
  numHeads: number;
  numKvHeads: number;
  headDim: number;
  intermediateSize: number;
  source: string;
}

export const FINETUNE_MODELS: ModelSpec[] = [
  { id: "catalog:Qwen3-4B-Instruct-2507", name: "Qwen3-4B-Instruct-2507", paramsB: 4.022468096, layers: 36, hiddenSize: 2560, numHeads: 32, numKvHeads: 8, headDim: 128, intermediateSize: 9728, source: "Qwen · 官方 config / safetensors" },
  { id: "catalog:Qwen3-4B-Thinking-2507", name: "Qwen3-4B-Thinking-2507", paramsB: 4.022468096, layers: 36, hiddenSize: 2560, numHeads: 32, numKvHeads: 8, headDim: 128, intermediateSize: 9728, source: "Qwen · 官方 config / safetensors" },
  { id: "catalog:Qwen3-8B", name: "Qwen3-8B", paramsB: 8.19073536, layers: 36, hiddenSize: 4096, numHeads: 32, numKvHeads: 8, headDim: 128, intermediateSize: 12288, source: "Qwen · 官方 config / safetensors" },
  { id: "llama-3.1-8b", name: "Llama-3.1-8B", paramsB: 8.03, layers: 32, hiddenSize: 4096, numHeads: 32, numKvHeads: 8, headDim: 128, intermediateSize: 14336, source: "Meta Llama 3.1 (2024-07)" },
  { id: "qwen2.5-7b", name: "Qwen2.5-7B", paramsB: 7.62, layers: 28, hiddenSize: 3584, numHeads: 28, numKvHeads: 4, headDim: 128, intermediateSize: 18944, source: "Alibaba Qwen2.5 (2024-09)" },
  { id: "qwen2.5-14b", name: "Qwen2.5-14B", paramsB: 14.77, layers: 48, hiddenSize: 5120, numHeads: 40, numKvHeads: 8, headDim: 128, intermediateSize: 13824, source: "Alibaba Qwen2.5 (2024-09)" },
  { id: "qwen2.5-32b", name: "Qwen2.5-32B", paramsB: 32.76, layers: 64, hiddenSize: 5120, numHeads: 40, numKvHeads: 8, headDim: 128, intermediateSize: 27648, source: "Alibaba Qwen2.5 (2024-09)" },
  { id: "gemma-2-9b", name: "Gemma-2-9B", paramsB: 9.24, layers: 42, hiddenSize: 3584, numHeads: 16, numKvHeads: 8, headDim: 256, intermediateSize: 14336, source: "Google Gemma 2 (2024-06)" },
  { id: "mistral-7b-v0.3", name: "Mistral-7B-v0.3", paramsB: 7.25, layers: 32, hiddenSize: 4096, numHeads: 32, numKvHeads: 8, headDim: 128, intermediateSize: 14336, source: "Mistral AI (2024-05)" },
  { id: "llama-3.3-70b", name: "Llama-3.3-70B", paramsB: 70.55, layers: 80, hiddenSize: 8192, numHeads: 64, numKvHeads: 8, headDim: 128, intermediateSize: 28672, source: "Meta Llama 3.3 (2024-12)" },
];

