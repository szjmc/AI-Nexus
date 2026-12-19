import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateAttentionRow,
  calculateKvCacheGiB,
  calculateLoraParameterStats,
  calculateRrfRanking,
  cosineFromAngle,
  runGradientDescent,
  splitTextByCharacterWindow,
} from "./knowledge-preview-engine";

test("cosine preview derives the score from the adjustable angle", () => {
  assert.equal(cosineFromAngle(0).cosine, 1);
  assert.equal(cosineFromAngle(90).cosine, 0);
  assert.equal(cosineFromAngle(180).cosine, -1);
});

test("gradient descent updates x using the derivative of x squared over two", () => {
  const points = runGradientDescent(4, 0.25, 2);
  assert.deepEqual(points.map((point) => point.x), [4, 3, 2.25]);
  assert.equal(points[2].loss, 2.53125);
});

test("attention preview applies scaled dot product and temperature changes its distribution", () => {
  const queries = [[1, 0]];
  const keys = [[1, 0], [0.1, 1]];
  const cool = calculateAttentionRow(queries, keys, 0, 0.2);
  const warm = calculateAttentionRow(queries, keys, 0, 2);
  assert.ok(cool.logits[0] > cool.logits[1]);
  assert.ok(Math.abs(cool.weights.reduce((sum, weight) => sum + weight, 0) - 1) < 1e-12);
  assert.ok(cool.weights[0] > warm.weights[0]);
});

test("RRF preview uses both one-based ranks and k smoothing", () => {
  const ranking = calculateRrfRanking(["A", "B"], ["B", "A"], 60);
  assert.equal(ranking[0].id, "A");
  assert.ok(Math.abs(ranking[0].score - (1 / 61 + 1 / 62)) < 1e-12);
  assert.ok(Math.abs(ranking[1].score - (1 / 62 + 1 / 61)) < 1e-12);
});

test("LoRA and KV cache estimates respond to their structural parameters", () => {
  const lowRank = calculateLoraParameterStats(8);
  const highRank = calculateLoraParameterStats(16);
  assert.equal(lowRank.adapterParams, 65_536);
  assert.equal(highRank.adapterParams, 131_072);
  assert.ok(highRank.trainablePct > lowRank.trainablePct);
  assert.ok(calculateKvCacheGiB(8192, 32, 8) > calculateKvCacheGiB(4096, 32, 8));
  assert.ok(calculateKvCacheGiB(4096, 32, 8) > calculateKvCacheGiB(4096, 32, 4));
});

test("character-window chunking applies overlap and preserves the source text", () => {
  const chunks = splitTextByCharacterWindow("abcdefghij", 4, 1);
  assert.deepEqual(chunks.map((chunk) => chunk.text), ["abcd", "defg", "ghij"]);
  assert.deepEqual(chunks.map((chunk) => [chunk.start, chunk.end]), [[0, 4], [3, 7], [6, 10]]);
});
