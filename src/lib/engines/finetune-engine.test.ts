import assert from "node:assert/strict";
import test from "node:test";
import { FINETUNE_MODELS, runFinetuneLab, type FinetuneConfig } from "./finetune-engine";

const baseConfig: FinetuneConfig = {
  modelId: "qwen2.5-7b",
  method: "lora",
  rank: 16,
  alpha: 32,
  dropout: 0.05,
  targetModules: ["q_proj", "v_proj"],
  batchSize: 2,
  seqLen: 2048,
  learningRate: 1e-4,
  epochs: 3,
  datasetSize: 1025,
  gradientAccumulationSteps: 4,
  gradientCheckpointing: true,
};

test("fine-tuning plan derives optimizer steps from dataset and effective batch size", () => {
  const result = runFinetuneLab(baseConfig);

  assert.deepEqual(result.trainingPlan, {
    effectiveBatchSize: 8,
    optimizerStepsPerEpoch: 129,
    totalOptimizerSteps: 387,
  });
  assert.equal(result.curves[0].step, 3);
  assert.equal(result.curves.at(-1)?.step, 387);
  assert.ok(result.curves.length <= 160);
});

test("generated training config uses the configured sample and accumulation counts", () => {
  const result = runFinetuneLab(baseConfig);

  assert.match(result.yamlConfig, /max_samples: 1025/);
  assert.match(result.yamlConfig, /gradient_accumulation_steps: 4/);
  assert.match(result.yamlConfig, /per_device_train_batch_size: 2/);
});

test("the fine-tuning curve is explicitly described as a teaching simulation", () => {
  const result = runFinetuneLab(baseConfig);

  assert.match(result.simulationNotice, /教学模拟/);
  assert.equal(result.model.id, FINETUNE_MODELS.find((model) => model.id === baseConfig.modelId)?.id);
});
