"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Background,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { ArrowRight, BookOpen, Braces, Check, CirclePause, CirclePlay, Clock3, Eye, Info, RotateCcw, RotateCw, Waypoints } from "lucide-react";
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

interface TechnologyDecisionLabProps {
  comparison: ComparisonRecord;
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
const RAG_SLUGS = new Set(["rag-vs-finetuning", "milvus-vs-qdrant-vs-pgvector", "dense-vs-sparse-retrieval", "bm25-vs-sparse-embedding", "hnsw-vs-ivf"]);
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
    position: { x: 40 + column * 235, y: 45 + lane * 135 },
    data: { nodeType, label, description, config },
  };
}

function edge(id: string, source: string, target: string, label = ""): WfEdge {
  return { id, source, target, ...(label ? { label } : {}) };
}

function makeEvidenceNode(item: ComparisonItem, index: number, column: number, lane = 0): WfNode {
  return node("candidate-evidence", "comparison_evidence", "专题事实匹配", "确定性本地词面匹配：查询与本候选的定位、原理、场景、限制等已录入字段；不做模型评判或 Benchmark。", {
    candidateName: String(item.name ?? `方案 ${index + 1}`),
    facts: safeConfig(item),
  }, column, lane);
}

function buildLabGraph(comparison: ComparisonRecord, candidateIndex: number, controls: LabControls): BuiltGraph {
  const item = comparison.itemsJson[candidateIndex] ?? comparison.itemsJson[0];
  const candidateName = getComparisonItemLabel(item, candidateIndex);
  const start = node("start", "start", "任务输入", "接收本方案独立维护的查询/任务文本，并写入本地执行 State。", {}, 0);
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
    if (candidateIndex === 0) {
      const agent = node("agent", "agent", "Tool Selection (local) ", "公开操作计划式本地 Agent 节点；不调用模型决定工具。", {}, 1);
      const tool = node("tool", "tool", "Function / Calculator", "调用受限的本地四则运算解析器，不执行任意源码。", { expression: controls.expression }, 2);
      addLinear([agent, tool]);
    } else {
      const mcp = node("mcp", "mcp", "MCP Server Fixture", "从硬编码本地 Fixture 读取示例记录；未连接外部 MCP Server。", { server: "comparison-lab-fixture", tool: "list_tickets" }, 1);
      addLinear([mcp]);
    }
    notes.push("本地图执行只演示结构化节点和 Fixture/安全计算，不连接任何真实 Function Calling API 或 MCP Server。");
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

const flowNodeTypes = { techLabNode: TechLabFlowNode };

function TechLabFlowNode({ data, selected }: NodeProps<Node<FlowNodeData>>) {
  const badgeColor = data.status === "completed" ? "var(--success)" : data.status === "running" ? "var(--accent)" : data.status === "failed" ? "var(--danger)" : data.status === "skipped" ? "var(--text-muted)" : data.status === "waiting_approval" ? "var(--warning)" : "var(--border-strong)";
  return (
    <div className="min-w-[154px] max-w-[196px] rounded-lg border bg-[var(--bg-surface)] px-3 py-2.5 shadow-sm" style={{ borderColor: selected ? "var(--accent)" : badgeColor, boxShadow: data.status === "running" ? "0 0 0 2px color-mix(in srgb, var(--accent) 25%, transparent)" : undefined }}>
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-[var(--accent)]" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="break-words text-[10px] font-semibold leading-4 text-[var(--text-primary)]">{data.label}</div><div className="mt-0.5 font-mono text-[8px] uppercase tracking-wide text-[var(--text-muted)]">{data.nodeType}</div></div>
        <span className="mt-0.5 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: badgeColor }} />
      </div>
      <p className="mt-1.5 line-clamp-2 text-[8px] leading-4 text-[var(--text-secondary)]">{data.description}</p>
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
  return <label className="grid gap-1 text-[9px] text-[var(--text-muted)]"><span>{label}</span><select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)} className="min-h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50">{options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>;
}

function NumberControl({ label, value, min, max, step, unit, onChange, disabled = false }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (value: number) => void; disabled?: boolean }) {
  return <label className="grid gap-1 text-[9px] text-[var(--text-muted)]"><span>{label}</span><div className="flex items-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2"><input type="number" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(event) => onChange(Math.max(min, Math.min(max, Number(event.target.value) || min)))} className="min-h-8 w-full min-w-0 bg-transparent text-[10px] text-[var(--text-primary)] outline-none disabled:opacity-50"/><span className="pl-1 text-[9px]">{unit}</span></div></label>;
}

