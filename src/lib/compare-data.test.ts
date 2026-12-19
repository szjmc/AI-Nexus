import assert from "node:assert/strict";
import { test } from "node:test";
import { ALL_COMPARISONS } from "@/db/seed-data/comparisons";
import {
  getComparisonDimensionValue,
  getComparisonSearchText,
  getRelatedKnowledgeNodes,
  getRelatedProjects,
  type ComparisonRecord,
} from "./compare-data";

const comparisons = ALL_COMPARISONS as unknown as ComparisonRecord[];

test("comparison catalog stays data-driven and contains unique, renderable topics", () => {
  assert.ok(comparisons.length > 0);
  assert.equal(new Set(comparisons.map((item) => item.slug)).size, comparisons.length);
  assert.ok(comparisons.every((item) => item.category && item.itemsJson.length > 0 && item.dimensionsJson.length > 0));
  const categories = new Set(comparisons.map((item) => item.category));
  assert.ok(categories.size > 1);
});

test("matrix helpers support topic-specific dimensions instead of a fixed schema", () => {
  const matrix = comparisons.find((item) => item.slug === "mainstream-llms-matrix");
  assert.ok(matrix);
  assert.ok(matrix.dimensionsJson.some((dimension) => dimension.key === "ctx"));
  const versionDimension = matrix.dimensionsJson.find((dimension) => dimension.key === "version");
  assert.ok(versionDimension);
  assert.match(getComparisonDimensionValue(matrix.itemsJson[0], versionDimension), /2024/);
  assert.match(getComparisonSearchText(matrix), /deepseek/i);
});

test("every candidate field is represented by its topic-specific dimensions", () => {
  for (const comparison of comparisons) {
    const dimensionKeys = new Set(comparison.dimensionsJson.map((dimension) => dimension.key));
    for (const item of comparison.itemsJson) {
      const uncoveredKeys = Object.keys(item).filter((key) => key !== "name" && key !== "badge" && !dimensionKeys.has(key));
      assert.deepEqual(uncoveredKeys, [], `${comparison.slug}: candidate fields must remain visible in the complete matrix`);
      for (const dimension of comparison.dimensionsJson) {
        assert.equal(typeof getComparisonDimensionValue(item, dimension), "string");
      }
    }
  }
});

test("knowledge links are based on explicit names/aliases and do not label inferred relationships", () => {
  const comparison = comparisons.find((item) => item.slug === "vllm-vs-ollama-vs-sglang");
  assert.ok(comparison);
  const matches = getRelatedKnowledgeNodes(comparison, [
    { slug: "vllm-sglang", title: "推理引擎选型：vLLM / SGLang / Ollama / TRT-LLM" },
    { slug: "unrelated", title: "MySQL 数据库基础" },
  ]);
  assert.deepEqual(matches.map((match) => match.node.slug), ["vllm-sglang"]);
  assert.ok(matches[0].matchedTerms.includes("vllm"));
});

test("all matching knowledge nodes remain available when a topic has more than four matches", () => {
  const comparison: ComparisonRecord = {
    ...comparisons[0],
    slug: "alpha-bravo-charlie-delta-echo",
    title: "Alpha vs Bravo vs Charlie vs Delta vs Echo",
    itemsJson: ["Alpha", "Bravo", "Charlie", "Delta", "Echo"].map((name) => ({ name })),
  };
  const candidates = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"].map((name, index) => ({
    slug: `knowledge-${index}`,
    title: `${name} technology guide`,
  }));

  assert.equal(getRelatedKnowledgeNodes(comparison, candidates).length, candidates.length);
});

test("generic words such as Agent or Protocol do not create knowledge graph matches", () => {
  const comparison = comparisons.find((item) => item.slug === "chain-vs-workflow-vs-agent");
  assert.ok(comparison);
  const matches = getRelatedKnowledgeNodes(comparison, [
    { slug: "generic-agent", title: "通用 Agent 与 Protocol 入门", enTitle: "Agent Protocol Basics" },
    { slug: "agent-memory-state", title: "Agent 状态管理与记忆" },
  ]);
  assert.deepEqual(matches, []);
});

test("project links include traceable stack or technical-choice evidence", () => {
  const comparison = comparisons.find((item) => item.slug === "function-calling-vs-mcp");
  assert.ok(comparison);
  const projects = getRelatedProjects(comparison, [
    {
      slug: "agent-ops",
      code: "PRJ-01",
      title: "运维 Agent",
      industry: "平台工程",
      summary: "企业内部工具连接与工单流程",
      stackJson: ["Next.js", "MCP"],
      specJson: { techChoices: [{ topic: "外部系统集成", choice: "MCP Streamable HTTP", reason: "统一接入工具" }] },
    },
    {
      slug: "unrelated",
      code: "PRJ-02",
      title: "离线数值分析",
      industry: "研发",
      summary: "传统数值计算",
      stackJson: ["Python", "NumPy"],
      specJson: { techChoices: [] },
    },
  ]);
  assert.deepEqual(projects.map((match) => match.project.slug), ["agent-ops"]);
  assert.ok(projects[0].evidence.some((evidence) => evidence.includes("MCP")));
});
