"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { ArrowRight, Braces, CirclePause, CirclePlay, Eye, Info, RotateCcw, RotateCw, Waypoints } from "lucide-react";
import {
  createWorkflowStepper,
  type WfEdge,
  type WfExecutionResult,
  type WfLogEntry,
  type WfNode,
  type WorkflowStepper,
  type WorkflowResume,
} from "@/lib/engines/workflow-engine";
import { DEFAULT_RAG_DOCUMENT } from "@/lib/engines/rag-engine";
import { FINETUNE_MODELS } from "@/lib/engines/finetune-engine";
import { GPU_SPECS } from "@/lib/engines/inference-engine";
import { getComparisonItemLabel, type ComparisonItem, type ComparisonRecord } from "@/lib/compare-data";
import { getComparisonExperimentSupport } from "@/lib/compare-experiment-support";

interface TechnologyDecisionLabProps {
  comparison: ComparisonRecord;
  initialCandidates?: [number, number];
  onCandidatesChange?: (candidates: [number, number]) => void;
  active?: boolean;
}

type SideId = "A" | "B";
type LabPhase = "idle" | "running" | "paused" | "step-pending" | "completed" | "failed" | "waiting_approval" | "cancelled";
type RetrievalMode = "candidate" | "dense" | "bm25" | "hybrid";
type Precision = "bf16" | "fp8" | "int8" | "int4";
type FineTuneMethod = "candidate" | "lora" | "qlora" | "full";

interface LabControls {
  topK: number;
  retrievalMode: RetrievalMode;
  queryRewrite: boolean;
  modelId: string;
  fineTuneMethod: FineTuneMethod;
  rank: number;
  datasetSize: number;
  batchSize: number;
  sequenceLength: number;
  gpuId: string;
  precision: Precision;
  kvPrecision: "bf16" | "fp8";
  promptLength: number;
  outputLength: number;
  sqlTable: "orders" | "ai_metrics";
  sqlOperation: "count_by_department" | "sum_revenue" | "average_score";
  expression: string;
  failAttempts: number;
  retryCount: number;
}

interface BuiltGraph {
  nodes: WfNode[];
  edges: WfEdge[];
  note: string;
  inputLabel: string;
  outputLabel: string;
}

interface SideState {
  candidateIndex: number;
  query: string;
  controls: LabControls;
  phase: LabPhase;
  activeNodeId: string | null;
  selectedNodeId: string | null;
  logs: WfLogEntry[];
  workflowState: Record<string, unknown>;
  durationMs: number;
  builtGraph: BuiltGraph | null;
}

interface Runtime {
  stepper: WorkflowStepper | null;
  paused: boolean;
  running: boolean;
  runId: number;
  activeNodeId: string | null;
}

interface FlowNodeData extends Record<string, unknown> {
  nodeType: string;
  label: string;
  description: string;
  status: "idle" | "running" | "completed" | "failed" | "skipped" | "waiting_approval";
}

const SIDE_IDS: SideId[] = ["A", "B"];
const RAG_SLUGS = new Set(["rag-vs-finetuning", "dense-vs-sparse-retrieval"]);
const INFERENCE_SLUGS = new Set(["vllm-vs-ollama-vs-sglang", "mha-vs-mqa-vs-gqa-vs-mla", "mainstream-llms-matrix"]);
const FINETUNE_SLUGS = new Set(["rag-vs-finetuning", "lora-vs-qlora-vs-full", "pruning-vs-quantization-vs-distillation"]);
const SQL_SLUGS = new Set(["mysql-vs-postgresql", "redis-vs-db-persistence"]);

function defaultControls(): LabControls {
  return {
    topK: 3,
    retrievalMode: "candidate",
    queryRewrite: true,
    modelId: "qwen2.5-7b",
    fineTuneMethod: "candidate",
    rank: 16,
    datasetSize: 5000,
    batchSize: 2,
    sequenceLength: 2048,
    gpuId: "rtx4090",
    precision: "bf16",
    kvPrecision: "bf16",
    promptLength: 2048,
    outputLength: 512,
    sqlTable: "orders",
    sqlOperation: "count_by_department",
    expression: "128 + 256",
    failAttempts: 0,
    retryCount: 1,
  };
}

function defaultQuery(comparison: ComparisonRecord, index: number): string {
  const item = comparison.itemsJson[index];
  const label = getComparisonItemLabel(item, index);
  if (comparison.slug === "function-calling-vs-mcp" || comparison.slug === "skills-vs-tools") return "计算 128 + 256，并记录结果。";
  if (comparison.slug === "mysql-vs-postgresql") return "统计各部门的订单数量";
  if (comparison.slug === "redis-vs-db-persistence") return "查询需要保留的审计记录";
  if (comparison.slug === "rag-vs-finetuning") return index === 0 ? "检索当前退款政策，并附上相关依据。" : "规划一个领域模型的 LoRA 微调任务。";
  return `请围绕「${label}」说明与「${comparison.title}」相关的核心取舍。`;
}

function blankSide(comparison: ComparisonRecord, candidateIndex: number): SideState {
  return {
    candidateIndex,
    query: defaultQuery(comparison, candidateIndex),
    controls: defaultControls(),
    phase: "idle",
    activeNodeId: null,
    selectedNodeId: null,
    logs: [],
    workflowState: {},
    durationMs: 0,
    builtGraph: null,
  };
}

function safeConfig(item: ComparisonItem): Record<string, unknown> {
  return Object.fromEntries(Object.entries(item).filter(([, value]) => typeof value === "string" && value.trim()));
}

function getCandidateRoutingMode(comparison: ComparisonRecord, item: ComparisonItem, index: number): "dense" | "bm25" | "hybrid" {
  const label = getComparisonItemLabel(item, index).toLocaleLowerCase();
  if (comparison.slug === "dense-vs-sparse-retrieval" || comparison.slug === "bm25-vs-sparse-embedding") return index === 0 ? "dense" : "bm25";
  if (/bm25|sparse|lexical|词法|稀疏/.test(label)) return "bm25";
  if (/pgvector/.test(label)) return "dense";
  if (/hybrid|混合/.test(label)) return "hybrid";
  return "hybrid";
}

function getCandidateFineTuneMethod(item: ComparisonItem): "lora" | "qlora" | "full" {
  const label = String(item.name ?? "").toLocaleLowerCase();
  if (/qlora|nf4/.test(label)) return "qlora";
  if (/full|全量/.test(label)) return "full";
  return "lora";
}

function getCandidateModelId(item: ComparisonItem): string {
  const label = String(item.name ?? "").toLocaleLowerCase();
  if (label.includes("llama")) return label.includes("70b") || label.includes("3.3") ? "llama-3.3-70b" : "llama-3.1-8b";
  if (label.includes("qwen")) return "qwen2.5-7b";
  if (label.includes("gemma")) return "gemma-2-9b";
  if (label.includes("mistral")) return "mistral-7b-v0.3";
  return "qwen2.5-7b";
}

function getCandidateKVHeads(item: ComparisonItem, index: number): number {
  const name = String(item.name ?? "").toUpperCase();
  if (name.includes("MHA")) return 32;
  if (name.includes("MQA")) return 1;
  if (name.includes("GQA")) return 4;
  if (name.includes("MLA")) return 1;
  return [32, 1, 4, 1][index] ?? 4;
}

function node(id: string, nodeType: string, label: string, description: string, config: Record<string, unknown> = {}, column = 0, lane = 0): WfNode {
  return {
    id,
    type: "techLabNode",
    position: { x: 40 + column * 260, y: 45 + lane * 164 },
    data: { nodeType, label, description, config },
  };
}

function edge(id: string, source: string, target: string, label = ""): WfEdge {
  return { id, source, target, ...(label ? { label } : {}) };
}

function makeEvidenceNode(item: ComparisonItem, index: number, column: number, lane = 0): WfNode {
  return node("candidate-evidence", "comparison_evidence", "专题事实匹配", "在专题资料中匹配任务关键词，列出命中字段。", {
    candidateName: String(item.name ?? `方案 ${index + 1}`),
    facts: safeConfig(item),
  }, column, lane);
}

