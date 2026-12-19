import assert from "node:assert/strict";
import test from "node:test";
import { ALL_COMPARISONS } from "@/db/seed-data/comparisons";
import type { ComparisonRecord } from "@/lib/compare-data";
import {
  createDecisionDefaults,
  getComparisonDecisionProfile,
  isDecisionParameterVisible,
  recommendComparison,
} from "@/lib/compare-recommendations";

const comparisons = ALL_COMPARISONS as unknown as ComparisonRecord[];
const bySlug = (slug: string) => comparisons.find((comparison) => comparison.slug === slug)!;

test("every comparison topic has a deterministic three-group business requirements profile", () => {
  assert.equal(comparisons.length, 18);
  for (const comparison of comparisons) {
    const profile = getComparisonDecisionProfile(comparison);
    assert.ok(profile.parameters.length >= 3, `${comparison.slug} should expose useful inputs`);
    assert.deepEqual(new Set(profile.parameters.map((parameter) => parameter.group)), new Set(["场景与目标", "规模与资源", "治理与团队"]));
    for (const parameter of profile.parameters) {
      if (parameter.options) {
        for (const item of parameter.options) assert.equal(item.weights.length, comparison.itemsJson.length, `${comparison.slug}/${parameter.id}/${item.value}`);
      }
      if (parameter.bands) {
        for (const item of parameter.bands) assert.equal(item.weights.length, comparison.itemsJson.length, `${comparison.slug}/${parameter.id}/band`);
      }
    }
    const result = recommendComparison(comparison, createDecisionDefaults(profile));
    assert.equal(result.rankings.length, comparison.itemsJson.length);
    assert.equal(result.rankings[0]?.index, recommendComparison(comparison, createDecisionDefaults(profile)).rankings[0]?.index);
    assert.ok(result.rankings.every((candidate) => candidate.score >= 5 && candidate.score <= 98));
  }
});

test("changing a deployment input changes the ranking and records the path", () => {
  const comparison = bySlug("vllm-vs-ollama-vs-sglang");
  const profile = getComparisonDecisionProfile(comparison);
  const defaults = createDecisionDefaults(profile);
  const production = recommendComparison(comparison, defaults);
  const local = recommendComparison(comparison, {
    ...defaults,
    deployment: "local",
    concurrency: [1, 2],
    hardware: "desktop",
    priority: "simple",
  });
  assert.equal(production.firstChoice?.index, 0);
  assert.equal(local.firstChoice?.index, 2);
  assert.ok(local.decisionPath.some((entry) => entry.includes("笔记本、Mac 或边缘单机")));
  assert.ok(local.firstChoice?.risks.some((risk) => risk.includes("不适用")));
});

test("linked RAG requirements reveal freshness controls only for dynamic knowledge scenarios", () => {
  const comparison = bySlug("rag-vs-finetuning");
  const profile = getComparisonDecisionProfile(comparison);
  const freshness = profile.parameters.find((parameter) => parameter.id === "freshnessRange")!;
  const defaults = createDecisionDefaults(profile);
  assert.equal(isDecisionParameterVisible(freshness, { ...defaults, primary: "behavior" }), false);
  assert.equal(isDecisionParameterVisible(freshness, { ...defaults, primary: "dynamic" }), true);
});

test("hybrid RAG/fine-tuning requirements show an explicit combination boundary", () => {
  const comparison = bySlug("rag-vs-finetuning");
  const profile = getComparisonDecisionProfile(comparison);
  const result = recommendComparison(comparison, { ...createDecisionDefaults(profile), primary: "mixed" });
  assert.equal(result.combination?.candidateIndexes.join(","), "0,1");
  assert.match(result.combination?.boundary ?? "", /真实训练/);
  assert.equal(result.firstChoice?.index, 0);
});
