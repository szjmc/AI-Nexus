/**
 * Fine-tuning planning calculations for parameter counts, LoRA adapters, and VRAM.
 * Loss/LR curves are deterministic teaching simulations; this engine does not train a model.
 */

import { FINETUNE_MODELS, type ModelSpec } from "@/lib/model-registry/legacy-models";
export { FINETUNE_MODELS, type ModelSpec } from "@/lib/model-registry/legacy-models";

export type TargetModule = "q_proj" | "k_proj" | "v_proj" | "o_proj" | "gate_proj" | "up_proj" | "down_proj";

export interface FinetuneConfig {
  modelId: string;
  method: "full" | "lora" | "qlora";
  rank: number;
  alpha: number;
  dropout: number;
  targetModules: TargetModule[];
  batchSize: number;
  seqLen: number;
  learningRate: number;
  epochs: number;
  datasetSize: number;
  gradientAccumulationSteps: number;
  gradientCheckpointing: boolean;
}

export interface VramBreakdown {
  method: "full" | "lora" | "qlora";
  label: string;
  weightsGB: number;
  gradientsGB: number;
  optimizerGB: number;
  activationsGB: number;
  overheadGB: number;
  totalGB: number;
  trainableParams: number;
  trainableRatioPct: number;
  recommendedGpu: string;
}

export interface FinetuneResult {
  model: ModelSpec;
  config: FinetuneConfig;
  trainingPlan: {
    effectiveBatchSize: number;
    optimizerStepsPerEpoch: number;
    totalOptimizerSteps: number;
  };
  scalingFactor: number;
  active: VramBreakdown;
  comparison: VramBreakdown[];
  curves: { step: number; trainLoss: number; evalLoss: number; lr: number }[];
  matrixPreview: {
    d: number;
    r: number;
    B: number[][];
    A: number[][];
    deltaW: number[][];
  };
  yamlConfig: string;
  simulationNotice: string;
}

function moduleDims(model: ModelSpec, mod: TargetModule): [number, number] {
  const kvDim = model.numKvHeads * model.headDim;
  switch (mod) {
    case "q_proj":
    case "o_proj":
      return [model.hiddenSize, model.numHeads * model.headDim];
    case "k_proj":
    case "v_proj":
      return [model.hiddenSize, kvDim];
    case "gate_proj":
    case "up_proj":
      return [model.hiddenSize, model.intermediateSize];
    case "down_proj":
      return [model.intermediateSize, model.hiddenSize];
  }
}

function recommendGpu(totalGB: number): string {
  if (totalGB <= 12) return "单卡 RTX 3060 12GB / 4070";
  if (totalGB <= 22) return "单卡 RTX 4090 / 3090 (24GB)";
  if (totalGB <= 44) return "单卡 L40S / A6000 (48GB)";
  if (totalGB <= 74) return "单卡 A100 / H100 (80GB)";
  const n80 = Math.ceil(totalGB / 72);
  return `${n80} × A100/H100 (80GB) + ZeRO-3/FSDP`;
}

function calcMethodBreakdown(
  model: ModelSpec,
  cfg: FinetuneConfig,
  method: "full" | "lora" | "qlora"
): VramBreakdown {
  const totalParams = model.paramsB * 1e9;
  const targets = cfg.targetModules.length > 0 ? cfg.targetModules : (["q_proj", "v_proj"] as TargetModule[]);

  let loraPerLayer = 0;
  for (const m of targets) {
    const [din, dout] = moduleDims(model, m);
    loraPerLayer += cfg.rank * (din + dout);
  }
  const loraParams = loraPerLayer * model.layers;
  const trainableParams = method === "full" ? totalParams : loraParams;
  const trainableRatioPct = Number(((trainableParams / totalParams) * 100).toFixed(4));

  const GB = 1024 ** 3;
  // Base weights: Full/LoRA BF16 (2B), QLoRA NF4 + double quant (~0.55B)
  const weightsBytes = method === "qlora" ? totalParams * 0.55 : totalParams * 2;
  // LoRA adapter weights BF16
  const adapterBytes = method === "full" ? 0 : loraParams * 2;
  // Gradients: BF16 for trainable params
  const gradientsBytes = trainableParams * 2;
  // Optimizer states: AdamW FP32 master + m + v = 12B (QLoRA uses 8-bit paged AdamW ~2B)
  const optimizerBytes =
    method === "qlora" ? trainableParams * 2 : trainableParams * (method === "full" ? 12 : 8);

  // Activation approximation
  const ckptFactor = cfg.gradientCheckpointing ? 0.22 : 1.0;
  const actBytes =
    cfg.batchSize * cfg.seqLen * model.hiddenSize * model.layers * 18 * ckptFactor;

  const overheadGB = Number((1.2 + model.paramsB * 0.04).toFixed(2));
  const weightsGB = Number(((weightsBytes + adapterBytes) / GB).toFixed(2));
  const gradientsGB = Number((gradientsBytes / GB).toFixed(3));
  const optimizerGB = Number((optimizerBytes / GB).toFixed(2));
  const activationsGB = Number((actBytes / GB).toFixed(2));
  const totalGB = Number((weightsGB + gradientsGB + optimizerGB + activationsGB + overheadGB).toFixed(2));

  return {
    method,
    label: method === "full" ? "Full Fine-tuning (BF16)" : method === "lora" ? "LoRA (BF16)" : "QLoRA (NF4 + 8-bit AdamW)",
    weightsGB,
    gradientsGB,
    optimizerGB,
    activationsGB,
    overheadGB,
    totalGB,
    trainableParams: Math.round(trainableParams),
    trainableRatioPct,
    recommendedGpu: recommendGpu(totalGB),
  };
}

