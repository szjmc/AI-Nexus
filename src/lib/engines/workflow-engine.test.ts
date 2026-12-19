import assert from "node:assert/strict";
import test from "node:test";
import {
  createWorkflowStepper,
  executeWorkflowGraph,
  type WfEdge,
  type WfNode,
} from "./workflow-engine";

function node(id: string, nodeType: string, config: Record<string, unknown> = {}): WfNode {
  return {
    id,
    type: "nexusNode",
    position: { x: 0, y: 0 },
    data: { nodeType, label: id, config },
  };
}

function edge(id: string, source: string, target: string, label = ""): WfEdge {
  return { id, source, target, label };
}

test("calculator nodes use editable expression input and report real output", () => {
  const result = executeWorkflowGraph(
    [node("start", "start"), node("calc", "tool", { expression: "(12 + 8) * 2" }), node("end", "end")],
    [edge("a", "start", "calc"), edge("b", "calc", "end")],
    { query: "calculate this" }
  );
  assert.equal(result.status, "completed");
  assert.deepEqual(result.state.toolOutput, { tool: "calculator", expression: "(12 + 8) * 2", value: 40 });
  assert.ok(result.logs.every((log) => log.durationMs >= 0));
});

test("router and RAG nodes compute local evidence and produce an extractive teaching answer", () => {
  const result = executeWorkflowGraph(
    [node("start", "start"), node("router", "router"), node("rag", "rag"), node("llm", "llm"), node("end", "end")],
    [
      edge("a", "start", "router"),
      edge("b", "router", "rag", "rag"),
      edge("c", "rag", "llm"),
      edge("d", "llm", "end"),
    ],
    { query: "Explain hybrid retrieval and RRF" }
  );
  assert.equal(result.status, "completed");
  assert.equal(result.state.route, "rag");
  assert.ok(Array.isArray(result.state.context));
  assert.ok((result.state.context as unknown[]).length > 0);
  assert.match(String(result.state.retrievalScoreKind), /uncalibrated/);
  assert.equal(result.state.llmMode, "extractive_teaching");
  assert.match(result.logs.find((log) => log.nodeType === "llm")?.output ?? "", /local extractive teaching output/);
  assert.ok(result.logs.every((log) => log.executionMode !== "unconfigured"));
});

test("human approval pauses with a checkpoint and resumes from the saved state", () => {
  const nodes = [node("start", "start"), node("router", "router"), node("approval", "human_approval"), node("llm", "llm"), node("end", "end")];
  const edges = [
    edge("a", "start", "router"),
    edge("b", "router", "approval", "approval"),
    edge("c", "approval", "llm", "approved"),
    edge("d", "llm", "end"),
  ];
  const paused = executeWorkflowGraph(nodes, edges, { query: "申请生产环境重启审批" });
  assert.equal(paused.status, "waiting_approval");
  assert.equal(paused.pendingApprovalNode, "approval");

  const resumed = executeWorkflowGraph(nodes, edges, { query: "申请生产环境重启审批" }, {
    state: paused.state,
    logs: paused.logs,
    approvalNodeId: paused.pendingApprovalNode!,
    decision: "approved",
    comment: "核验完成",
  });
  assert.equal(resumed.status, "completed");
  assert.equal(resumed.state.approvalDecision, "approved");
  assert.ok(resumed.state.finalAnswer);
  assert.deepEqual(resumed.logs.filter((log) => log.nodeType === "human_approval").map((log) => log.status), ["waiting_approval", "completed"]);
});

test("condition branches and bounded loops follow node state", () => {
  const condition = executeWorkflowGraph(
    [node("start", "start"), node("condition", "condition", { condition: "score >= 0.8" }), node("true", "end"), node("false", "end")],
    [
      edge("a", "start", "condition"),
      edge("b", "condition", "true", "true"),
      edge("c", "condition", "false", "false"),
    ],
    { query: "threshold test", score: 0.3 }
  );
  assert.equal(condition.status, "completed");
  assert.equal(condition.state.lastCondition, false);
  assert.ok(condition.visitedNodeIds.includes("false"));
  assert.ok(!condition.visitedNodeIds.includes("true"));

  const loop = executeWorkflowGraph(
    [node("start", "start"), node("loop", "loop", { maxIter: 5 }), node("body", "agent"), node("end", "end")],
    [
      edge("a", "start", "loop"),
      edge("b", "loop", "body", "continue"),
      edge("c", "loop", "end", "done"),
      edge("d", "body", "loop"),
    ],
    { query: "bounded iteration" }
  );
  assert.equal(loop.status, "completed");
  assert.equal(loop.state.loopIter, 5);
  assert.equal(loop.logs.filter((log) => log.nodeType === "loop").length, 5);
});

