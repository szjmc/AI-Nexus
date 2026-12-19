import assert from "node:assert/strict";
import test from "node:test";
import { MiniMLP, generateDataset2D, runDbscan, runPca2D } from "./ml-engine";

test("saved MLP parameters restore only when their architecture matches", () => {
  const trained = new MiniMLP([4, 2], "relu");
  const restored = new MiniMLP([4, 2], "relu");

  assert.equal(restored.restoreParameters(trained.weights, trained.biases), true);
  assert.deepEqual(restored.weights, trained.weights);
  assert.deepEqual(restored.biases, trained.biases);
  assert.equal(new MiniMLP([3], "relu").restoreParameters(trained.weights, trained.biases), false);
});

test("MLP evaluation reports real metrics without mutating trainable weights", () => {
  const model = new MiniMLP([5, 3], "tanh");
  const dataset = generateDataset2D("circle", 40, 0.1);
  const before = { weights: structuredClone(model.weights), biases: structuredClone(model.biases) };

  const metrics = model.evaluate(dataset);

  assert.ok(Number.isFinite(metrics.trainLoss));
  assert.ok(Number.isFinite(metrics.valLoss));
  assert.ok(metrics.acc >= 0 && metrics.acc <= 100);
  assert.deepEqual(model.weights, before.weights);
  assert.deepEqual(model.biases, before.biases);
});

test("DBSCAN identifies density-connected clusters and isolated noise", () => {
  const points = [
    { x: 0, y: 0 }, { x: 0.04, y: 0 }, { x: 0, y: 0.04 }, { x: -0.03, y: 0.02 },
    { x: 1, y: 1 }, { x: 1.04, y: 1 }, { x: 1, y: 1.04 },
    { x: 3, y: 3 },
  ];

  const result = runDbscan(points, 0.1, 3);

  assert.equal(result.clusterCount, 2);
  assert.equal(result.noiseCount, 1);
  assert.equal(result.labels[7], -1);
  assert.notEqual(result.labels[0], result.labels[4]);
  assert.ok(result.coreIndices.length >= 7);
});

test("2D PCA centers points and reports variance explained by each principal axis", () => {
  const result = runPca2D([{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }]);

  assert.equal(result.projected.length, 3);
  assert.ok(Math.abs(result.explainedVariance[0] - 1) < 1e-6);
  assert.ok(result.explainedVariance[1] < 1e-6);
  assert.ok(Math.abs(result.projected.reduce((sum, [x]) => sum + x, 0)) < 1e-8);
});