function buildLabGraph(comparison: ComparisonRecord, candidateIndex: number, controls: LabControls): BuiltGraph {
  const item = comparison.itemsJson[candidateIndex] ?? comparison.itemsJson[0];
  const candidateName = getComparisonItemLabel(item, candidateIndex);
  const start = node("start", "start", "任务输入", "读取共享任务，写入本侧的运行状态。", {}, 0);
  const candidateEvidence = makeEvidenceNode(item, candidateIndex, 4);
  const end = node("end", "end", "结果输出", "收集当前本地节点计算的状态与输出；不调用真实候选服务。", {}, 5);
  const retrievalMode = controls.retrievalMode === "candidate" ? getCandidateRoutingMode(comparison, item, candidateIndex) : controls.retrievalMode;
  const ragConfig = {
    topK: controls.topK,
    retrievalMode,
    chunkSize: 320,
    chunkOverlap: 40,
    enableQueryRewrite: controls.queryRewrite,
  };
  const fineTuneMethod = controls.fineTuneMethod === "candidate" ? getCandidateFineTuneMethod(item) : controls.fineTuneMethod;
  const methodForInference: Precision = controls.precision;
  const modelId = controls.modelId || getCandidateModelId(item);
  const notes: string[] = ["本地教学模拟：执行的是 AI Nexus 确定性本地节点，不是该候选的真实服务、外部 API、数据库或 GPU 作业。"];
  let nodes: WfNode[] = [start, candidateEvidence, end];
  let edges: WfEdge[] = [];

  const addLinear = (parts: WfNode[]) => {
    nodes = [start, ...parts, candidateEvidence, end];
    edges = nodes.slice(0, -1).map((current, index) => edge(`flow-${index}`, current.id, nodes[index + 1].id));
  };

  if (comparison.slug === "langchain-vs-langgraph-vs-dify") {
    if (candidateIndex === 0) {
      const rewrite = controls.queryRewrite ? [node("rewrite", "query_rewrite", "Query / Runnable", "LangChain 风格组件串联的教学切片；改写由本地词典扩展执行。", {}, 1)] : [];
      const rag = node("rag", "rag", "Retriever / RAG", "调用本地教学 RAG 引擎；向量与 BM25 分数是未校准的轻量特征。", ragConfig, 2);
      const llm = node("llm", "llm", "Model Runnable", "使用本地 extractive 教学输出；未调用 LLM 服务。", {}, 3);
      addLinear([...rewrite, rag, llm]);
      notes.push("LangChain 组件组合示意；本地只执行 Query Rewrite、RAG 教学引擎和 extractive 输出，不实例化 LangChain。 ");
    } else if (candidateIndex === 1) {
      const router = node("router", "router", "State Router", "从任务文本按公开的关键词规则选择 RAG 或本地计算分支；路由状态参与后续边选择。", { strategy: "本地关键词规则" }, 1);
      const rag = node("rag", "rag", "RAG Node", "LangGraph State Node 示意：在本地运行 RAG 检索，并将证据写入 State。", ragConfig, 2, 0);
      const tool = node("tool", "tool", "Tool Node", "另一条可执行分支：本地安全算术表达式计算器，不执行任意代码。", { expression: controls.expression }, 2, 1);
      const approval = node("approval", "human_approval", "Human Approval", "命中高风险关键词时暂停到本地 Checkpoint；通过后仅继续教学汇总，不执行真实副作用。", {}, 2, 2);
      const llm = node("llm", "llm", "Extractive Response", "本地教学输出汇总已产生的 State；未调用模型服务。", {}, 3);
      nodes = [start, router, rag, tool, approval, llm, candidateEvidence, end];
      edges = [edge("s-router", "start", "router"), edge("router-rag", "router", "rag", "rag"), edge("router-tool", "router", "tool", "tool"), edge("router-approval", "router", "approval", "approval"), edge("rag-llm", "rag", "llm"), edge("tool-llm", "tool", "llm"), edge("approval-llm", "approval", "llm", "approved"), edge("llm-evidence", "llm", "candidate-evidence"), edge("evidence-end", "candidate-evidence", "end")];
      notes.push("LangGraph State/conditional-edge 拓扑的本地示例；没有 Checkpointer、分布式并发或真正的 interrupt 服务。");
    } else {
      const rag = node("rag", "rag", "Knowledge / RAG Block", "Dify 画布式节点的本地切片；真实 Dify 平台未连接。", ragConfig, 1);
      const llm = node("llm", "llm", "LLM Block", "本地 extractive 教学节点替代在线模型调用。", {}, 2);
      addLinear([rag, llm]);
      notes.push("Dify 可视化编排外观的概念切片，不代表运行真实 Dify 后端。");
    }
  } else if (comparison.slug === "rag-vs-finetuning" && candidateIndex === 1 || FINETUNE_SLUGS.has(comparison.slug) && comparison.slug !== "rag-vs-finetuning") {
    const tune = node("finetune", "finetune_plan", "Fine-tune Resource Plan", "复用本地微调引擎估算显存、可训练参数与计划步数；不启动真实训练。", {
      modelId,
      method: fineTuneMethod,
      rank: controls.rank,
      alpha: controls.rank * 2,
      batchSize: controls.batchSize,
      seqLen: controls.sequenceLength,
      datasetSize: controls.datasetSize,
      epochs: 3,
      gradientAccumulationSteps: 8,
      gradientCheckpointing: true,
    }, 1);
    addLinear([tune]);
    notes.push("微调引擎只做结构/显存/训练计划估算；loss 曲线仍是教学模拟，不会提交 GPU 训练。");
  } else if (INFERENCE_SLUGS.has(comparison.slug)) {
    const inferenceIndex = comparison.slug === "mha-vs-mqa-vs-gqa-vs-mla" ? candidateIndex : 0;
    const isMla = comparison.slug === "mha-vs-mqa-vs-gqa-vs-mla" && /MLA/i.test(candidateName);
    const estimate = node("inference", "inference_estimate", "KV / VRAM / Latency Estimate", "复用本地推理估算器计算权重/KV Cache/显存与 roofline 粗估；非真实硬件 Benchmark。", {
      modelId,
      gpuId: controls.gpuId,
      gpuCount: 1,
      precision: methodForInference,
      kvPrecision: controls.kvPrecision,
      promptLen: controls.promptLength,
      outputLen: controls.outputLength,
      batchSize: controls.batchSize,
      blockSize: 16,
      ...(comparison.slug === "mha-vs-mqa-vs-gqa-vs-mla" ? { numLayers: 32, numHeads: 32, numKvHeads: getCandidateKVHeads(item, inferenceIndex), headDim: 128 } : {}),
    }, 1);
    addLinear([estimate]);
    notes.push("显存/时延为本地模型结构与简化 Roofline 公式估算；不表示该候选引擎的实测性能或外部服务调用。 ");
    if (isMla) notes.push("MLA 节点以单 KV 头作为内存敏感性代理，不是 DeepSeek MLA latent cache 的精确公式。");
    if (comparison.slug === "mainstream-llms-matrix") notes.push("模型规格下拉框是可用的本地估算样例，未将 DeepSeek 等所有专题候选规格一一映射为可用模型。");
  } else if (RAG_SLUGS.has(comparison.slug)) {
    const rewrite = controls.queryRewrite ? [node("rewrite", "query_rewrite", "Query Rewrite", "本地缩写词典扩展；query 字段会传给真实的本地 RAG 流程。", {}, 1)] : [];
    const rag = node("rag", "rag", "Local Retrieval Pipeline", "真实运行本地切片/检索/融合教学引擎；底层不是所选厂商数据库或生产 Embedding。", ragConfig, 2);
    const llm = node("llm", "llm", "Extractive Answer", "从本地检索上下文生成透明标注的抽取式教学输出。", {}, 3);
    addLinear([...rewrite, rag, llm]);
    notes.push(`本地检索配置：${retrievalMode.toUpperCase()}；不仿真 ${candidateName} 的专有索引、服务部署或生产延迟。`);
    if (comparison.slug === "hnsw-vs-ivf") notes.push("本地哈希向量检索并未实现 HNSW 图遍历或 IVF 聚类索引；它用于展示检索输入/输出链路，不是索引性能对比。 ");
    if (comparison.slug === "bm25-vs-sparse-embedding" && /sparse embedding/i.test(candidateName)) notes.push("本地 BM25 路径只是词法基线代理，不运行 SPLADE/BGE-M3 神经稀疏编码器。");
    if (comparison.slug === "milvus-vs-qdrant-vs-pgvector") notes.push("节点复用本地 RAG 教学检索；没有连接 Milvus、Qdrant 或 PostgreSQL。");
  } else if (comparison.slug === "function-calling-vs-mcp") {
    const calculator = node("tool", "tool", "执行同一算式", "两侧都用内置计算器求值，结果取决于输入的算式。", { expression: controls.expression }, 2);
    if (candidateIndex === 0) {
      const agent = node("agent", "agent", "应用直接调用函数", "本地模板模拟工具选择。应用将算式传给已绑定的 calculator 函数。", {}, 1);
      addLinear([agent, calculator]);
    } else {
      const mcp = node("mcp", "mcp", "通过 MCP 查找工具", "读取模拟的 tools/list 响应，查看服务端提供的 calculator 工具。下一步用本地计算代替远程调用。", {
        server: "calculator-demo", tool: "tools/list", fixtureData: [{ name: "calculator", inputSchema: { type: "object", properties: { expression: { type: "string" } }, required: ["expression"] } }],
      }, 1);
      addLinear([mcp, calculator]);
    }
    notes.push("工具选择与发现使用本地示例，计算器实际求值。未连接模型或 MCP 服务。");
  } else if (comparison.slug === "skills-vs-tools") {
    if (candidateIndex === 0) {
      const agent = node("agent", "agent", "Task Orchestrator", "输出公开的本地操作计划，不进行隐藏推理。", {}, 1);
      const tool = node("tool", "tool", "Typed Tool / Calculator", "将编辑过的表达式交给安全本地解析器。", { expression: controls.expression }, 2);
      addLinear([agent, tool]);
    } else {
      const skills = node("skills", "skills", "Skill / SOP", "读取配置中的公开示例 SOP 文本，并将其写入 State。", { skillName: "comparison-demo-sop", skillText: "先核对任务目标与约束，再调用已授权工具；执行副作用前检查权限与回滚条件。" }, 1);
      const agent = node("agent", "agent", "Use SOP", "汇总本地任务和 Skill 元数据，不调用远程模型。", {}, 2);
      addLinear([skills, agent]);
    }
    notes.push("Skill 文本与 Tool 计算是本地教学夹具，不连接生产接口或执行真实外部操作。");
  } else if (SQL_SLUGS.has(comparison.slug)) {
    if (comparison.slug === "redis-vs-db-persistence" && candidateIndex === 0) {
      const memory = node("memory", "memory", "Volatile State Snapshot", "读取当前执行 State 的 Memory 字段示例；未运行 Redis 或持久化。", {}, 1);
      addLinear([memory]);
      notes.push("此节点只展示 State 中已有 Memory 字段，不是真实 Redis 容量/延迟/持久性测试。");
    } else {
      const sql = node("sql", "sql", "Read-only SQL Fixture", "执行本地内存数据上的只读教学聚合，不连接 MySQL/PostgreSQL。", { table: controls.sqlTable, operation: controls.sqlOperation }, 1);
      addLinear([sql]);
      notes.push("SQL 节点只跑本地 Fixture，不能用其结果推断 MySQL/PostgreSQL 的性能或功能差异。 ");
    }
  } else if (comparison.slug === "single-agent-vs-multi-agent" || comparison.slug === "chain-vs-workflow-vs-agent") {
    if (candidateIndex === 0) {
      const rewrite = node("rewrite", "query_rewrite", "Fixed Chain Step", "固定順序流程中的本地词典扩展节点。", {}, 1);
      const llm = node("llm", "llm", "Local Extractive Step", "使用本地上下文生成抽取式教学输出。", {}, 2);
      addLinear([rewrite, llm]);
    } else if (candidateIndex === 1) {
      const router = node("router", "router", "Workflow Router", "依据公开关键词规则决定后继分支。", {}, 1);
      const rag = node("rag", "rag", "Evidence Branch", "读取本地教学知识文档。", ragConfig, 2, 0);
      const fixture = node("mcp", "mcp", "Tool Fixture Branch", "读取本地工单样例。", { server: "workflow-fixture", tool: "list_tickets" }, 2, 1);
      const llm = node("llm", "llm", "Converge / Summary", "按队列顺序运行的本地汇总节点。", {}, 3);
      nodes = [start, router, rag, fixture, llm, candidateEvidence, end];
      edges = [edge("s-router", "start", "router"), edge("router-rag", "router", "rag", "rag"), edge("router-tool", "router", "fixture", "tool"), edge("rag-llm", "rag", "llm"), edge("fixture-llm", "fixture", "llm"), edge("llm-evidence", "llm", "candidate-evidence"), edge("evidence-end", "candidate-evidence", "end")];
      notes.push("本地工作流顺序调度，不是并行执行服务。");
    } else {
      const agent = node("agent", "agent", "Local Agent Orchestrator", "执行公开计划模板，不由模型动态选步骤。", {}, 1);
      const fixture = node("mcp", "mcp", "Read-only Tool Fixture", "读取本地示例工具记录。", { server: "agent-fixture", tool: "list_tickets" }, 2);
      addLinear([agent, fixture]);
    }
  } else if (comparison.slug === "pruning-vs-quantization-vs-distillation") {
    const isQuantization = /量化|quant/i.test(candidateName);
    if (isQuantization) {
      const estimate = node("inference", "inference_estimate", "Quantized VRAM Estimate", "只计算选定精度的权重/KV/总显存近似。", { modelId, gpuId: controls.gpuId, gpuCount: 1, precision: controls.precision === "bf16" ? "int4" : controls.precision, kvPrecision: controls.kvPrecision, promptLen: controls.promptLength, outputLen: controls.outputLength, batchSize: controls.batchSize, blockSize: 16 }, 1);
      addLinear([estimate]);
      notes.push("仅作量化精度显存估算，未实施剪枝、量化校准或蒸馏，也不预测质量变化。 ");
    } else {
      const planMethod = controls.fineTuneMethod === "candidate" ? getCandidateFineTuneMethod(item) : controls.fineTuneMethod;
      const tune = node("finetune", "finetune_plan", "Training Resource Plan", "复用微调计划计算器显示近似训练资源；不训练学生模型或剪枝模型。", { modelId, method: planMethod, rank: controls.rank, alpha: controls.rank * 2, batchSize: controls.batchSize, seqLen: controls.sequenceLength, datasetSize: controls.datasetSize, epochs: 3, gradientAccumulationSteps: 8, gradientCheckpointing: true }, 1);
      addLinear([tune]);
      notes.push("微调计划是训练资源代理，不模拟剪枝恢复训练或蒸馏的实际效果。");
    }
  } else {
    const evidence = node("inspect", "comparison_evidence", "Candidate Fact Matcher", "对用户输入与本专题该候选已有字段执行本地词面匹配，并展示命中的证据字段。", { candidateName, facts: safeConfig(item) }, 1);
    const agent = node("agent", "agent", "Local Teaching Orchestrator", "生成固定的公开操作计划；不调用外部 Agent 或候选产品。", {}, 2);
    addLinear([evidence, agent]);
    notes.push("该专题没有对应的真实服务端点；运行图只演示可复现的本地字段匹配和状态流转，不伪造服务性能结果。 ");
  }

  // For all non-branch templates, the evidence node is in the linear path. Keep a stable input/output description for the canvas.
  return { nodes, edges, note: notes.join(" ").trim(), inputLabel: "独立任务输入", outputLabel: "本地节点输出" };
}