export function runFinetuneLab(config: FinetuneConfig): FinetuneResult {
  const model = FINETUNE_MODELS.find((m) => m.id === config.modelId);
  if (!model) throw new Error("未知模型或架构暂不支持微调估算");
  const scalingFactor = Number((config.alpha / Math.max(1, config.rank)).toFixed(3));

  const comparison: VramBreakdown[] = [
    calcMethodBreakdown(model, config, "full"),
    calcMethodBreakdown(model, config, "lora"),
    calcMethodBreakdown(model, config, "qlora"),
  ];
  const active = comparison.find((c) => c.method === config.method) ?? comparison[1];

  // The curve is a teaching simulation, but its x-axis follows the configured update count.
  const effectiveBatchSize = Math.max(1, Math.floor(config.batchSize)) * Math.max(1, Math.floor(config.gradientAccumulationSteps));
  const optimizerStepsPerEpoch = Math.ceil(Math.max(1, Math.floor(config.datasetSize)) / effectiveBatchSize);
  const totalOptimizerSteps = optimizerStepsPerEpoch * Math.max(1, Math.floor(config.epochs));
  const trainingPlan = { effectiveBatchSize, optimizerStepsPerEpoch, totalOptimizerSteps };
  const pointCount = Math.min(totalOptimizerSteps, 160);
  const warmupSteps = Math.max(1, Math.floor(totalOptimizerSteps * 0.1));
  const rankFactor = Math.min(1.15, 0.78 + Math.log2(config.rank + 1) * 0.08);
  const lrPenalty = config.learningRate > 1e-3 ? 0.45 : config.learningRate < 5e-6 ? 0.35 : 0;

  const curves = Array.from({ length: pointCount }, (_, i) => {
    const step = Math.ceil(((i + 1) * totalOptimizerSteps) / pointCount);
    const progress = step / totalOptimizerSteps;
    const lr =
      step <= warmupSteps
        ? config.learningRate * (step / warmupSteps)
        : config.learningRate * 0.5 * (1 + Math.cos(Math.PI * ((step - warmupSteps) / Math.max(1, totalOptimizerSteps - warmupSteps))));

    const baseDrop = 1.65 * (1 - Math.exp(-3.4 * progress * rankFactor));
    const noise = Math.sin(step * 2.7 + config.rank) * 0.035;
    const trainLoss = Math.max(0.28, Number((2.28 - baseDrop + lrPenalty + noise).toFixed(3)));
    const overfit = config.dropout < 0.02 && progress > 0.6 ? (progress - 0.6) * 0.32 : 0;
    const evalLoss = Math.max(0.38, Number((trainLoss + 0.12 + overfit + Math.cos(step * 1.9) * 0.025).toFixed(3)));
    return { step, trainLoss, evalLoss, lr: Number((lr * 1e4).toFixed(3)) }; // scaled x1e-4 for chart
  });

  // Compact matrix visualization: d=6, r=min(4, max(1, log2))
  const d = 6;
  const rVis = config.rank <= 4 ? 1 : config.rank <= 16 ? 2 : config.rank <= 32 ? 3 : 4;
  const B = Array.from({ length: d }, (_, i) =>
    Array.from({ length: rVis }, (_, j) => Number((Math.sin((i + 1) * 1.4 + (j + 1) * 2.1) * 0.7).toFixed(2)))
  );
  const A = Array.from({ length: rVis }, (_, i) =>
    Array.from({ length: d }, (_, j) => Number((Math.cos((i + 1) * 1.9 + (j + 1) * 0.9) * 0.7).toFixed(2)))
  );
  const deltaW = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (_, j) => {
      let s = 0;
      for (let k = 0; k < rVis; k++) s += B[i][k] * A[k][j];
      return Number(((s * Math.min(scalingFactor, 2))).toFixed(2));
    })
  );

  const yamlConfig = "# 暂不生成训练配置：模型仓库、框架版本及兼容性尚未验证。";

  return {
    model,
    config,
    trainingPlan,
    scalingFactor,
    active,
    comparison,
    curves,
    matrixPreview: { d, r: rVis, B, A, deltaW },
    yamlConfig,
    simulationNotice: `${model.id.startsWith("catalog:") ? "模型结构来自官方配置" : "历史教学规格未逐项核验"}；参数与显存均为假设下的估算，不保证可运行。Loss / LR 曲线为教学模拟，不代表真实训练。`,
  };
}