test("comparison lab nodes perform local rewrite, RAG retrieval, finetune planning, and inference estimates", () => {
  const rag = executeWorkflowGraph(
    [node("start", "start"), node("rewrite", "query_rewrite"), node("rag", "rag", { topK: 2, retrievalMode: "bm25" }), node("end", "end")],
    [edge("a", "start", "rewrite"), edge("b", "rewrite", "rag"), edge("c", "rag", "end")],
    { query: "hybrid retrieval RRF" },
  );
  assert.equal(rag.status, "completed");
  assert.match(String(rag.state.query), /hybrid/);
  assert.equal(rag.logs.find((log) => log.nodeType === "rag")?.executionMode, "local_compute");
  assert.match(String(rag.state.retrievalScoreKind), /uncalibrated/);

  const fineTune = executeWorkflowGraph(
    [node("start", "start"), node("plan", "finetune_plan", { method: "qlora", rank: 32 }), node("end", "end")],
    [edge("a", "start", "plan"), edge("b", "plan", "end")],
    { query: "plan a domain fine tune" },
  );
  assert.equal(fineTune.status, "completed");
  assert.match((fineTune.state.finetunePlan as { method: string }).method, /QLoRA/);
  assert.ok((fineTune.state.finetunePlan as { estimatedVramGB: number }).estimatedVramGB > 0);
  assert.match((fineTune.state.finetunePlan as { notice: string }).notice, /教学模拟/);

  const inference = executeWorkflowGraph(
    [node("start", "start"), node("estimate", "inference_estimate", { modelId: "qwen2.5-7b", gpuId: "rtx4090", batchSize: 8 }), node("end", "end")],
    [edge("a", "start", "estimate"), edge("b", "estimate", "end")],
    { query: "estimate inference capacity" },
  );
  assert.equal(inference.status, "completed");
  assert.ok((inference.state.inferenceEstimate as { totalVramGB: number }).totalVramGB > 0);
  assert.ok((inference.state.inferenceEstimate as { ttftMs: number }).ttftMs > 0);
});

test("comparison evidence node matches authored candidate facts using the edited query", () => {
  const result = executeWorkflowGraph(
    [
      node("start", "start"),
      node("facts", "comparison_evidence", { candidateName: "PostgreSQL", facts: { principle: "MVCC and pgvector extension", suitable: "RAG vector search and row-level security" } }),
      node("end", "end"),
    ],
    [edge("a", "start", "facts"), edge("b", "facts", "end")],
    { query: "pgvector RAG" },
  );
  const evidence = result.state.candidateEvidence as { matchCount: number; candidateName: string; selectedFacts: { label: string }[] };
  assert.equal(evidence.candidateName, "PostgreSQL");
  assert.equal(evidence.matchCount, 2);
  assert.deepEqual(evidence.selectedFacts.map((fact) => fact.label), ["principle", "suitable"]);
  assert.match(result.logs.find((log) => log.nodeType === "comparison_evidence")?.output ?? "", /本地文本规则/);
});

test("retry probe executes the injected failure and retries deterministically", () => {
  const graph = [node("start", "start"), node("probe", "retry_probe", { failAttempts: 2, retryCount: 2 }), node("end", "end")];
  const result = executeWorkflowGraph(graph, [edge("a", "start", "probe"), edge("b", "probe", "end")], { query: "bounded retry" });
  assert.equal(result.status, "completed");
  assert.equal(result.state.retryProbeAttempts, 3);
  assert.match(result.logs.find((log) => log.nodeType === "retry_probe")?.output ?? "", /第 3 次执行成功/);

  const noRetry = executeWorkflowGraph(
    [node("start", "start"), node("probe", "retry_probe", { failAttempts: 1 }), node("end", "end")],
    [edge("a", "start", "probe"), edge("b", "probe", "end")],
    { query: "retry limit" },
  );
  assert.equal(noRetry.status, "failed");
  assert.match(noRetry.logs.at(-1)?.output ?? "", /第 1 次尝试按参数失败/);
});

test("stepper exposes a genuine started node before its computation completes", () => {
  const stepper = createWorkflowStepper(
    [node("start", "start"), node("rewrite", "query_rewrite"), node("end", "end")],
    [edge("a", "start", "rewrite"), edge("b", "rewrite", "end")],
    { query: "RRF ranking" },
  );
  assert.equal(stepper.startNext()?.phase, "started");
  assert.equal(stepper.completeCurrent()?.phase, "completed");
  const rewriteStart = stepper.startNext();
  assert.equal(rewriteStart?.phase, "started");
  assert.equal(rewriteStart?.node?.id, "rewrite");
  assert.equal(rewriteStart?.state.rewrittenQuery, undefined);
  const completed = stepper.completeCurrent();
  assert.ok(completed && completed.phase === "completed");
  assert.match(completed.log.output ?? "", /本地词典扩展/);
  assert.ok(String(completed.state.rewrittenQuery).includes("rrf"));
});

test("unconfigured external connectors are explicitly skipped; invalid tools fail", () => {
  const skipped = executeWorkflowGraph(
    [node("start", "start"), node("python", "python"), node("end", "end")],
    [edge("a", "start", "python"), edge("b", "python", "end")],
    { query: "print(1 + 1)" }
  );
  assert.equal(skipped.status, "completed");
  assert.equal(skipped.logs.find((log) => log.nodeType === "python")?.status, "skipped");
  assert.match(skipped.logs.find((log) => log.nodeType === "python")?.output ?? "", /未执行 Python/);

  const failed = executeWorkflowGraph(
    [node("start", "start"), node("calc", "tool", { expression: "1 / 0" }), node("end", "end")],
    [edge("a", "start", "calc"), edge("b", "calc", "end")],
    { query: "calculate" }
  );
  assert.equal(failed.status, "failed");
  assert.equal(failed.logs.at(-1)?.status, "failed");
  assert.ok(!failed.visitedNodeIds.includes("end"));
});