function getNodeLog(logs: WfLogEntry[], nodeId: string): WfLogEntry | undefined {
  return [...logs].reverse().find((log) => log.nodeId === nodeId);
}

function phaseFromResult(result: WfExecutionResult): LabPhase {
  if (result.status === "waiting_approval") return "waiting_approval";
  if (result.status === "failed" || result.status === "rejected") return "failed";
  if (result.status === "cancelled") return "cancelled";
  if (result.status === "completed") return "completed";
  return "running";
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

function statusLabel(phase: LabPhase): string {
  switch (phase) {
    case "running": return "执行中";
    case "paused": return "已暂停";
    case "step-pending": return "等待单步执行";
    case "completed": return "已完成";
    case "failed": return "失败";
    case "waiting_approval": return "等待人工审批";
    case "cancelled": return "已重置";
    default: return "待运行";
  }
}

function statusColor(phase: LabPhase): string {
  if (phase === "completed") return "var(--success)";
  if (phase === "running" || phase === "step-pending") return "var(--accent)";
  if (phase === "failed" || phase === "waiting_approval") return "var(--danger)";
  if (phase === "paused") return "var(--warning)";
  return "var(--text-muted)";
}


function PrincipleComparison({ comparison, sides }: { comparison: ComparisonRecord; sides: Record<SideId, SideState> }) {
  const toolTopic = comparison.slug === "function-calling-vs-mcp";
  const same = sides.A.candidateIndex === sides.B.candidateIndex;
  const candidates = SIDE_IDS.map(id => {
    const index = sides[id].candidateIndex;
    const item = comparison.itemsJson[index] ?? comparison.itemsJson[0];
    const field = (key: string) => typeof item[key] === "string" ? item[key] : "";
    const example = index === 0
      ? ["模型决定调用哪个工具、传什么参数。应用收到调用请求后负责执行。", "模型提出调用 calculator，参数是算式。此时还没有计算结果。", "应用直接绑定内部函数，或把调用交给 MCP 客户端。"]
      : ["应用通过统一协议发现、调用服务端提供的工具，并接收结果。", "客户端发现 calculator 工具，随后把算式发给服务端执行并接收结果。", "多个应用需要复用同一套工具时，统一维护服务端接口。"];
    return { id, name: getComparisonItemLabel(item, index), badge: field("badge"),
      values: toolTopic ? example : [field("positioning"), field("principle"), field("suitable"), field("unsuitable")] };
  });
  const labels = toolTopic ? ["各自负责什么", "同一任务 · 计算算式", "怎样接入"] : ["解决什么问题", "如何实现", "适合什么场景", "何时要谨慎"];
  return <section className="nx-card mb-5 overflow-hidden" aria-label="原理差异">
    <header className="border-b bg-[var(--bg-region)] p-4 sm:px-5">
      <h3 className="text-lg font-semibold">{same ? "两侧选中了同一方案，请切换其中一侧" : toolTopic ? "模型提出调用，MCP 负责连接工具" : comparison.title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">{toolTopic ? "两者可以配合使用。以计算器为例，模型生成调用请求，应用可以直接执行函数，也可以通过 MCP 对接工具服务。" : comparison.summary}</p>
    </header>
    <div className="grid grid-cols-2 divide-x bg-[var(--bg-surface)] md:grid-cols-[9rem_1fr_1fr]">
      <div className="hidden md:block" />
      {candidates.map(c => <div key={c.id} className="min-w-0 p-3 sm:px-5">
        <div className="text-xs font-semibold text-[var(--text-muted)]">方案 {c.id} · {c.badge || c.name}</div>
        <div className="mt-1 break-words text-sm font-semibold sm:text-base">{c.name}</div>
      </div>)}
    </div>
    {labels.map((label,i) => {
      const shared = candidates[0].values[i] === candidates[1].values[i];
      return <div key={label} className="grid grid-cols-2 border-t text-sm leading-relaxed md:grid-cols-[9rem_1fr_1fr]">
        <div className="col-span-2 bg-[var(--bg-region)] px-3 py-2 font-medium md:col-span-1 md:p-4">{label}</div>
        {candidates.slice(0,shared ? 1 : 2).map(c => <p key={c.id} className={`min-w-0 border-l p-3 [overflow-wrap:anywhere] sm:px-5 sm:text-[15px] ${shared ? "col-span-2 text-[var(--text-secondary)]" : ""}`}>
          {shared && c.values[i] && <strong>共同点 · </strong>}{c.values[i] || "专题暂未提供"}
        </p>)}
      </div>;
    })}
  </section>;
}
const flowNodeTypes = { techLabNode: TechLabFlowNode };

function TechLabFlowNode({ data, selected }: NodeProps<Node<FlowNodeData>>) {
  const badgeColor = data.status === "completed" ? "var(--success)" : data.status === "running" ? "var(--accent)" : data.status === "failed" ? "var(--danger)" : data.status === "skipped" ? "var(--text-muted)" : data.status === "waiting_approval" ? "var(--warning)" : "var(--border-strong)";
  return (
    <div className="w-[204px] rounded-lg border bg-[var(--bg-surface)] px-3 py-2.5 shadow-sm" style={{ borderColor: selected ? "var(--accent)" : badgeColor, boxShadow: data.status === "running" ? "0 0 0 2px color-mix(in srgb, var(--accent) 25%, transparent)" : undefined }}>
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-[var(--accent)]" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="break-words text-sm font-semibold leading-5 text-[var(--text-primary)]">{data.label}</div><div className="mt-0.5 font-mono text-xs uppercase tracking-wide text-[var(--text-muted)]">{data.nodeType}</div></div>
        <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: badgeColor }} />
      </div>
      <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-[var(--text-secondary)]">{data.description}</p>
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-[var(--accent)]" />
    </div>
  );
}

