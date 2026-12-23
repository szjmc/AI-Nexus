import assert from "node:assert/strict";
import test from "node:test";
import { MODEL_REGISTRY, getRegistryModel } from "./catalog";
import { estimateCache, loraParameters, weightBytes } from "./calculators";
import { assertCompatibleSnapshot, modelSnapshot } from "./snapshot";
import { runInferenceLab } from "../engines/inference-engine";

test("official models have pinned source and only validated dense models enter teaching calculators", () => {
  const official = MODEL_REGISTRY.filter(m => m.source);
  assert.ok(official.length >= 2);
  for (const m of official) { assert.match(m.source!.revision, /^[a-f0-9]{40}$/); assert.ok(m.calculatorSupport === "unsupported" || (m.calculatorSupport === "dense_teaching" && m.architecture === "dense" && m.legacyTeachingSpec)); }
  assert.equal(getRegistryModel("catalog:DeepSeek-V3")?.totalParametersB, 671);
  assert.equal(getRegistryModel("catalog:DeepSeek-V3")?.activeParametersB, 37);
});
test("GQA, sliding and MLA cache account for explicit layer types and per-request lengths", () => {
  const result = estimateCache([{ kind: "full", kvHeads: 8, headDim: 128 }, { kind: "sliding", kvHeads: 4, headDim: 128, window: 128 }, { kind: "mla-compressed", kvLoraRank: 512, ropeHeadDim: 64 }], [100, 200], 2);
  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.bytes, (2 * 8 * 128 * 300 + 2 * 4 * 128 * 228 + 576 * 300) * 2);
  assert.equal(estimateCache([{ kind: "unsupported", architecture: "recurrent" }], [1], 2).ok, false);
  assert.equal(estimateCache([{ kind: "mla-compressed", kvLoraRank: 0, ropeHeadDim: 64 }], [1], 2).ok, false);
});
test("LoRA is derived from actual shapes and MoE storage uses total parameters", () => {
  assert.equal(loraParameters([{ input: 4096, output: 1024, count: 32 }], 8), 8 * (4096 + 1024) * 32);
  assert.equal(loraParameters([{ input: 0, output: 1024, count: 1 }], 8), null);
  assert.equal(weightBytes(671e9, 0.5, 100), 335500000100);
  assert.equal(weightBytes(null, 0.5, 0), null);
});
test("versioned snapshots detect model and calculator drift", () => {
  const snapshot = { modelId: "qwen2.5-7b", ...modelSnapshot("qwen2.5-7b") };
  assert.doesNotThrow(() => assertCompatibleSnapshot(snapshot));
  assert.throws(() => assertCompatibleSnapshot({ ...snapshot, calculatorVersion: "other" }));
  assert.throws(() => assertCompatibleSnapshot({ ...snapshot, modelSnapshot: { ...snapshot.modelSnapshot, layers: 1 } }));
});
test("unsupported model IDs never silently fall back to dense calculation", () => {
  assert.throws(() => runInferenceLab({ modelId: "catalog:DeepSeek-V3", gpuId: "a100-80", gpuCount: 1, precision: "bf16", kvPrecision: "bf16", promptLen: 100, outputLen: 20, batchSize: 1, blockSize: 16 }), /暂不支持/);
});


test("official Qwen3 dense models drive both labs with their recorded architecture", async () => {
  const { runFinetuneLab } = await import("../engines/finetune-engine");
  for (const id of ["catalog:Qwen3-4B-Instruct-2507", "catalog:Qwen3-4B-Thinking-2507", "catalog:Qwen3-8B"]) {
    const entry = getRegistryModel(id)!;
    assert.equal(entry.calculatorSupport, "dense_teaching");
    const finetune = runFinetuneLab({ modelId: id, method: "lora", rank: 8, alpha: 16, dropout: 0.05, targetModules: ["q_proj", "v_proj"], batchSize: 1, seqLen: 1024, learningRate: 0.0001, epochs: 1, datasetSize: 10, gradientAccumulationSteps: 1, gradientCheckpointing: false });
    assert.equal(finetune.model.id, id);
    assert.equal(finetune.model.layers, 36);
    const inference = runInferenceLab({ modelId: id, gpuId: "a100-80", gpuCount: 1, precision: "bf16", kvPrecision: "bf16", promptLen: 100, outputLen: 20, batchSize: 1, blockSize: 16 });
    assert.deepEqual(inference.architecture, { numLayers: 36, numHeads: 32, numKvHeads: 8, headDim: 128 });
    assert.doesNotThrow(() => assertCompatibleSnapshot({ modelId: id, ...modelSnapshot(id) }));
  }
});
