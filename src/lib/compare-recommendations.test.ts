import assert from "node:assert/strict";
import test from "node:test";
import { ALL_COMPARISONS } from "@/db/seed-data/comparisons";
import type { ComparisonRecord } from "@/lib/compare-data";
import { getComparisonExperimentSupport, getRegisteredExperimentSlugs } from "@/lib/compare-experiment-support";
import {
  createDecisionDefaults,
  getComparisonDecisionProfile,
  isDecisionParameterVisible,
  recommendComparison,
} from "@/lib/compare-recommendations";

const comparisons = ALL_COMPARISONS as unknown as ComparisonRecord[];
const bySlug = (slug: string) => comparisons.find((comparison) => comparison.slug === slug)!;

test("all 18 topics explicitly declare whether a relevant local A/B experiment is available", () => {
  assert.equal(comparisons.length, 18);
  assert.deepEqual(getRegisteredExperimentSlugs().sort(), comparisons.map((comparison) => comparison.slug).sort());
  assert.equal(getComparisonExperimentSupport("langchain-vs-langgraph-vs-dify").level, "local");
  assert.equal(getComparisonExperimentSupport("function-calling-vs-mcp").level, "limited");
  assert.equal(getComparisonExperimentSupport("hnsw-vs-ivf").level, "unsupported");
  for (const comparison of comparisons) {
    const support = getComparisonExperimentSupport(comparison);
    assert.ok(["local", "limited", "unsupported"].includes(support.level), comparison.slug);
    assert.ok(support.summary.length > 20, comparison.slug);
  }
  assert.equal(getComparisonExperimentSupport("unknown-topic").level, "unsupported");
  const unknownComparison = { ...bySlug("hnsw-vs-ivf"), slug: "unknown-topic" };
  const unknownProfile = getComparisonDecisionProfile(unknownComparison);
  const unknownResult = recommendComparison(unknownComparison, createDecisionDefaults(unknownProfile));
  assert.deepEqual(unknownProfile.parameters, []);
  assert.ok(unknownResult.candidates.every((candidate) => candidate.supportingEvidence.length === 0 && candidate.tradeoffs.length === 0));
  assert.match(getComparisonExperimentSupport("hnsw-vs-ivf").summary, /HNSW|IVF/);
  assert.match(getComparisonExperimentSupport("milvus-vs-qdrant-vs-pgvector").summary, /数据库候选对比/);
});

test("every comparison topic has a deterministic three-group business requirements profile", () => {
  assert.equal(comparisons.length, 18);
  for (const comparison of comparisons) {
    const profile = getComparisonDecisionProfile(comparison);
    assert.ok(profile.parameters.length >= 3, `${comparison.slug} should expose useful inputs`);
    assert.deepEqual(new Set(profile.parameters.map((parameter) => parameter.group)), new Set(["场景与目标", "规模与资源", "治理与团队"]));
    for (const parameter of profile.parameters) {
      if (parameter.options) {
        for (const item of parameter.options) {
          assert.equal(item.effects.length, comparison.itemsJson.length, `${comparison.slug}/${parameter.id}/${item.value}`);
          assert.ok(item.effects.every((effect) => ["supports", "tradeoff", "neutral"].includes(effect)));
        }
      }
      if (parameter.bands) {
        for (const item of parameter.bands) {
          assert.equal(item.effects.length, comparison.itemsJson.length, `${comparison.slug}/${parameter.id}/band`);
          assert.ok(item.effects.every((effect) => ["supports", "tradeoff", "neutral"].includes(effect)));
        }
      }
    }
    const result = recommendComparison(comparison, createDecisionDefaults(profile));
    assert.equal(result.candidates.length, comparison.itemsJson.length);
    assert.deepEqual(result.candidates.map((candidate) => candidate.index), comparison.itemsJson.map((_, index) => index));
    assert.deepEqual(result.candidates, recommendComparison(comparison, createDecisionDefaults(profile)).candidates);
    assert.ok(result.hardConstraints.every((constraint) => constraint.includes("未定义")));
  }
});

test("changing a deployment input changes directional evidence and records the path", () => {
  const comparison = bySlug("vllm-vs-ollama-vs-sglang");
  const profile = getComparisonDecisionProfile(comparison);
  const defaults = createDecisionDefaults(profile);
  const production = recommendComparison(comparison, defaults);
  const agent = recommendComparison(comparison, { ...defaults, deployment: "agent" });
  const local = recommendComparison(comparison, {
    ...defaults,
    deployment: "local",
    concurrency: [1, 2],
    hardware: "desktop",
    priority: "simple",
  });
  assert.match(production.candidates[0].label, /vLLM/);
  assert.match(agent.candidates[1].label, /SGLang/);
  assert.match(local.candidates[2].label, /Ollama/);
  assert.ok(production.candidates[0].supportingEvidence.some((entry) => entry.parameterId === "deployment"));
  assert.ok(agent.candidates[1].supportingEvidence.some((entry) => entry.parameterId === "deployment"));
  assert.ok(local.candidates[2].supportingEvidence.some((entry) => entry.parameterId === "deployment"));
  assert.ok(local.candidates[0].tradeoffs.some((entry) => entry.parameterId === "deployment"));
  assert.ok(local.decisionPath.some((entry) => entry.includes("笔记本、Mac 或边缘单机")));
  assert.ok(local.candidates[2].risks.some((risk) => risk.includes("不适用")));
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
  assert.equal(result.candidates.length, comparison.itemsJson.length);
  assert.ok(result.candidates.every((candidate) => candidate.index >= 0));
});