function isCandidateSpecificFineTune(slug: string, index: number, item: ComparisonItem): boolean {
  if (slug === "rag-vs-finetuning") return index === 1;
  if (slug === "pruning-vs-quantization-vs-distillation") return !/量化|quant/i.test(String(item.name ?? ""));
  return slug === "lora-vs-qlora-vs-full";
}
function needsRagControls(slug: string, index: number): boolean {
  return RAG_SLUGS.has(slug) || (slug === "langchain-vs-langgraph-vs-dify" && index !== 2) || (slug === "chain-vs-workflow-vs-agent" && index === 1);
}

function MiniSelect({ label, value, onChange, options, disabled = false }: { label: string; value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean }) {
  return <label className="grid min-w-0 gap-1 text-sm text-[var(--text-muted)]"><span>{label}</span><select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="min-h-10 min-w-0 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50">{options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
}

function NumberControl({ label, value, min, max, step, unit, onChange, disabled = false }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (value: number) => void; disabled?: boolean }) {
  return <label className="grid gap-1 text-sm text-[var(--text-muted)]"><span>{label}</span><div className="flex items-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2"><input type="number" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => onChange(Math.max(min, Math.min(max, Number(event.target.value) || min)))} className="min-h-8 w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] outline-none disabled:opacity-50"/><span className="pl-1 text-sm">{unit}</span></div></label>;
}