function prettyJson(value: unknown): string {
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}

function formatDuration(value: number): string {
  return value < 1 ? `${value.toFixed(3)} ms` : `${value.toFixed(1)} ms`;
}

function executionModeLabel(mode?: WfLogEntry["executionMode"]): string {
  if (mode === "local_fixture") return "本地 Fixture";
  if (mode === "extractive_teaching") return "抽取式教学输出";
  if (mode === "unconfigured") return "未配置 / 跳过";
  return "本地计算";
}

export function TechnologyDecisionLab({ comparison }: TechnologyDecisionLabProps) {
  const [sides, setSides] = useState<Record<SideId, SideState>>(() => ({ A: blankSide(comparison, 0), B: blankSide(comparison, Math.min(1, comparison.itemsJson.length - 1)) }));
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
    const graph = buildLabGraph(comparison, current.candidateIndex, current.controls);
    const stepper = createWorkflowStepper(graph.nodes, graph.edges, { query: current.query, originalQuery: current.query, memory: { source: "comparison-lab-local-state", records: ["session-start"] } });
    const runtime = runtimesRef.current[sideId];
    runtime.stepper?.stop();
    const updatedRuntime = patchRuntime(sideId, { stepper, paused: false, running: false, activeNodeId: null, runId: runtime.runId + 1 });
    patchSide(sideId, { phase: "idle", activeNodeId: null, selectedNodeId: graph.nodes[0]?.id ?? null, logs: [], workflowState: {}, durationMs: 0, builtGraph: graph });
    return { runtime: updatedRuntime, graph, stepper, runId: updatedRuntime.runId };
  }, [comparison, patchRuntime, patchSide, sides]);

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
    const graph = buildLabGraph(comparison, current.candidateIndex, current.controls);
    const stepper = createWorkflowStepper(graph.nodes, graph.edges, { query: current.query, originalQuery: current.query, memory: { source: "comparison-lab-local-state", records: ["session-start"] } });
    patchRuntime(sideId, { stepper, paused: false, running: false, activeNodeId: null });
    patchSide(sideId, { phase: "idle", activeNodeId: null, selectedNodeId: graph.nodes[0]?.id ?? null, logs: [], workflowState: {}, durationMs: 0, builtGraph: graph });
    await pump(sideId);
  }, [comparison, patchRuntime, patchSide, pump, reset, sides]);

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
    patchSide(sideId, { candidateIndex, query: defaultQuery(comparison, candidateIndex), controls: defaultControls(), builtGraph: null, selectedNodeId: null });
  };

  const updateQuery = (sideId: SideId, query: string) => patchSide(sideId, { query });
  const updateControl = <K extends keyof LabControls>(sideId: SideId, key: K, value: LabControls[K]) => {
    patchSide(sideId, { controls: { ...sides[sideId].controls, [key]: value } });
  };

  return (
    <section id="principle-visualization" className="mt-9 scroll-mt-28" aria-labelledby="lab-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--accent-text)]">01B / EXECUTABLE A-B LAB</div>
          <h2 id="lab-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"><Waypoints className="h-4 w-4" />双方案并行执行实验</h2>
          <p className="mt-1 max-w-4xl text-[11px] leading-5 text-[var(--text-secondary)]">两侧由各自独立的确定性节点执行器驱动。节点开始/完成、状态差异、分支、日志和耗时来自实际本地计算，不按定时器轮播状态。</p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-md border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-2 text-[9px] font-semibold text-[var(--warning)]"><Info className="h-3.5 w-3.5" />LOCAL TEACHING SIMULATION · 未接入真实候选服务</div>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <LabFact icon={<Check className="h-3.5 w-3.5" />} title="真实节点计算" text="复用本地 RAG / 微调计划 / 推理估算 / 安全计算 / Fixture 执行器。" />
        <LabFact icon={<Clock3 className="h-3.5 w-3.5" />} title="实际本地耗时" text="显示 JS 节点计算耗时，不代表模型 API、GPU 服务或数据库时延。" />
        <LabFact icon={<BookOpen className="h-3.5 w-3.5" />} title="结果边界可见" text="未配置的外部连接器会标记跳过；卡片字段匹配不等于模型判断。" />
      </div>

      <div className="grid gap-4 2xl:grid-cols-2">
        {SIDE_IDS.map((sideId) => {
          const side = sides[sideId];
          const item = comparison.itemsJson[side.candidateIndex] ?? comparison.itemsJson[0];
          const candidateName = getComparisonItemLabel(item, side.candidateIndex);
          const graph = side.builtGraph ?? buildLabGraph(comparison, side.candidateIndex, side.controls);
          const nodeLogs = side.logs;
          const selectedNode = graph.nodes.find((entry) => entry.id === side.selectedNodeId) ?? graph.nodes[0];
          const selectedLog = selectedNode ? getNodeLog(nodeLogs, selectedNode.id) : undefined;
          const disabledInputs = side.phase === "running" || side.phase === "step-pending" || side.phase === "paused";
          const rfNodes: Node<FlowNodeData>[] = graph.nodes.map((entry) => {
            const log = getNodeLog(nodeLogs, entry.id);
            const status: FlowNodeData["status"] = entry.id === side.activeNodeId ? "running" : log?.status === "completed" ? "completed" : log?.status === "failed" ? "failed" : log?.status === "skipped" ? "skipped" : log?.status === "waiting_approval" ? "waiting_approval" : "idle";
            return { ...entry, type: "techLabNode", data: { ...entry.data, status } as FlowNodeData, selected: entry.id === side.selectedNodeId };
          });
          const rfEdges: Edge[] = graph.edges.map((entry) => {
            const sourceLog = getNodeLog(nodeLogs, entry.source);
            const completed = Boolean(sourceLog && sourceLog.status !== "failed" && sourceLog.status !== "waiting_approval");
            return { ...entry, animated: entry.source === side.activeNodeId, label: entry.label, style: { stroke: completed ? "var(--accent)" : "var(--border-strong)", strokeWidth: completed ? 2 : 1.4 }, labelStyle: { fill: "var(--text-secondary)", fontSize: 9 }, labelBgStyle: { fill: "var(--bg-surface)" } };
          });
          const outputEntries = Object.entries(side.workflowState).filter(([key]) => !["originalQuery", "memory"].includes(key));
          const focusOutput = outputEntries.slice(-8);
          const canResume = side.phase === "paused";
          const canPause = side.phase === "running";

          return (
            <article key={sideId} className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border font-mono text-sm font-bold ${sideId === "A" ? "border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--chart-2)]/30 bg-[var(--bg-subtle)] text-[var(--chart-2)]"}`}>{sideId}</span>
                  <div className="min-w-0"><div className="truncate text-xs font-bold text-[var(--text-primary)]">方案 {sideId} <span className="mx-1 text-[var(--text-muted)]">/</span> {candidateName}</div><div className="mt-0.5 text-[9px] text-[var(--text-muted)]">独立输入、配置、队列、State 与执行日志</div></div>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[9px]" style={{ color: statusColor(side.phase) }}><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: statusColor(side.phase) }} />{statusLabel(side.phase)}</div>
              </div>

              <div className="grid gap-3 p-3 sm:p-4">
                <div className="grid gap-3 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
                  <div className="min-w-0 space-y-3">
                    <MiniSelect label="对照候选" value={String(side.candidateIndex)} onChange={(value) => updateCandidate(sideId, Number(value))} options={comparison.itemsJson.map((candidate, index) => ({ value: String(index), label: getComparisonItemLabel(candidate, index) }))} disabled={disabledInputs} />
                    <label className="grid gap-1 text-[9px] text-[var(--text-muted)]"><span>独立任务输入</span><textarea value={side.query} disabled={disabledInputs} onChange={(event) => updateQuery(sideId, event.target.value)} rows={3} className="min-h-[76px] w-full resize-y rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-[10px] leading-5 text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] disabled:opacity-50" placeholder="输入实际节点要处理的任务…" /></label>
                    <CandidateControls comparison={comparison} sideId={sideId} side={side} updateControl={updateControl} disabled={disabledInputs} />
                  </div>

                  <div className="min-w-0 overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2">
                      <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"><Waypoints className="h-3.5 w-3.5 text-[var(--accent-text)]" />Node graph / directed data flow</div>
                      <span className="text-[8px] text-[var(--text-muted)]">点击节点查看详情</span>
                    </div>
                    <div className="h-[290px] w-full sm:h-[320px]">
                      <ReactFlow nodes={rfNodes} edges={rfEdges} nodeTypes={flowNodeTypes} fitView fitViewOptions={{ padding: 0.18, minZoom: 0.28, maxZoom: 1 }} minZoom={0.2} maxZoom={1.35} nodesDraggable={false} nodesConnectable={false} elementsSelectable onNodeClick={(_event, clicked) => patchSide(sideId, { selectedNodeId: clicked.id })} proOptions={{ hideAttribution: true }} className="tech-lab-flow" aria-label={`方案 ${sideId} 的本地节点数据流`}>
                        <Background color="var(--border-default)" gap={18} size={1} />
                        <MiniMap nodeColor={(flowNode) => flowNode.data.status === "completed" ? "var(--success)" : flowNode.data.status === "running" ? "var(--accent)" : "var(--border-strong)"} maskColor="color-mix(in srgb, var(--bg-canvas) 78%, transparent)" />
                        <Controls showInteractive={false} />
                      </ReactFlow>
                    </div>
                    <div className="border-t border-[var(--border-default)] px-3 py-2 text-[9px] leading-5 text-[var(--text-secondary)]">{graph.note}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-y border-[var(--border-default)] py-3">
                  <button type="button" onClick={() => start(sideId)} disabled={side.phase === "running" || side.phase === "step-pending" || side.phase === "waiting_approval"} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[10px] font-semibold text-[var(--accent-foreground)] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"><CirclePlay className="h-3.5 w-3.5" />{canResume ? "继续运行" : "开始运行"}</button>
                  <button type="button" onClick={() => pause(sideId)} disabled={!canPause} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><CirclePause className="h-3.5 w-3.5" />暂停</button>
                  <button type="button" onClick={() => step(sideId)} disabled={side.phase === "running" || side.phase === "waiting_approval"} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><ArrowRight className="h-3.5 w-3.5" />单步推进</button>
                  <button type="button" onClick={() => void rerun(sideId)} disabled={side.phase === "running" || side.phase === "step-pending"} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><RotateCw className="h-3.5 w-3.5" />重新运行</button>
                  <button type="button" onClick={() => reset(sideId, false)} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] px-3 text-[10px] text-[var(--text-muted)] hover:border-[var(--danger)] hover:text-[var(--danger)]"><RotateCcw className="h-3.5 w-3.5" />重置</button>
                  <div className="ml-auto flex flex-wrap items-center gap-3 text-[9px] text-[var(--text-muted)]"><span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />执行耗时 {formatDuration(side.durationMs)}</span><span>节点 {side.logs.filter((log) => log.status === "completed" || log.status === "skipped").length}/{graph.nodes.length}</span></div>
                </div>

                <div className="grid gap-3 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
                  <section className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5"><h3 className="flex items-center gap-1.5 text-[10px] font-semibold text-[var(--text-primary)]"><Braces className="h-3.5 w-3.5 text-[var(--accent-text)]" />运行日志 / 执行结果</h3><span className="font-mono text-[8px] text-[var(--text-muted)]">{side.logs.length} events</span></div>
                    {side.logs.length ? <div className="max-h-52 divide-y divide-[var(--border-default)] overflow-auto">{side.logs.map((log, index) => <button type="button" key={`${log.step}-${log.nodeId}-${index}`} onClick={() => patchSide(sideId, { selectedNodeId: log.nodeId })} className={`flex w-full items-start gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-subtle)] ${side.selectedNodeId === log.nodeId ? "bg-[var(--accent-soft)]/60" : ""}`}><span className="mt-0.5 min-w-6 font-mono text-[8px] text-[var(--text-muted)]">#{String(log.step).padStart(2, "0")}</span><span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[9px] font-semibold text-[var(--text-primary)]">{log.label}</span><span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[7px] text-[var(--text-muted)]">{log.status}</span><span className="text-[8px] text-[var(--text-muted)]">{executionModeLabel(log.executionMode)}</span></span><span className="mt-1 block line-clamp-2 break-words text-[8px] leading-4 text-[var(--text-secondary)]">{log.output}</span></span><span className="shrink-0 font-mono text-[8px] tabular-nums text-[var(--text-muted)]">{formatDuration(log.durationMs)}</span></button>)}</div> : <div className="px-3 py-5 text-center text-[9px] text-[var(--text-muted)]">尚无执行日志。点击“开始运行”或“单步推进”。</div>}
                  </section>

                  <section className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5"><h3 className="flex items-center gap-1.5 text-[10px] font-semibold text-[var(--text-primary)]"><Eye className="h-3.5 w-3.5 text-[var(--accent-text)]" />节点检查 / State I/O</h3>{selectedNode && <span className="max-w-[50%] truncate rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-[8px] text-[var(--text-muted)]">{selectedNode.id}</span>}</div>
                    {selectedNode ? <div className="max-h-64 space-y-2 overflow-auto p-3">
                      <div><div className="text-[9px] font-semibold text-[var(--text-primary)]">{selectedNode.data.label} <span className="font-mono font-normal text-[var(--text-muted)]">· {selectedNode.data.nodeType}</span></div><p className="mt-1 text-[8px] leading-4 text-[var(--text-secondary)]">{selectedNode.data.description}</p></div>
                      <div className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Node Input</div><pre className="mt-1 whitespace-pre-wrap break-words text-[8px] leading-4 text-[var(--text-secondary)]">{prettyJson({ query: side.workflowState.query ?? side.query, stateKeys: Object.keys(side.workflowState).filter((key) => key !== "memory"), config: selectedNode.data.config ?? {} })}</pre></div>
                      <div className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Node Output / State Diff {selectedLog && <span className="ml-1 font-normal">· {formatDuration(selectedLog.durationMs)}</span>}</div><pre className="mt-1 whitespace-pre-wrap break-words text-[8px] leading-4 text-[var(--text-secondary)]">{selectedLog ? prettyJson({ mode: executionModeLabel(selectedLog.executionMode), output: selectedLog.output, stateDiff: selectedLog.stateDiff }) : "该节点尚未执行。"}</pre></div>
                    </div> : <div className="px-3 py-5 text-center text-[9px] text-[var(--text-muted)]">点击画布节点或日志查看输入、输出与状态差异。</div>}
                  </section>
                </div>

                <section className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5"><h3 className="text-[10px] font-semibold text-[var(--text-primary)]">最终 State / 结果摘要</h3><span className="font-mono text-[8px] text-[var(--text-muted)]">{Object.keys(side.workflowState).length} keys</span></div>
                  {focusOutput.length ? <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words p-3 text-[8px] leading-4 text-[var(--text-secondary)]">{prettyJson(Object.fromEntries(focusOutput))}</pre> : <div className="px-3 py-4 text-[9px] text-[var(--text-muted)]">运行后展示节点写入的输出字段、检索证据、计算估值或 Fixture 结果。</div>}
                </section>

                {side.phase === "waiting_approval" && <div className="rounded-md border border-[var(--warning)]/30 bg-[var(--warning-soft)] p-3 text-[10px] text-[var(--warning)]"><div className="font-semibold">工作流等待人工审批</div><div className="mt-1">本地风险词规则命中后暂停在 Checkpoint；通过后仅继续教学汇总，不触发真实数据库、工具或生产副作用。</div><div className="mt-2 flex gap-2"><button type="button" onClick={() => setApprovalChoice((current) => ({ ...current, [sideId]: "approved" }))} className="rounded border border-[var(--border-strong)] px-2 py-1">通过</button><button type="button" onClick={() => setApprovalChoice((current) => ({ ...current, [sideId]: "rejected" }))} className="rounded border border-[var(--border-strong)] px-2 py-1">驳回</button><button type="button" onClick={() => approve(sideId)} className="rounded bg-[var(--accent)] px-2 py-1 text-[var(--accent-foreground)]">提交 {approvalChoice[sideId] === "approved" ? "通过" : "驳回"}</button></div></div>}
              </div>
            </article>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-[9px] leading-5 text-[var(--text-muted)]">
        <span>页面所有计时只反映当前浏览器内本地函数执行耗时；RAG 分数未校准，推理/微调估算不等于真实 GPU 作业，Fixture 不连接真实数据库或 MCP Server。</span>
        <Link href="/labs/workflow" className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline">在完整工作流工作台编辑 DAG <ArrowRight className="h-3 w-3" /></Link>
      </div>
    </section>
  );
}

function CandidateControls({ comparison, sideId, side, updateControl, disabled }: {
  comparison: ComparisonRecord;
  sideId: SideId;
  side: SideState;
  updateControl: <K extends keyof LabControls>(sideId: SideId, key: K, value: LabControls[K]) => void;
  disabled: boolean;
}) {
  const item = comparison.itemsJson[side.candidateIndex] ?? comparison.itemsJson[0];
  const retrieval = needsRagControls(comparison.slug, side.candidateIndex);
  const fineTune = isCandidateSpecificFineTune(comparison.slug, side.candidateIndex, item);
  const inference = INFERENCE_SLUGS.has(comparison.slug) || (comparison.slug === "pruning-vs-quantization-vs-distillation" && /量化|quant/i.test(getComparisonItemLabel(item, side.candidateIndex)));
  const sql = SQL_SLUGS.has(comparison.slug) && !(comparison.slug === "redis-vs-db-persistence" && side.candidateIndex === 0);
  const calculator = comparison.slug === "function-calling-vs-mcp" && side.candidateIndex === 0 || comparison.slug === "skills-vs-tools" && side.candidateIndex === 0;
  if (!retrieval && !fineTune && !inference && !sql && !calculator) return <div className="rounded-md border border-dashed border-[var(--border-strong)] px-2.5 py-2 text-[8px] leading-4 text-[var(--text-muted)]">该本地示例使用输入文本与候选知识字段；没有额外伪造无关参数。</div>;

  return (
    <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5">
      <div className="mb-2 text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">有效参数 / 会传入所选节点</div>
      <div className="grid grid-cols-2 gap-2">
        {retrieval && <>
          <MiniSelect label="檢索模式 / 候选默认" value={side.controls.retrievalMode} onChange={(value) => updateControl(sideId, "retrievalMode", value as RetrievalMode)} options={[{ value: "candidate", label: `候选默认 (${getCandidateRoutingMode(comparison, item, side.candidateIndex).toUpperCase()})` }, { value: "dense", label: "Dense" }, { value: "bm25", label: "BM25" }, { value: "hybrid", label: "Hybrid" }]} disabled={disabled} />
          <NumberControl label="Top K" value={side.controls.topK} min={1} max={8} step={1} unit="chunks" onChange={(value) => updateControl(sideId, "topK", value)} disabled={disabled} />
          <label className="col-span-2 flex min-h-8 items-center gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[9px] text-[var(--text-secondary)]"><input type="checkbox" checked={side.controls.queryRewrite} disabled={disabled} onChange={(event) => updateControl(sideId, "queryRewrite", event.target.checked)} className="accent-[var(--accent)]" />本地 Query Rewrite 节点（改变进入 RAG 的 query）</label>
        </>}
        {fineTune && <>
          <MiniSelect label="训练估算模型" value={side.controls.modelId} onChange={(value) => updateControl(sideId, "modelId", value)} options={FINETUNE_MODELS.map((model) => ({ value: model.id, label: model.name }))} disabled={disabled} />
          <MiniSelect label="微调方式" value={side.controls.fineTuneMethod} onChange={(value) => updateControl(sideId, "fineTuneMethod", value as FineTuneMethod)} options={[{ value: "candidate", label: `候选默认 (${getCandidateFineTuneMethod(item).toUpperCase()})` }, { value: "lora", label: "LoRA" }, { value: "qlora", label: "QLoRA" }, { value: "full", label: "Full Fine-tuning" }]} disabled={disabled} />
          <NumberControl label="LoRA Rank" value={side.controls.rank} min={1} max={256} step={1} unit="r" onChange={(value) => updateControl(sideId, "rank", value)} disabled={disabled} />
          <NumberControl label="训练样本" value={side.controls.datasetSize} min={1} max={10000000} step={100} unit="条" onChange={(value) => updateControl(sideId, "datasetSize", value)} disabled={disabled} />
          <NumberControl label="Batch Size" value={side.controls.batchSize} min={1} max={128} step={1} unit="batch" onChange={(value) => updateControl(sideId, "batchSize", value)} disabled={disabled} />
          <NumberControl label="序列长度" value={side.controls.sequenceLength} min={128} max={32768} step={128} unit="tokens" onChange={(value) => updateControl(sideId, "sequenceLength", value)} disabled={disabled} />
        </>}
        {inference && <>
          <MiniSelect label="结构估算模型" value={side.controls.modelId} onChange={(value) => updateControl(sideId, "modelId", value)} options={FINETUNE_MODELS.map((model) => ({ value: model.id, label: model.name }))} disabled={disabled} />
          <MiniSelect label="GPU 规格" value={side.controls.gpuId} onChange={(value) => updateControl(sideId, "gpuId", value)} options={GPU_SPECS.map((gpu) => ({ value: gpu.id, label: gpu.name }))} disabled={disabled} />
          <MiniSelect label="权重量化" value={side.controls.precision} onChange={(value) => updateControl(sideId, "precision", value as Precision)} options={[{ value: "bf16", label: "BF16" }, { value: "fp8", label: "FP8" }, { value: "int8", label: "INT8" }, { value: "int4", label: "INT4" }]} disabled={disabled} />
          <NumberControl label="并发 Batch" value={side.controls.batchSize} min={1} max={256} step={1} unit="req" onChange={(value) => updateControl(sideId, "batchSize", value)} disabled={disabled} />
          <NumberControl label="输入长度" value={side.controls.promptLength} min={1} max={131072} step={128} unit="tokens" onChange={(value) => updateControl(sideId, "promptLength", value)} disabled={disabled} />
          <NumberControl label="输出长度" value={side.controls.outputLength} min={1} max={32768} step={128} unit="tokens" onChange={(value) => updateControl(sideId, "outputLength", value)} disabled={disabled} />
        </>}
        {sql && <>
          <MiniSelect label="本地 Fixture" value={side.controls.sqlTable} onChange={(value) => updateControl(sideId, "sqlTable", value as LabControls["sqlTable"])} options={[{ value: "orders", label: "orders (fixture)" }, { value: "ai_metrics", label: "ai_metrics (fixture)" }]} disabled={disabled} />
          <MiniSelect label="只读聚合" value={side.controls.sqlOperation} onChange={(value) => updateControl(sideId, "sqlOperation", value as LabControls["sqlOperation"])} options={[{ value: "count_by_department", label: "count by department" }, { value: "sum_revenue", label: "sum revenue" }, { value: "average_score", label: "average score" }]} disabled={disabled} />
        </>}
        {calculator && <label className="col-span-2 grid gap-1 text-[9px] text-[var(--text-muted)]"><span>安全算术表达式</span><input type="text" value={side.controls.expression} disabled={disabled} onChange={(event) => updateControl(sideId, "expression", event.target.value)} className="min-h-8 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-50" /></label>}
      </div>
      {(comparison.slug === "rag-vs-finetuning" && side.candidateIndex === 1) && <p className="mt-2 text-[8px] leading-4 text-[var(--text-muted)]">该分支只生成训练资源估算，不会实际训练；可在独立实验室查看可运行的教学参数分析。</p>}
      {(comparison.slug === "mha-vs-mqa-vs-gqa-vs-mla" && /MLA/i.test(getComparisonItemLabel(item, side.candidateIndex))) && <p className="mt-2 text-[8px] leading-4 text-[var(--warning)]">MLA 以单 KV 头敏感性代理显示，不是 MLA 潜向量缓存精确计算。</p>}
    </div>
  );
}

function LabFact({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <div className="flex items-start gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5"><span className="mt-0.5 text-[var(--accent-text)]">{icon}</span><div><div className="text-[9px] font-semibold text-[var(--text-primary)]">{title}</div><p className="mt-0.5 text-[8px] leading-4 text-[var(--text-muted)]">{text}</p></div></div>;
}
