import assert from "node:assert/strict";
import test from "node:test";
import { runInferenceLab, type InferenceConfig } from "./inference-engine";
import { FINETUNE_MODELS } from "./finetune-engine";

const config: InferenceConfig = {
  modelId: "llama-3.1-8b",
  gpuId: "a100-80",
  gpuCount: 1,
  precision: "bf16",
  kvPrecision: "bf16",
  promptLen: 2048,
  outputLen: 256,
  batchSize: 2,
  blockSize: 16,
};

test("inference engine exposes the selected model's KV architecture as the active formula input", () => {
  const result = runInferenceLab(config);
  const model = FINETUNE_MODELS.find((candidate) => candidate.id === config.modelId);

  assert.ok(model);
  assert.deepEqual(result.architecture, {
    numLayers: model.layers,
    numHeads: model.numHeads,
    numKvHeads: model.numKvHeads,
    headDim: model.headDim,
  });
});

test("KV cache calculation responds to architecture overrides and clamps invalid head counts", () => {
  const baseline = runInferenceLab(config);
  const larger = runInferenceLab({ ...config, numLayers: baseline.architecture.numLayers * 2 });
  const fewerKvHeads = runInferenceLab({ ...config, numKvHeads: 1 });
  const invalid = runInferenceLab({ ...config, numHeads: 4, numKvHeads: 32 });

  assert.ok(larger.kvCacheGB > baseline.kvCacheGB);
  assert.ok(fewerKvHeads.kvCacheGB < baseline.kvCacheGB);
  assert.equal(invalid.architecture.numKvHeads, 4);
  assert.equal(invalid.architecture.numHeads, 4);
});