function prettyJson(value: unknown): string {
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function formatDuration(value: number): string {
  return value < 1 ? `${value.toFixed(3)} ms` : `${value.toFixed(1)} ms`;
}

function executionModeLabel(mode?: WfLogEntry["executionMode"]): string {
  if (mode === "local_fixture") return "本地示例";
  if (mode === "extractive_teaching") return "抽取式教学输出";
  if (mode === "unconfigured") return "未配置 / 跳过";
  return "本地计算";
}

export function TechnologyDecisionLab({ comparison, initialCandidates, onCandidatesChange, active = true }: TechnologyDecisionLabProps) {
  const firstCandidates: [number, number] = initialCandidates ?? [0, Math.min(1, Math.max(0, comparison.itemsJson.length - 1))];
  const experimentSupport = getComparisonExperimentSupport(comparison);
  const [sides, setSides] = useState<Record<SideId, SideState>>(() => ({ A: blankSide(comparison, firstCandidates[0]), B: blankSide(comparison, firstCandidates[1]) }));
  const [sharedQuery, setSharedQuery] = useState(() => defaultQuery(comparison, firstCandidates[0]));
  const [sharedControls, setSharedControls] = useState<LabControls>(() => defaultControls());
  const [inspectorSide, setInspectorSide] = useState<SideId>("A");
  const runtimesRef = useRef<Record<SideId, Runtime>>({
    A: { stepper: null, paused: false, running: false, runId: 0, activeNodeId: null },
    B: { stepper: null, paused: false, running: false, runId: 0, activeNodeId: null },
  });
  const [approvalChoice, setApprovalChoice] = useState<Record<SideId, "approved" | "rejected">>({ A: "approved", B: "approved" });

  useEffect(() => () => { for (const side of SIDE_IDS) runtimesRef.current[side].stepper?.stop(); }, []);

  const patchSide = useCallback((sideId: SideId, patch: Partial<SideState>) => {
    setSides((current) => ({ ...current, [sideId]: { ...current[sideId], ...patch } }));
  }, []);

  const patchRuntime = useCallback((sideId: SideId, patch: Partial<Runtime>) => {
    const current = runtimesRef.current;
    const updated = { ...current[sideId], ...patch };
    runtimesRef.current = { ...current, [sideId]: updated };
    return updated;
  }, []);

  const createSession = useCallback((sideId: SideId) => {
    const current = sides[sideId];
    const graph = buildLabGraph(comparison, current.candidateIndex, sharedControls);
    const query = comparison.slug === "function-calling-vs-mcp" ? "计算 " + sharedControls.expression : sharedQuery;
    const stepper = createWorkflowStepper(graph.nodes, graph.edges, { query, originalQuery: query, memory: { source: "comparison-lab-local-state", records: ["session-start"] } });
    const runtime = runtimesRef.current[sideId];
    runtime.stepper?.stop();
    const updatedRuntime = patchRuntime(sideId, { stepper, paused: false, running: false, activeNodeId: null, runId: runtime.runId + 1 });
    patchSide(sideId, { phase: "idle", activeNodeId: null, selectedNodeId: graph.nodes[0]?.id ?? null, logs: [], workflowState: {}, durationMs: 0, builtGraph: graph });
    return { runtime: updatedRuntime, graph, stepper, runId: updatedRuntime.runId };
  }, [comparison, patchRuntime, patchSide, sharedControls, sharedQuery, sides]);

  const setResultState = useCallback((sideId: SideId, result: WfExecutionResult, phase = phaseFromResult(result)) => {
    patchSide(sideId, { phase, logs: result.logs, workflowState: result.state, durationMs: result.durationMs, activeNodeId: runtimesRef.current[sideId].activeNodeId });
  }, [patchSide]);

  const pump = useCallback(async (sideId: SideId) => {
    const initial = runtimesRef.current[sideId];
    if (!initial.stepper || initial.running) return;
    const runId = initial.runId;
    patchRuntime(sideId, { paused: false, running: true });
    patchSide(sideId, { phase: "running" });

    try {
      while (true) {
        const runtime = runtimesRef.current[sideId];
        if (runtime.runId !== runId || !runtime.stepper || runtime.paused) break;
        if (runtime.activeNodeId) {
          await nextPaint();
          const current = runtimesRef.current[sideId];
          if (current.paused || current.runId !== runId || !current.stepper) break;
          const completed = current.stepper.completeCurrent();
          patchRuntime(sideId, { activeNodeId: null });
          if (completed && completed.phase !== "started") {
            const result = current.stepper.getResult();
            setResultState(sideId, result, completed.phase === "failed" ? "failed" : completed.phase === "waiting_approval" ? "waiting_approval" : undefined);
          }
          const result = current.stepper.getResult();
          if (result.status === "failed" || result.status === "waiting_approval" || result.status === "rejected" || result.status === "cancelled") break;
          if (result.status === "completed") { setResultState(sideId, result, "completed"); break; }
          await nextPaint();
          continue;
        }
        const next = runtime.stepper.startNext();
        if (!next) {
          setResultState(sideId, runtime.stepper.getResult());
          break;
        }
        if (next.phase === "started") {
          patchRuntime(sideId, { activeNodeId: next.node.id });
          patchSide(sideId, { activeNodeId: next.node.id, selectedNodeId: next.node.id, workflowState: next.state, phase: "running" });
        } else {
          patchRuntime(sideId, { activeNodeId: null });
          patchSide(sideId, { selectedNodeId: next.log.nodeId });
          setResultState(sideId, runtime.stepper.getResult(), next.phase === "waiting_approval" ? "waiting_approval" : next.phase === "failed" ? "failed" : "running");
          if (next.phase === "waiting_approval" || next.phase === "failed") break;
        }
        await nextPaint();
      }
    } finally {
      const current = runtimesRef.current[sideId];
      if (current.runId === runId) {
        patchRuntime(sideId, { running: false });
        const result = current.stepper?.getResult();
        if (current.paused) patchSide(sideId, { phase: "paused", activeNodeId: current.activeNodeId, ...(result ? { logs: result.logs, workflowState: result.state, durationMs: result.durationMs } : {}) });
        else if (result && result.status !== "running") setResultState(sideId, result);
      }
    }
  }, [patchRuntime, patchSide, setResultState]);

  const start = useCallback((sideId: SideId) => {
    const runtime = runtimesRef.current[sideId];
    if (!runtime.stepper || ["completed", "failed", "cancelled", "waiting_approval"].includes(sides[sideId].phase)) createSession(sideId);
    void pump(sideId);
  }, [createSession, pump, sides]);

  const pause = (sideId: SideId) => {
    const runtime = runtimesRef.current[sideId];
    if (!runtime.running) return;
    patchRuntime(sideId, { paused: true });
  };

  const step = useCallback((sideId: SideId) => {
    let runtime = runtimesRef.current[sideId];
    if (runtime.running) return;
    if (!runtime.stepper || ["completed", "failed", "cancelled"].includes(sides[sideId].phase)) {
      createSession(sideId);
      runtime = runtimesRef.current[sideId];
    }
    runtime = patchRuntime(sideId, { paused: true });
    const stepper = runtime.stepper;
    if (!stepper) return;
    if (runtime.activeNodeId) {
      const completed = stepper.completeCurrent();
      patchRuntime(sideId, { activeNodeId: null });
      if (completed && completed.phase !== "started") {
        const result = stepper.getResult();
        const phase = completed.phase === "failed" ? "failed" : completed.phase === "waiting_approval" ? "waiting_approval" : phaseFromResult(result) === "completed" ? "completed" : "paused";
        patchSide(sideId, { activeNodeId: null, logs: result.logs, workflowState: result.state, durationMs: result.durationMs, phase });
        return;
      }
      const result = stepper.getResult();
      patchSide(sideId, { activeNodeId: null, logs: result.logs, workflowState: result.state, durationMs: result.durationMs, phase: result.status === "completed" ? "completed" : "paused" });
      return;
    }
    const next = stepper.startNext();
    if (!next) {
      const result = stepper.getResult();
      patchSide(sideId, { phase: phaseFromResult(result), logs: result.logs, workflowState: result.state, durationMs: result.durationMs, activeNodeId: null });
      return;
    }
    if (next.phase === "started") {
      patchRuntime(sideId, { activeNodeId: next.node.id });
      patchSide(sideId, { phase: "step-pending", activeNodeId: next.node.id, selectedNodeId: next.node.id, workflowState: next.state });
    } else {
      const result = stepper.getResult();
      patchSide(sideId, { phase: next.phase === "waiting_approval" ? "waiting_approval" : "failed", logs: result.logs, workflowState: result.state, durationMs: result.durationMs, activeNodeId: null, selectedNodeId: next.log.nodeId });
    }
  }, [createSession, patchRuntime, patchSide, sides]);

  const reset = useCallback((sideId: SideId, restoreDefaults = false) => {
    const runtime = runtimesRef.current[sideId];
    runtime.stepper?.stop();
    patchRuntime(sideId, { stepper: null, runId: runtime.runId + 1, running: false, paused: false, activeNodeId: null });
    if (restoreDefaults) {
      patchSide(sideId, { ...blankSide(comparison, sides[sideId].candidateIndex), controls: defaultControls() });
    } else {
      patchSide(sideId, { phase: "idle", activeNodeId: null, selectedNodeId: null, logs: [], workflowState: {}, durationMs: 0, builtGraph: null });
    }
  }, [comparison, patchRuntime, patchSide, sides]);

  const rerun = useCallback(async (sideId: SideId) => {
    reset(sideId, false);
    // Let React commit the cleared panel before the new deterministic session starts.
    await nextPaint();
    const current = sides[sideId];
    const graph = buildLabGraph(comparison, current.candidateIndex, sharedControls);
    const stepper = createWorkflowStepper(graph.nodes, graph.edges, { query: sharedQuery, originalQuery: sharedQuery, memory: { source: "comparison-lab-local-state", records: ["session-start"] } });
    patchRuntime(sideId, { stepper, paused: false, running: false, activeNodeId: null });
    patchSide(sideId, { phase: "idle", activeNodeId: null, selectedNodeId: graph.nodes[0]?.id ?? null, logs: [], workflowState: {}, durationMs: 0, builtGraph: graph });
    await pump(sideId);
  }, [comparison, patchRuntime, patchSide, pump, reset, sharedControls, sharedQuery, sides]);

  const approve = useCallback((sideId: SideId) => {
    const runtime = runtimesRef.current[sideId];
    const result = runtime.stepper?.getResult();
    const graph = sides[sideId].builtGraph;
    if (!result?.pendingApprovalNode || !graph) return;
    const resume: WorkflowResume = {
      state: result.state,
      logs: result.logs,
      approvalNodeId: result.pendingApprovalNode,
      decision: approvalChoice[sideId],
      comment: "Comparison lab local teaching checkpoint",
    };
    const stepper = createWorkflowStepper(graph.nodes, graph.edges, {}, resume);
    const resumedRuntime = patchRuntime(sideId, { runId: runtime.runId + 1, stepper, paused: false, running: false, activeNodeId: null });
    const resumedResult = resumedRuntime.stepper!.getResult();
    patchSide(sideId, { phase: "idle", activeNodeId: null, logs: resumedResult.logs, workflowState: resumedResult.state });
    void pump(sideId);
  }, [approvalChoice, patchRuntime, patchSide, pump, sides]);

  const updateCandidate = (sideId: SideId, candidateIndex: number) => {
    reset(sideId, false);
    patchSide(sideId, { candidateIndex, query: sharedQuery, controls: sharedControls, builtGraph: null, selectedNodeId: null });
    const next: [number, number] = [sides.A.candidateIndex, sides.B.candidateIndex];
    next[sideId === "A" ? 0 : 1] = candidateIndex;
    onCandidatesChange?.(next);
  };

  const updateQuery = (query: string) => {
    reset("A", false);
    reset("B", false);
    setSharedQuery(query);
    setSides((current) => ({ A: { ...current.A, query, builtGraph: null }, B: { ...current.B, query, builtGraph: null } }));
  };
  const updateControl = <K extends keyof LabControls>(key: K, value: LabControls[K]) => {
    reset("A", false);
    reset("B", false);
    const controls = { ...sharedControls, [key]: value };
    setSharedControls(controls);
    setSides((current) => ({ A: { ...current.A, controls, builtGraph: null }, B: { ...current.B, controls, builtGraph: null } }));
  };

  useEffect(() => {
    if (!initialCandidates) return;
    let changed = false;
    for (const sideId of SIDE_IDS) {
      const candidateIndex = initialCandidates[sideId === "A" ? 0 : 1];
      if (sides[sideId].candidateIndex === candidateIndex) continue;
      changed = true;
      const runtime = runtimesRef.current[sideId];
      runtime.stepper?.stop();
      runtimesRef.current = { ...runtimesRef.current, [sideId]: { ...runtime, stepper: null, runId: runtime.runId + 1, running: false, paused: false, activeNodeId: null } };
    }
    if (changed) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync the controlled shared candidate pair and invalidate side-specific results
      setSides((current) => ({
        A: current.A.candidateIndex === initialCandidates[0] ? current.A : { ...current.A, ...blankSide(comparison, initialCandidates[0]), query: sharedQuery, controls: sharedControls },
        B: current.B.candidateIndex === initialCandidates[1] ? current.B : { ...current.B, ...blankSide(comparison, initialCandidates[1]), query: sharedQuery, controls: sharedControls },
      }));
    }
  }, [comparison, initialCandidates, sharedControls, sharedQuery, sides]);

  useEffect(() => {
    if (active) return;
    for (const sideId of SIDE_IDS) {
      const runtime = runtimesRef.current[sideId];
      if (runtime.running) patchRuntime(sideId, { paused: true });
    }
  }, [active, patchRuntime]);

  const differences = <PrincipleComparison comparison={comparison} sides={sides} />;
  if (experimentSupport.level === "unsupported") {
    return <section id="principle-visualization" className="min-w-0" aria-labelledby="lab-heading"><div className="mb-4"><div className="text-sm font-semibold uppercase tracking-[0.15em] text-[var(--accent-text)]">02 / EXPERIMENT SUPPORT</div><h2 id="lab-heading" className="mt-1 flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"><Waypoints className="h-4 w-4" />原理对比实验</h2></div>{differences}<div className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-4 sm:p-5"><div className="flex items-start gap-3"><Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]"/><div><h3 className="text-sm font-semibold text-[var(--text-primary)]">本专题暂无对应的可执行 A/B 实验</h3><p className="mt-2 max-w-3xl text-sm leading-5 text-[var(--text-secondary)]">{experimentSupport.summary} 可在能力矩阵核对专题数据，在工程实践查看现有知识 / 项目关联；真实服务的功能和性能需要接入相应环境后验证。</p><p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">当前未支持：{comparison.title} · 未生成运行日志、时延或候选评分。</p></div></div></div></section>;
  }

  const inputsDisabled = SIDE_IDS.some((sideId) => ["running", "step-pending", "paused"].includes(sides[sideId].phase));
  const selectedSide = sides[inspectorSide];
  const graphs = {
    A: sides.A.builtGraph ?? buildLabGraph(comparison, sides.A.candidateIndex, sharedControls),
    B: sides.B.builtGraph ?? buildLabGraph(comparison, sides.B.candidateIndex, sharedControls),
  };
  const selectedGraph = graphs[inspectorSide];
  const aligned = graphs.A.nodes.length === graphs.B.nodes.length;
  const resultA = getNodeLog(sides.A.logs, "tool");
  const resultB = getNodeLog(sides.B.logs, "tool");
  const selectedNode = selectedGraph.nodes.find((entry) => entry.id === selectedSide.selectedNodeId) ?? selectedGraph.nodes[0];
  const selectedLog = selectedNode ? getNodeLog(selectedSide.logs, selectedNode.id) : undefined;
  const outputEntries = Object.entries(selectedSide.workflowState).filter(([key]) => !["originalQuery", "memory"].includes(key)).slice(-8);

  const runBoth = () => { start("A"); start("B"); };
  const pauseBoth = () => { pause("A"); pause("B"); };
  const stepBoth = () => { step("A"); step("B"); };
  const rerunBoth = () => { void rerun("A"); void rerun("B"); };
  const resetBoth = () => { reset("A", false); reset("B", false); };

  return (
    <section id="principle-visualization" className="min-w-0" aria-labelledby="lab-heading">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <h2 id="lab-heading" className="text-xl font-semibold">原理对比</h2>
        <div className="inline-flex items-center gap-2 rounded-md border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-2 text-sm font-semibold text-[var(--warning)]"><Info className="h-3.5 w-3.5" />{experimentSupport.level === "local" ? "本地节点执行" : "有限教学模拟"} · 非生产基准</div>
      </div>
      {differences}
      {experimentSupport.level === "limited" && <p className="rounded-md border border-[var(--warning)]/25 bg-[var(--warning-soft)] px-3 py-2 text-xs leading-5 text-[var(--text-secondary)]">实验边界：{experimentSupport.summary}</p>}
      <p className="my-3 text-sm leading-relaxed text-[var(--text-secondary)]">{comparison.slug === "function-calling-vs-mcp" ? "试着修改算式，再点「并行运行 A + B」。重点看第 2 步如何找到工具，以及第 3 步为什么得到相同的计算结果。" : "选择两种方案并运行，查看各自实际经过的步骤和输出。点击步骤可查看运行记录。"}</p>





      <section className="mt-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]" aria-label="共享实验控制台">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] px-3 py-3 sm:px-4">
          <h3 className="text-base font-semibold">本地演示 · 输入与参数</h3>
          <span className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-muted)]">{inputsDisabled ? "执行中：输入已锁定" : "输入更新后需重新运行"}</span>
        </div>
        <div className="grid min-w-0 gap-3 p-4">
          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            {SIDE_IDS.map((sideId) => <MiniSelect key={sideId} label={`方案 ${sideId} · 候选`} value={String(sides[sideId].candidateIndex)} onChange={(value) => updateCandidate(sideId, Number(value))} options={comparison.itemsJson.map((candidate, index) => ({ value: String(index), label: getComparisonItemLabel(candidate, index) }))} disabled={inputsDisabled} />)}
            {comparison.slug === "function-calling-vs-mcp" ? (
              <label className="grid min-w-0 gap-1 text-sm sm:col-span-2">两侧共用算式<input value={sharedControls.expression} disabled={inputsDisabled} onChange={event => updateControl("expression", event.target.value)} className="min-h-10 min-w-0 rounded-md border bg-[var(--bg-canvas)] px-3 font-mono" /></label>
            ) : <label className="grid gap-1 text-sm text-[var(--text-muted)] sm:col-span-2"><span>共享任务 / 查询</span><textarea value={sharedQuery} disabled={inputsDisabled} onChange={(event) => updateQuery(event.target.value)} rows={3} className="min-h-[84px] w-full resize-y rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-sm leading-5 text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] disabled:opacity-50" placeholder="输入 A/B 相同的任务场景…" /></label>}
          </div>
          {comparison.slug !== "function-calling-vs-mcp" && <details className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2.5">
            <summary className="cursor-pointer text-sm font-semibold text-[var(--text-primary)]">展开实验参数<span className="ml-2 font-normal text-xs text-[var(--text-muted)]">仅显示本专题实验实际支持的字段</span></summary>
            <div className="mt-3 border-t border-[var(--border-default)] pt-3"><CandidateControls comparison={comparison} candidateIndexes={[sides.A.candidateIndex, sides.B.candidateIndex]} controls={sharedControls} updateControl={updateControl} disabled={inputsDisabled} /></div>
          </details>}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-3 py-3 sm:px-4">
          <button type="button" onClick={() => start("A")} disabled={sides.A.phase === "running" || sides.A.phase === "step-pending" || sides.A.phase === "waiting_approval"} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><CirclePlay className="h-3.5 w-3.5" />运行 A</button>
          <button type="button" onClick={() => start("B")} disabled={sides.B.phase === "running" || sides.B.phase === "step-pending" || sides.B.phase === "waiting_approval"} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><CirclePlay className="h-3.5 w-3.5" />运行 B</button>
          <button type="button" onClick={runBoth} disabled={SIDE_IDS.every((sideId) => sides[sideId].phase === "running")} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-sm font-semibold text-[var(--accent-foreground)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"><Waypoints className="h-3.5 w-3.5" />并行运行 A + B</button>
          <button type="button" onClick={pauseBoth} disabled={!SIDE_IDS.some((sideId) => sides[sideId].phase === "running")} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><CirclePause className="h-3.5 w-3.5" />暂停</button>
          <button type="button" onClick={stepBoth} disabled={SIDE_IDS.every((sideId) => sides[sideId].phase === "running" || sides[sideId].phase === "waiting_approval")} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><ArrowRight className="h-3.5 w-3.5" />两侧单步</button>
          <button type="button" onClick={rerunBoth} disabled={SIDE_IDS.some((sideId) => sides[sideId].phase === "running" || sides[sideId].phase === "step-pending")} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><RotateCw className="h-3.5 w-3.5" />重新运行</button>
          <button type="button" onClick={resetBoth} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"><RotateCcw className="h-3.5 w-3.5" />重置结果</button>
          <div className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">{SIDE_IDS.map((sideId) => <span key={sideId} className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: statusColor(sides[sideId].phase) }} />{sideId} · {statusLabel(sides[sideId].phase)} · {formatDuration(sides[sideId].durationMs)}</span>)}</div>
        </div>
      </section>

      {comparison.slug === "function-calling-vs-mcp" && resultA?.status === "completed" && resultB?.status === "completed" && resultA.output === resultB.output && (
        <div role="status" className="mt-4 rounded-lg border border-[var(--success)]/40 bg-[var(--success-soft)] p-4">
          <strong className="break-words text-base text-[var(--success)]">两侧结果相同 · {resultA.output}</strong>
          <p className="mt-1 text-sm leading-relaxed">{sides.A.candidateIndex === sides.B.candidateIndex ? "两侧当前使用同一种方案。" : "差别在第 2 步。应用可以直接调用已绑定的函数，也可以通过 MCP 发现工具。第 3 步使用相同的计算器，所以答案一致。"}</p>
        </div>
      )}
      <div className="mt-5 grid min-w-0 gap-x-4 gap-y-4 md:grid-cols-2 md:gap-y-0">
        {SIDE_IDS.map((sideId) => {
          const side = sides[sideId];
          const item = comparison.itemsJson[side.candidateIndex] ?? comparison.itemsJson[0];
          const candidateName = getComparisonItemLabel(item, side.candidateIndex);
          const graph = graphs[sideId];
          const columns = [...new Set(graph.nodes.map(entry => entry.position.x))].sort((a, b) => a - b);
          const rfNodes: Node<FlowNodeData>[] = graph.nodes.map((entry) => {
            const log = getNodeLog(side.logs, entry.id);
            const status: FlowNodeData["status"] = entry.id === side.activeNodeId ? "running" : log?.status === "completed" ? "completed" : log?.status === "failed" ? "failed" : log?.status === "skipped" ? "skipped" : log?.status === "waiting_approval" ? "waiting_approval" : "idle";
            return { ...entry, position: { x: 24 + columns.indexOf(entry.position.x) * 260, y: entry.position.y }, type: "techLabNode", data: { ...entry.data, status } as FlowNodeData, selected: entry.id === side.selectedNodeId };
          });
          const rfEdges: Edge[] = graph.edges.map((entry) => {
            const sourceLog = getNodeLog(side.logs, entry.source);
            const completed = Boolean(sourceLog && sourceLog.status !== "failed" && sourceLog.status !== "waiting_approval");
            return { ...entry, animated: entry.source === side.activeNodeId, label: entry.label, style: { stroke: completed ? "var(--accent)" : "var(--border-strong)", strokeWidth: completed ? 2 : 1.4 }, labelStyle: { fill: "var(--text-secondary)", fontSize: 9 }, labelBgStyle: { fill: "var(--bg-surface)" } };
          });
          const peerGraph = graphs[sideId === "A" ? "B" : "A"];
          return <article key={sideId} className={aligned ? "nx-card min-w-0 overflow-hidden md:grid md:grid-rows-subgrid md:row-[span_var(--rows)]" : "nx-card min-w-0 self-start overflow-hidden"} style={{ "--rows": graph.nodes.length + 3 } as React.CSSProperties}>
            <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-[var(--bg-region)] p-4">
              <h3 className="text-base font-semibold">{sideId} · {candidateName}</h3>
              <span className="text-sm font-medium" style={{ color: statusColor(side.phase) }}>{statusLabel(side.phase)}</span>
            </header>
            <ol className={aligned ? "divide-y md:contents" : "divide-y"}>
              {graph.nodes.map((entry, index) => {
                const log = getNodeLog(side.logs,entry.id);
                const running = entry.id === side.activeNodeId;
                const selected = inspectorSide === sideId && side.selectedNodeId === entry.id;
                const match = peerGraph.nodes.find(other => other.data.nodeType === entry.data.nodeType);
                const differs = !match || (entry.id !== "candidate-evidence" && (match.data.label !== entry.data.label || JSON.stringify(match.data.config) !== JSON.stringify(entry.data.config)));
                const status = running ? "运行中" : log ? ({completed:"已完成", skipped:"已跳过", failed:"失败", waiting_approval:"待审批", retried:"已重试"})[log.status] : side.phase === "completed" ? "未走此分支" : "未执行";
                const branch = graph.edges.find(edge => edge.target === entry.id && edge.label);
                return <li key={entry.id} className="min-w-0">
                  <button type="button" aria-pressed={selected} onClick={() => {
                    patchSide(sideId, { selectedNodeId: entry.id });
                    setInspectorSide(sideId);
                  }} className={`h-full w-full p-4 text-left align-top transition-colors hover:bg-[var(--bg-hover)] ${selected ? "bg-[var(--accent-soft)]" : ""}`}>
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-[var(--text-muted)]">{String(index+1).padStart(2,"0")}</span>
                      <strong className="text-[15px]">{entry.data.label}</strong>
                      {differs && <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent-text)]">{match ? "实现不同" : "仅 " + sideId}</span>}
                      <span className="ml-auto text-xs" style={{color:log?.status==="completed" ? "var(--success)" : log?.status==="failed" ? "var(--danger)" : "var(--text-muted)"}}>{status}</span>
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-[var(--text-secondary)]">{branch && <b>分支 {branch.label} · </b>}{entry.data.description}</span>
                    {log?.output && <span className="mt-2 block rounded bg-[var(--bg-region)] p-2 text-sm [overflow-wrap:anywhere]">
                      <span className={selected ? "whitespace-pre-wrap" : "line-clamp-2"}>{executionModeLabel(log.executionMode)} · {log.output}</span>
                    </span>}
                  </button>
                </li>;
              })}
            </ol>
            <details className="border-t"><summary className="cursor-pointer p-3 text-sm font-medium text-[var(--accent-text)]">查看节点连线图 · 可拖动和缩放</summary>
              <div className="tech-lab-flow h-[300px] w-full sm:h-[350px]"><ReactFlow nodes={rfNodes} edges={rfEdges} nodeTypes={flowNodeTypes} defaultViewport={{ x: 0, y: 0, zoom: 1 }} minZoom={0.18} maxZoom={1.35} nodesDraggable={false} nodesConnectable={false} elementsSelectable onNodeClick={(_event, clicked) => { patchSide(sideId, { selectedNodeId: clicked.id }); setInspectorSide(sideId); }} className="tech-lab-flow" aria-label={`方案 ${sideId} 的本地节点数据流`}><Background color="var(--border-default)" gap={18} size={1} /><Controls showInteractive={false} /></ReactFlow></div>
            </details>
            <p className="border-t p-3 text-xs leading-5 text-[var(--text-muted)]">{graph.note}</p>
          </article>;
        })}
      </div>

      <section className="mt-3 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]" aria-label="共享运行检查器">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5 sm:px-4"><div><div className="text-sm font-semibold uppercase tracking-wide text-[var(--accent-text)]">SHARED INSPECTOR</div><h3 className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">运行日志 · State I/O · 最终结果</h3></div><div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="选择要检查的实验侧">{SIDE_IDS.map((sideId) => <button key={sideId} type="button" role="tab" aria-selected={inspectorSide === sideId} onClick={() => setInspectorSide(sideId)} className={`min-h-8 rounded border px-2.5 text-xs font-medium ${inspectorSide === sideId ? "border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-transparent text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"}`}>方案 {sideId} · {getComparisonItemLabel(comparison.itemsJson[sides[sideId].candidateIndex] ?? comparison.itemsJson[0], sides[sideId].candidateIndex)}</button>)}</div></div>
        <div className="grid min-w-0 gap-3 p-3 xl:grid-cols-2 sm:p-4">
          <section className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]"><div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2"><h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"><Braces className="h-3.5 w-3.5 text-[var(--accent-text)]" />执行事件</h4><span className="font-mono text-xs text-[var(--text-muted)]">{selectedSide.logs.length} events</span></div>{selectedSide.logs.length ? <div className="max-h-56 divide-y divide-[var(--border-default)] overflow-auto">{selectedSide.logs.map((log, index) => <button type="button" key={`${log.step}-${log.nodeId}-${index}`} onClick={() => patchSide(inspectorSide, { selectedNodeId: log.nodeId })} className={`flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-[var(--bg-subtle)] ${selectedSide.selectedNodeId === log.nodeId ? "bg-[var(--accent-soft)]/60" : ""}`}><span className="mt-0.5 min-w-6 font-mono text-xs text-[var(--text-muted)]">#{String(log.step).padStart(2, "0")}</span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-sm font-semibold text-[var(--text-primary)]">{log.label}</span><span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 text-xs text-[var(--text-muted)]">{log.status}</span><span className="text-xs text-[var(--text-muted)]">{executionModeLabel(log.executionMode)}</span></span><span className="mt-1 block line-clamp-2 break-words text-xs leading-5 text-[var(--text-secondary)]">{log.output}</span></span><span className="shrink-0 font-mono text-xs tabular-nums text-[var(--text-muted)]">{formatDuration(log.durationMs)}</span></button>)}</div> : <div className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">尚无执行日志。使用上方统一工具栏运行、单步或重置。</div>}</section>

          <section className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2"><h4 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"><Eye className="h-3.5 w-3.5 text-[var(--accent-text)]" />选中节点 · 检查器</h4>{selectedNode && <span className="max-w-[50%] truncate rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-xs text-[var(--text-muted)]">{selectedNode.id}</span>}</div>{selectedNode ? <div className="max-h-72 space-y-2 overflow-auto p-3"><div><div className="text-sm font-semibold text-[var(--text-primary)]">{selectedNode.data.label} <span className="font-mono font-normal text-[var(--text-muted)]">· {selectedNode.data.nodeType}</span></div><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{selectedNode.data.description}</p></div><div className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2"><div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Node Input</div><pre className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--text-secondary)]">{prettyJson({ query: selectedSide.workflowState.query ?? sharedQuery, stateKeys: Object.keys(selectedSide.workflowState).filter((key) => key !== "memory"), config: selectedNode.data.config ?? {} })}</pre></div><div className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2"><div className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">Node Output / State Diff {selectedLog && <span className="ml-1 font-normal">· {formatDuration(selectedLog.durationMs)}</span>}</div><pre className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-[var(--text-secondary)]">{selectedLog ? prettyJson({ mode: executionModeLabel(selectedLog.executionMode), output: selectedLog.output, stateDiff: selectedLog.stateDiff }) : "该节点尚未执行。"}</pre></div></div> : <div className="px-3 py-6 text-center text-sm text-[var(--text-muted)]">点击画布节点或日志查看状态输入与输出。</div>}</section>
        </div>
        <section className="mx-3 mb-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] sm:mx-4 sm:mb-4"><div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2"><h4 className="text-sm font-semibold text-[var(--text-primary)]">方案 {inspectorSide} 最终 State / 结果摘要</h4><span className="font-mono text-xs text-[var(--text-muted)]">{Object.keys(selectedSide.workflowState).length} keys</span></div>{outputEntries.length ? <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words p-3 text-xs leading-5 text-[var(--text-secondary)]">{prettyJson(Object.fromEntries(outputEntries))}</pre> : <div className="px-3 py-4 text-sm text-[var(--text-muted)]">运行后展示节点实际写入的 State、检索证据或本地估算结果。</div>}</section>
        {selectedSide.phase === "waiting_approval" && <div className="mx-3 mb-3 rounded-md border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-3 text-sm text-[var(--warning)] sm:mx-4"><div className="font-semibold">方案 {inspectorSide} 等待人工审批</div><div className="mt-1 leading-5">本地风险词规则命中后暂停在 Checkpoint；通过后仅继续教学汇总，不触发真实副作用。</div><div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => setApprovalChoice((current) => ({ ...current, [inspectorSide]: "approved" }))} className="min-h-8 rounded border border-[var(--border-strong)] px-2">通过</button><button type="button" onClick={() => setApprovalChoice((current) => ({ ...current, [inspectorSide]: "rejected" }))} className="min-h-8 rounded border border-[var(--border-strong)] px-2">驳回</button><button type="button" onClick={() => approve(inspectorSide)} className="min-h-8 rounded bg-[var(--accent)] px-2 text-[var(--accent-foreground)]">提交 {approvalChoice[inspectorSide] === "approved" ? "通过" : "驳回"}</button></div></div>}
        <div className="border-t border-[var(--border-default)] px-3 py-2 text-xs leading-5 text-[var(--text-muted)] sm:px-4">耗时只反映当前浏览器内本地函数执行；RAG 分数未校准；推理 / 微调结果为参数估算；Fixture 不连接外部数据库、模型或 MCP 服务。</div>
      </section>
    </section>
  );
}

function CandidateControls({ comparison, candidateIndexes, controls, updateControl, disabled }: {
  comparison: ComparisonRecord;
  candidateIndexes: number[];
  controls: LabControls;
  updateControl: <K extends keyof LabControls>(key: K, value: LabControls[K]) => void;
  disabled: boolean;
}) {
  const indexes = [...new Set(candidateIndexes)];
  const primaryIndex = indexes[0] ?? 0;
  const item = comparison.itemsJson[primaryIndex] ?? comparison.itemsJson[0];
  const retrieval = indexes.some((index) => needsRagControls(comparison.slug, index));
  const fineTune = indexes.some((index) => isCandidateSpecificFineTune(comparison.slug, index, comparison.itemsJson[index] ?? item));
  const inference = INFERENCE_SLUGS.has(comparison.slug) || comparison.slug === "pruning-vs-quantization-vs-distillation" && indexes.some((index) => /量化|quant/i.test(getComparisonItemLabel(comparison.itemsJson[index] ?? item, index)));
  const sql = SQL_SLUGS.has(comparison.slug) && !(comparison.slug === "redis-vs-db-persistence" && indexes.every((index) => index === 0));
  const calculator = comparison.slug === "skills-vs-tools" && indexes.includes(0);
  const change = <K extends keyof LabControls>(key: K, value: LabControls[K]) => updateControl(key, value);
  if (!retrieval && !fineTune && !inference && !sql && !calculator) return <div className="rounded-md border border-dashed border-[var(--border-strong)] px-2.5 py-2 text-xs leading-5 text-[var(--text-muted)]">当前 A/B 候选不需要额外实验参数；不会显示与本专题无关的字段。</div>;

  return (
    <div>
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">支持的共享参数 / 会传入对应候选节点</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {retrieval && <>
          <MiniSelect label="检索模式 / 候选默认" value={controls.retrievalMode} onChange={(value) => change("retrievalMode", value as RetrievalMode)} options={[{ value: "candidate", label: `候选默认 (A: ${getCandidateRoutingMode(comparison, item, primaryIndex).toUpperCase()})` }, { value: "dense", label: "Dense" }, { value: "bm25", label: "BM25" }, { value: "hybrid", label: "Hybrid" }]} disabled={disabled} />
          <NumberControl label="Top K" value={controls.topK} min={1} max={8} step={1} unit="chunks" onChange={(value) => change("topK", value)} disabled={disabled} />
          <label className="sm:col-span-2 flex min-h-8 items-center gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-sm text-[var(--text-secondary)]"><input type="checkbox" checked={controls.queryRewrite} disabled={disabled} onChange={(event) => change("queryRewrite", event.target.checked)} className="accent-[var(--accent)]" />本地 Query Rewrite 节点（改变进入 RAG 的 query）</label>
        </>}
        {fineTune && <>
          <MiniSelect label="训练估算模型" value={controls.modelId} onChange={(value) => change("modelId", value)} options={FINETUNE_MODELS.map((model) => ({ value: model.id, label: model.name }))} disabled={disabled} />
          <MiniSelect label="微调方式" value={controls.fineTuneMethod} onChange={(value) => change("fineTuneMethod", value as FineTuneMethod)} options={[{ value: "candidate", label: `候选默认 (${getCandidateFineTuneMethod(item).toUpperCase()})` }, { value: "lora", label: "LoRA" }, { value: "qlora", label: "QLoRA" }, { value: "full", label: "Full Fine-tuning" }]} disabled={disabled} />
          <NumberControl label="LoRA Rank" value={controls.rank} min={1} max={256} step={1} unit="r" onChange={(value) => change("rank", value)} disabled={disabled} />
          <NumberControl label="训练样本" value={controls.datasetSize} min={1} max={10000000} step={100} unit="条" onChange={(value) => change("datasetSize", value)} disabled={disabled} />
          <NumberControl label="Batch Size" value={controls.batchSize} min={1} max={128} step={1} unit="batch" onChange={(value) => change("batchSize", value)} disabled={disabled} />
          <NumberControl label="序列长度" value={controls.sequenceLength} min={128} max={32768} step={128} unit="tokens" onChange={(value) => change("sequenceLength", value)} disabled={disabled} />
        </>}
        {inference && <>
          <MiniSelect label="结构估算模型" value={controls.modelId} onChange={(value) => change("modelId", value)} options={FINETUNE_MODELS.map((model) => ({ value: model.id, label: model.name }))} disabled={disabled} />
          <MiniSelect label="GPU 规格" value={controls.gpuId} onChange={(value) => change("gpuId", value)} options={GPU_SPECS.map((gpu) => ({ value: gpu.id, label: gpu.name }))} disabled={disabled} />
          <MiniSelect label="权重量化" value={controls.precision} onChange={(value) => change("precision", value as Precision)} options={[{ value: "bf16", label: "BF16" }, { value: "fp8", label: "FP8" }, { value: "int8", label: "INT8" }, { value: "int4", label: "INT4" }]} disabled={disabled} />
          <MiniSelect label="KV 精度" value={controls.kvPrecision} onChange={(value) => change("kvPrecision", value as LabControls["kvPrecision"])} options={[{ value: "bf16", label: "BF16" }, { value: "fp8", label: "FP8" }]} disabled={disabled} />
          <NumberControl label="并发 Batch" value={controls.batchSize} min={1} max={256} step={1} unit="req" onChange={(value) => change("batchSize", value)} disabled={disabled} />
          <NumberControl label="输入长度" value={controls.promptLength} min={1} max={131072} step={128} unit="tokens" onChange={(value) => change("promptLength", value)} disabled={disabled} />
          <NumberControl label="输出长度" value={controls.outputLength} min={1} max={32768} step={128} unit="tokens" onChange={(value) => change("outputLength", value)} disabled={disabled} />
        </>}
        {sql && <>
          <MiniSelect label="本地只读 Fixture" value={controls.sqlTable} onChange={(value) => change("sqlTable", value as LabControls["sqlTable"])} options={[{ value: "orders", label: "orders (fixture)" }, { value: "ai_metrics", label: "ai_metrics (fixture)" }]} disabled={disabled} />
          <MiniSelect label="只读聚合" value={controls.sqlOperation} onChange={(value) => change("sqlOperation", value as LabControls["sqlOperation"])} options={[{ value: "count_by_department", label: "count by department" }, { value: "sum_revenue", label: "sum revenue" }, { value: "average_score", label: "average score" }]} disabled={disabled} />
        </>}
        {calculator && <label className="grid gap-1 text-sm text-[var(--text-muted)] sm:col-span-2"><span>安全算术表达式</span><input type="text" value={controls.expression} disabled={disabled} onChange={(event) => change("expression", event.target.value)} className="min-h-8 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50" /></label>}
      </div>
      {(comparison.slug === "rag-vs-finetuning" && indexes.includes(1)) && <p className="mt-2 text-xs leading-5 text-[var(--text-muted)]">微调分支只生成训练资源计划，不会实际训练；请在隔离训练栈执行真实任务。</p>}
      {(comparison.slug === "mha-vs-mqa-vs-gqa-vs-mla" && indexes.some((index) => /MLA/i.test(getComparisonItemLabel(comparison.itemsJson[index] ?? item, index)))) && <p className="mt-2 text-xs leading-5 text-[var(--warning)]">MLA 使用单 KV 头敏感性代理，不是 MLA 潜向量缓存精确计算。</p>}
    </div>
  );
}
