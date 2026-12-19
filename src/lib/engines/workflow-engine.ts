/**
 * Local Agent workflow engine and LangGraph code generator.
 * Workflow execution is deterministic and node-by-node; integrations that need
 * credentials or an isolated runtime are explicitly reported as unconfigured.
 */

import {
  DEFAULT_PROMPT_TEMPLATE,
  DEFAULT_RAG_DOCUMENT,
  runRagPipeline,
  type RagConfig,
} from "@/lib/engines/rag-engine";
import { runFinetuneLab, type FinetuneConfig } from "@/lib/engines/finetune-engine";
import { runInferenceLab, type InferenceConfig } from "@/lib/engines/inference-engine";
import { expandQueryTerms } from "@/lib/search-utils";

export const WORKFLOW_NODE_TYPES = [
  { type: "start", label: "Start", zh: "开始", category: "控制", color: "var(--success)" },
  { type: "end", label: "End", zh: "结束", category: "控制", color: "var(--muted-foreground)" },
  { type: "llm", label: "LLM", zh: "大模型节点", category: "AI", color: "var(--chart-1)" },
  { type: "agent", label: "Agent", zh: "智能体节点", category: "AI", color: "var(--chart-5)" },
  { type: "tool", label: "Tool", zh: "工具调用", category: "能力", color: "var(--chart-4)" },
  { type: "mcp", label: "MCP", zh: "MCP Server", category: "能力", color: "var(--chart-2)" },
  { type: "skills", label: "Skills", zh: "Agent Skill", category: "能力", color: "var(--chart-3)" },
  { type: "rag", label: "RAG", zh: "知识库检索", category: "数据", color: "var(--chart-1)" },
  { type: "sql", label: "SQL", zh: "NL2SQL 查询", category: "数据", color: "var(--chart-4)" },
  { type: "router", label: "Router", zh: "意图路由", category: "控制", color: "var(--warning)" },
  { type: "condition", label: "Condition", zh: "条件分支", category: "控制", color: "var(--warning)" },
  { type: "loop", label: "Loop", zh: "循环迭代", category: "控制", color: "var(--chart-3)" },
  { type: "parallel", label: "Parallel", zh: "并行调度", category: "控制", color: "var(--chart-4)" },
  { type: "memory", label: "Memory", zh: "记忆读写", category: "数据", color: "var(--chart-5)" },
  { type: "human_approval", label: "Human Approval", zh: "人工审批", category: "治理", color: "var(--danger)" },
  { type: "python", label: "Python", zh: "沙箱脚本", category: "能力", color: "var(--chart-2)" },
  { type: "http_request", label: "HTTP Request", zh: "外部 API", category: "能力", color: "var(--muted-foreground)" },
  { type: "query_rewrite", label: "Query Rewrite", zh: "本地查询改写", category: "数据", color: "var(--chart-2)" },
  { type: "retry_probe", label: "Retry Probe", zh: "可控重试演示", category: "治理", color: "var(--warning)" },
  { type: "finetune_plan", label: "Fine-tune Plan", zh: "微调显存计划", category: "模型", color: "var(--chart-3)" },
  { type: "inference_estimate", label: "Inference Estimate", zh: "推理资源估算", category: "模型", color: "var(--chart-1)" },
  { type: "comparison_evidence", label: "Comparison Evidence", zh: "专题事实匹配", category: "数据", color: "var(--chart-2)" },
] as const;

export interface WfNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: {
    nodeType: string;
    label: string;
    description?: string;
    config?: Record<string, unknown>;
  };
}

export interface WfEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
  data?: { condition?: string };
}

export interface WfLogEntry {
  step: number;
  nodeId: string;
  nodeType: string;
  label: string;
  status: "completed" | "waiting_approval" | "retried" | "failed" | "skipped";
  durationMs: number;
  plan?: string;
  toolCall?: string;
  output: string;
  stateDiff: Record<string, unknown>;
  timestamp: string;
  executionMode?: "local_compute" | "local_fixture" | "extractive_teaching" | "unconfigured";
}

export interface WfExecutionResult {
  status: "running" | "completed" | "waiting_approval" | "failed" | "rejected" | "cancelled";
  state: Record<string, unknown>;
  logs: WfLogEntry[];
  pendingApprovalNode: string | null;
  visitedNodeIds: string[];
  durationMs: number;
}

export interface WorkflowNodeStart {
  phase: "started";
  node: WfNode;
  state: Record<string, unknown>;
}

export interface WorkflowNodeComplete {
  phase: "completed" | "failed" | "waiting_approval";
  log: WfLogEntry;
  state: Record<string, unknown>;
  pendingApprovalNode: string | null;
}

export type WorkflowStep = WorkflowNodeStart | WorkflowNodeComplete;

interface NodeComputeResult {
  output: string;
  diff: Record<string, unknown>;
  plan?: string;
  toolCall?: string;
  executionMode?: WfLogEntry["executionMode"];
}

function evaluateArithmetic(expression: string): number {
  const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+|[()+\-*/%^])/g) ?? [];
  const compactInput = expression.replace(/\s+/g, "");
  if (!tokens.length || tokens.join("") !== compactInput) throw new Error("仅支持数字、括号与 + - * / % ^ 运算符。");
  let cursor = 0;
  const parsePrimary = (): number => {
    const token = tokens[cursor++];
    if (token === "+") return parsePrimary();
    if (token === "-") return -parsePrimary();
    if (token === "(") {
      const result = parseExpression();
      if (tokens[cursor++] !== ")") throw new Error("括号不匹配。");
      return result;
    }
    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error("表达式中存在无效数字。");
    return value;
  };
  const parsePower = (): number => {
    const left = parsePrimary();
    if (tokens[cursor] === "^") {
      cursor++;
      return left ** parsePower();
    }
    return left;
  };
  const parseProduct = (): number => {
    let value = parsePower();
    while (["*", "/", "%"].includes(tokens[cursor] ?? "")) {
      const operator = tokens[cursor++];
      const right = parsePower();
      if ((operator === "/" || operator === "%") && right === 0) throw new Error("不允许除以零。");
      value = operator === "*" ? value * right : operator === "/" ? value / right : value % right;
    }
    return value;
  };
  const parseExpression = (): number => {
    let value = parseProduct();
    while (["+", "-"].includes(tokens[cursor] ?? "")) {
      const operator = tokens[cursor++];
      const right = parseProduct();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  };
  const result = parseExpression();
  if (cursor !== tokens.length || !Number.isFinite(result)) throw new Error("表达式无法完整解析或结果溢出。");
  return result;
}

function readStatePath(state: Record<string, unknown>, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => {
    if (value && typeof value === "object") return (value as Record<string, unknown>)[key];
    return undefined;
  }, state);
}

function evaluateCondition(expression: string, state: Record<string, unknown>): boolean {
  const match = expression.trim().match(/^([\w.]+)\s*(>=|<=|==|!=|>|<)\s*(.+)$/);
  if (!match) throw new Error("条件格式应为 field >= value（支持 >、<、>=、<=、==、!=）。");
  const [, path, operator, rawExpected] = match;
  const actual = readStatePath(state, path);
  if (actual === undefined || actual === null) throw new Error(`State 中不存在可比较字段「${path}」。请先连接产生该字段的节点。`);
  const expectedText = rawExpected.trim().replace(/^(["'])(.*)\1$/, "$2");
  const leftNumber = Number(actual);
  const rightNumber = Number(expectedText);
  const numeric = Number.isFinite(leftNumber) && Number.isFinite(rightNumber);
  const left = numeric ? leftNumber : String(actual ?? "");
  const right = numeric ? rightNumber : expectedText;
  switch (operator) {
    case ">": return left > right;
    case "<": return left < right;
    case ">=": return left >= right;
    case "<=": return left <= right;
    case "==": return left === right;
    case "!=": return left !== right;
    default: return false;
  }
}

function computeSqlFixture(query: string, config: Record<string, unknown>) {
  const table = String(config.table ?? "orders");
  const operation = String(config.operation ?? (/营收|收入|revenue/i.test(query) ? "sum_revenue" : "count_by_department"));
  const rows = table === "ai_metrics"
    ? [
        { dept: "推荐", score: 0.91, revenue: 0 }, { dept: "推荐", score: 0.87, revenue: 0 },
        { dept: "搜索", score: 0.84, revenue: 0 }, { dept: "问答", score: 0.93, revenue: 0 },
      ]
    : [
        { dept: "研发", score: 0.92, revenue: 184000 }, { dept: "研发", score: 0.88, revenue: 96000 },
        { dept: "销售", score: 0.85, revenue: 216000 }, { dept: "运营", score: 0.9, revenue: 78000 },
        { dept: "销售", score: 0.81, revenue: 123000 },
      ];
  let result: Record<string, unknown>[];
  if (operation === "average_score") {
    const avg = rows.reduce((sum, row) => sum + row.score, 0) / Math.max(rows.length, 1);
    result = [{ average_score: Number(avg.toFixed(4)), rows: rows.length }];
  } else if (operation === "sum_revenue") {
    const byDept = new Map<string, number>();
    for (const row of rows) byDept.set(row.dept, (byDept.get(row.dept) ?? 0) + row.revenue);
    result = [...byDept].map(([department, revenue]) => ({ department, revenue }));
  } else {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.dept, (counts.get(row.dept) ?? 0) + 1);
    result = [...counts].map(([department, count]) => ({ department, count }));
  }
  return { table, operation, result, rowCount: result.length };
}

function executeNode(node: WfNode, state: Record<string, unknown>, attemptNumber = 1): NodeComputeResult {
  const nodeType = node.data.nodeType;
  const config = node.data.config ?? {};
  const query = String(state.query ?? "");
  switch (nodeType) {
    case "start":
      return { output: `已接收输入：${query.slice(0, 160)}`, diff: { startedAt: new Date().toISOString() }, executionMode: "local_compute" };
    case "router": {
      const lower = query.toLowerCase();
      const approvalGate = config.mode === "approval_gate";
      const risky = /退款|重启|删除|审批|发布|下单|转账|production|deploy|transfer|delete/i.test(lower);
      const route = approvalGate
        ? risky && config.requireApproval !== false ? "approval" : "continue"
        : /sql|统计|报表|人数|营收|gmv|同比/i.test(lower)
          ? "sql"
          : risky
            ? "approval"
            : /代码|python|计算|算法/i.test(lower) ? "tool" : "rag";
      return {
        plan: approvalGate
          ? "本地风险词规则：命中发布、删除、转账、退款或生产变更词时进入审批分支；没有执行外部副作用。"
          : "公开路由规则：按输入中的业务关键词选择分支（不生成或展示隐藏思维链）。",
        output: `route=${route} · 策略=${String(config.strategy ?? "本地关键词规则")}`,
        diff: { route, ...(approvalGate ? { approvalGateTriggered: route === "approval" } : {}) },
        executionMode: "local_compute",
      };
    }
    case "rag": {
      const document = String(config.documentText ?? DEFAULT_RAG_DOCUMENT);
      const requestedStrategy = String(config.chunkStrategy ?? "heading");
      const chunkStrategy: RagConfig["chunkStrategy"] = ["fixed", "recursive", "semantic", "parent_child", "heading"].includes(requestedStrategy)
        ? requestedStrategy as RagConfig["chunkStrategy"]
        : "heading";
      const requestedRetrieval = String(config.retrievalMode ?? "hybrid");
      const retrievalMode: RagConfig["retrievalMode"] = ["dense", "bm25", "hybrid"].includes(requestedRetrieval)
        ? requestedRetrieval as RagConfig["retrievalMode"]
        : "hybrid";
      const ragConfig: RagConfig = {
        chunkStrategy,
        chunkSize: Math.max(80, Math.min(1200, Number(config.chunkSize ?? 320))),
        chunkOverlap: Math.max(0, Math.min(700, Number(config.chunkOverlap ?? 40))),
        embeddingModel: "local-teaching-48d",
        retrievalMode,
        hybridAlpha: Math.max(0, Math.min(1, Number(config.hybridAlpha ?? 0.6))),
        rrfK: Math.max(1, Math.min(200, Number(config.rrfK ?? 60))),
        fusionMethod: config.fusionMethod === "weighted" ? "weighted" : "rrf",
        enableQueryRewrite: config.enableQueryRewrite !== false,
        enableReranker: config.enableReranker !== false,
        topK: Math.max(1, Math.min(8, Number(config.topK ?? 3))),
        scoreThreshold: Math.max(0, Math.min(1, Number(config.scoreThreshold ?? 0))),
        promptTemplate: String(config.promptTemplate ?? DEFAULT_PROMPT_TEMPLATE),
        documentName: String(config.documentName ?? "本地 RAG 教学文档"),
      };
      const result = runRagPipeline(document, query, ragConfig);
      const context = result.finalContext.map((item) => ({
        chunkId: item.chunk.id,
        text: item.chunk.text,
        score: item.finalScore,
        source: item.chunk.source,
      }));
      return {
        toolCall: `local.rag.hybridSearch(topK=${ragConfig.topK}, k=${ragConfig.rrfK})`,
        output: `本地检索计算完成：${context.length} 个 Chunk；Dense/BM25/RRF 全部在当前流程内执行，未调用外部 Embedding API。`,
        diff: {
          context,
          retrievalScore: context[0]?.score ?? 0,
          retrievalScoreKind: "local heuristic teaching score (uncalibrated; not a model confidence)",
          ragPrompt: result.builtPrompt,
        },
        executionMode: "local_compute",
      };
    }
    case "sql": {
      const result = computeSqlFixture(query, config);
      const sql = result.operation === "sum_revenue"
        ? `SELECT dept, SUM(revenue) FROM ${result.table} GROUP BY dept`
        : result.operation === "average_score"
          ? `SELECT AVG(score) FROM ${result.table}`
          : `SELECT dept, COUNT(*) FROM ${result.table} GROUP BY dept`;
      return {
        toolCall: `local.sql.readonly(table=${result.table}, operation=${result.operation})`,
        output: `本地只读教学 Fixture 执行 ${sql} · 返回 ${result.rowCount} 行。不是连接真实业务数据库。`,
        diff: { generatedSql: sql, sqlRows: result.rowCount, sqlResult: result.result },
        executionMode: "local_fixture",
      };
    }
    case "mcp": {
      const server = String(config.server ?? "enterprise-ops-fixture");
      const tool = String(config.tool ?? "list_tickets");
      const fixtures = Array.isArray(config.fixtureData) ? config.fixtureData : [
        { id: "INC-1042", title: "缓存集群容量告警", status: "open", priority: "P1" },
        { id: "INC-1043", title: "Embedding 重建申请", status: "pending", priority: "P2" },
      ];
      return {
        toolCall: `local.mcp.fixture(server="${server}", tool="${tool}")`,
        output: `读取配置的本地 MCP Fixture（${fixtures.length} 条记录）；未连接外部 MCP Server。`,
        diff: { mcpResult: { server, tool, records: fixtures, transport: "local_fixture" } },
        executionMode: "local_fixture",
      };
    }
    case "skills": {
      const skillName = String(config.skillName ?? "sop-incident-triage");
      const skillText = String(config.skillText ?? "先分类风险等级，再收集日志、影响范围与回滚方案；生产变更必须经过人工审批。 ");
      return {
        plan: "加载节点配置中的公开 Skill 文本与元数据，不读取隐藏推理内容。",
        toolCall: `local.skills.load("${skillName}")`,
        output: `Skill「${skillName}」已从节点配置加载（${skillText.length} 字符）。`,
        diff: { activeSkill: { name: skillName, text: skillText } },
        executionMode: "local_compute",
      };
    }
    case "tool": {
      const toolName = String(config.toolName ?? "calculator");
      if (toolName === "calculator") {
        const expression = String(config.expression ?? query.match(/[\d.()\s+\-*/%^]+/)?.[0] ?? "");
        const value = evaluateArithmetic(expression);
        return {
          toolCall: `calculator.evaluate(${JSON.stringify(expression.trim())})`,
          output: `${expression.trim()} = ${Number(value.toPrecision(12))}`,
          diff: { toolOutput: { tool: "calculator", expression: expression.trim(), value } },
          executionMode: "local_compute",
        };
      }
      if (toolName === "text_length") {
        return { toolCall: `text_length(${query.length})`, output: `输入字符数：${query.length}`, diff: { toolOutput: query.length }, executionMode: "local_compute" };
      }
      return {
        toolCall: `${toolName}(...)`,
        output: `工具「${toolName}」没有已配置的本地实现；本次未伪造工具结果。`,
        diff: { toolError: `Tool connector "${toolName}" is not configured.` },
        executionMode: "unconfigured",
      };
    }
    case "memory": {
      const memory = state.memory && typeof state.memory === "object" ? state.memory : {};
      return { output: `读取工作流 State 中的真实 Memory 字段（${Object.keys(memory as object).length} 项）。`, diff: { memoryLoaded: true, memorySnapshot: memory }, executionMode: "local_compute" };
    }
    case "condition": {
      const expression = String(config.condition ?? "retrievalScore >= 0.6");
      const passed = evaluateCondition(expression, state);
      return { output: `${expression} → ${passed ? "TRUE" : "FALSE"}`, diff: { lastCondition: passed }, executionMode: "local_compute" };
    }
    case "loop": {
      const iteration = Number(state.loopIter ?? 0) + 1;
      const maxIterations = Math.max(1, Math.min(20, Number(config.maxIter ?? 2)));
      return {
        output: `循环计数 ${iteration}/${maxIterations}（${iteration >= maxIterations ? "达到终止条件" : "可继续"}）`,
        diff: { loopIter: iteration, loopDone: iteration >= maxIterations },
        executionMode: "local_compute",
      };
    }
    case "parallel":
      return { plan: "将所有后继节点加入工作队列。当前本地教学 Runtime 按队列顺序调度，并非并行执行。", output: "分支已加入执行队列。", diff: { parallelDispatched: true }, executionMode: "local_compute" };
    case "python":
      return {
        toolCall: "python_sandbox.exec(...) ",
        output: "没有隔离 Python 沙箱服务；为避免在主服务器执行任意代码，本次未执行 Python 源码。",
        diff: { pythonError: "Isolated Python sandbox is not configured." },
        executionMode: "unconfigured",
      };
    case "http_request":
      return {
        toolCall: `http.${String(config.method ?? "GET")}(${String(config.url ?? "")})`,
        output: "外部 HTTP Connector 未配置；没有发出网络请求，也没有伪造 200 响应。",
        diff: { httpError: "HTTP connector is not configured." },
        executionMode: "unconfigured",
      };
    case "comparison_evidence": {
      const candidateName = String(config.candidateName ?? "当前候选");
      const sourceFacts = config.facts && typeof config.facts === "object" ? config.facts as Record<string, unknown> : {};
      const facts = Object.entries(sourceFacts)
        .filter(([, value]) => typeof value === "string" && value.trim())
        .map(([label, value]) => ({ label, text: String(value) }));
      const queryTerms = [...new Set(expandQueryTerms(query)
        .flatMap((term) => term.match(/[a-z0-9+#.-]+|[\u4e00-\u9fff]{2,}/gi) ?? [])
        .map((term) => term.toLocaleLowerCase())
        .filter((term) => term.length >= 2))];
      const matchedFacts = facts.map((fact) => {
        const searchable = `${fact.label} ${fact.text}`.toLocaleLowerCase();
        const matchedTerms = queryTerms.filter((term) => searchable.includes(term));
        return { ...fact, matchedTerms };
      }).filter((fact) => fact.matchedTerms.length > 0);
      const selectedFacts = matchedFacts.length > 0 ? matchedFacts : facts.slice(0, 3).map((fact) => ({ ...fact, matchedTerms: [] }));
      const preview = selectedFacts.map((fact) => `${fact.label}：${fact.text}`).join("；");
      const evidence = {
        candidateName,
        inputQuery: query,
        matchingMode: "local substring matching over authored comparison fields; not model judgement or a benchmark",
        matchCount: matchedFacts.length,
        selectedFacts,
      };
      return {
        output: `${candidateName}：${matchedFacts.length ? `本地文本规则匹配到 ${matchedFacts.length} 个专题字段` : "没有字段词面命中，展示定位/原理等默认字段"}。${preview}`,
        diff: { candidateEvidence: evidence },
        executionMode: "local_compute",
      };
    }
    case "query_rewrite": {
      const terms = expandQueryTerms(query).filter(Boolean);
      const rewrittenQuery = [...new Set(terms)].join(" ");
      return {
        output: `本地词典扩展 ${terms.length} 个词项；原问题与扩展词都会留在 State 中。`,
        diff: { originalQuery: state.originalQuery ?? query, query: rewrittenQuery, rewrittenQuery, queryRewriteTerms: terms },
        executionMode: "local_compute",
      };
    }
    case "retry_probe": {
      const failAttempts = Math.max(0, Math.min(10, Number(config.failAttempts ?? 0)));
      if (attemptNumber <= failAttempts) throw new Error(`可控故障注入：第 ${attemptNumber} 次尝试按参数失败`);
      return {
        output: `第 ${attemptNumber} 次执行成功；故障注入阈值为 ${failAttempts} 次。`,
        diff: { retryProbe: "passed", retryProbeAttempts: attemptNumber },
        executionMode: "local_compute",
      };
    }
    case "finetune_plan": {
      const rawTargets = Array.isArray(config.targetModules) ? config.targetModules : ["q_proj", "v_proj"];
      const targetModules = rawTargets.filter((module): module is FinetuneConfig["targetModules"][number] =>
        ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"].includes(String(module)),
      );
      const methodText = String(config.method ?? "lora");
      const method: FinetuneConfig["method"] = methodText === "full" || methodText === "qlora" ? methodText : "lora";
      const result = runFinetuneLab({
        modelId: String(config.modelId ?? "qwen2.5-7b"),
        method,
        rank: Math.max(1, Math.min(256, Number(config.rank ?? 16))),
        alpha: Math.max(1, Math.min(512, Number(config.alpha ?? 32))),
        dropout: Math.max(0, Math.min(0.5, Number(config.dropout ?? 0.05))),
        targetModules: targetModules.length ? targetModules : ["q_proj", "v_proj"],
        batchSize: Math.max(1, Math.min(128, Number(config.batchSize ?? 2))),
        seqLen: Math.max(128, Math.min(32768, Number(config.seqLen ?? 2048))),
        learningRate: Math.max(1e-7, Math.min(0.1, Number(config.learningRate ?? 0.0002))),
        epochs: Math.max(1, Math.min(100, Number(config.epochs ?? 3))),
        datasetSize: Math.max(1, Math.min(10_000_000, Number(config.datasetSize ?? 5000))),
        gradientAccumulationSteps: Math.max(1, Math.min(256, Number(config.gradientAccumulationSteps ?? 8))),
        gradientCheckpointing: config.gradientCheckpointing !== false,
      });
      const plan = {
        model: result.model.name,
        method: result.active.label,
        estimatedVramGB: result.active.totalGB,
        recommendedGpu: result.active.recommendedGpu,
        trainableRatioPct: result.active.trainableRatioPct,
        optimizerSteps: result.trainingPlan.totalOptimizerSteps,
        notice: result.simulationNotice,
      };
      return {
        output: `${plan.model} · ${plan.method}：显存估算 ${plan.estimatedVramGB} GB，计划 ${plan.optimizerSteps} 步。${plan.notice}`,
        diff: { finetunePlan: plan, finetuneConfig: result.config },
        executionMode: "local_compute",
      };
    }
    case "inference_estimate": {
      const precisionText = String(config.precision ?? "bf16");
      const precision: InferenceConfig["precision"] = ["fp8", "int8", "int4"].includes(precisionText)
        ? precisionText as InferenceConfig["precision"]
        : "bf16";
      const result = runInferenceLab({
        modelId: String(config.modelId ?? "qwen2.5-7b"),
        gpuId: String(config.gpuId ?? "rtx4090"),
        gpuCount: Math.max(1, Math.min(16, Number(config.gpuCount ?? 1))),
        precision,
        kvPrecision: config.kvPrecision === "fp8" ? "fp8" : "bf16",
        promptLen: Math.max(1, Math.min(131072, Number(config.promptLen ?? 2048))),
        outputLen: Math.max(1, Math.min(32768, Number(config.outputLen ?? 512))),
        batchSize: Math.max(1, Math.min(256, Number(config.batchSize ?? 4))),
        blockSize: Math.max(8, Math.min(256, Number(config.blockSize ?? 16))),
      });
      const estimate = {
        model: result.model.name,
        gpu: result.gpu.name,
        kvCacheGB: result.kvCacheGB,
        totalVramGB: result.totalVramGB,
        fitsInGpu: result.fitsInGpu,
        ttftMs: result.latency.ttftMs,
        tpotMs: result.latency.tpotMs,
        notice: result.note,
      };
      return {
        output: `${estimate.model} / ${estimate.gpu}：估算 KV Cache ${estimate.kvCacheGB} GB，总显存 ${estimate.totalVramGB} GB，${estimate.fitsInGpu ? "当前配置可容纳" : "当前配置超出显存"}。${estimate.notice}`,
        diff: { inferenceEstimate: estimate },
        executionMode: "local_compute",
      };
    }
    case "agent": {
      const publicPlan = ["提取任务输入", "读取已连接的本地上下文", "校验输出约束", "汇总为结构化结果"];
      const context = Array.isArray(state.context) ? state.context : [];
      return {
        plan: `公开操作计划：${publicPlan.join(" → ")}。不展示或推测模型隐藏思维链。`,
        output: `本地 Agent Orchestrator 处理任务「${query.slice(0, 80)}」；当前可用证据 ${context.length} 条。`,
        diff: { agentResult: { query, evidenceCount: context.length, plan: publicPlan } },
        executionMode: "local_compute",
      };
    }
    case "llm": {
      const contexts = Array.isArray(state.context) ? state.context as { text?: string; chunkId?: string }[] : [];
      const evidence = contexts.map((item) => item.text).filter((text): text is string => typeof text === "string");
      const answer = evidence.length
        ? `基于本地检索证据：${evidence.slice(0, 3).map((text) => text.slice(0, 220)).join("\n\n")}`
        : `收到任务「${query}」。当前没有已配置的 LLM 服务；此节点只生成透明标注的本地回显。`;
      return {
        output: `${answer}\n\n[local extractive teaching output; no external model call]`,
        diff: { finalAnswer: answer, llmMode: "extractive_teaching" },
        executionMode: "extractive_teaching",
      };
    }
    case "end":
      return { output: "工作流到达 End 节点。", diff: { status: "completed", finishedAt: new Date().toISOString() }, executionMode: "local_compute" };
    default:
      throw new Error(`不支持的节点类型：${nodeType}`);
  }
}

export interface WorkflowResume {
  state: Record<string, unknown>;
  logs: WfLogEntry[];
  approvalNodeId: string;
  decision: "approved" | "rejected";
  comment?: string;
}

export interface WorkflowStepper {
  startNext: () => WorkflowStep | null;
  completeCurrent: () => WorkflowStep | null;
  stop: () => void;
  getResult: () => WfExecutionResult;
}

export function createWorkflowStepper(
  nodes: WfNode[],
  edges: WfEdge[],
  input: Record<string, unknown>,
  resume?: WorkflowResume
): WorkflowStepper {
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const state: Record<string, unknown> = resume ? { ...resume.state } : { ...input };
  const logs: WfLogEntry[] = resume ? [...resume.logs] : [];
  const visitedNodeIds = logs.map((log) => log.nodeId);
  const queue: string[] = [];
  const seenCount = new Map<string, number>();
  const maxSteps = 40;
  let scheduledSteps = 0;
  let pendingNode: WfNode | null = null;
  let pendingApprovalNode: string | null = null;
  let finalStatus: WfExecutionResult["status"] | null = null;

  const pickNextNodes = (currentId: string): string[] => {
    const outgoing = edges.filter((edge) => edge.source === currentId);
    const current = nodeMap.get(currentId);
    if (current?.data.nodeType === "parallel") return outgoing.map((edge) => edge.target);
    if (current?.data.nodeType === "router") {
      const route = String(state.route ?? "").toLowerCase();
      const matching = outgoing.find((edge) => `${edge.label ?? ""} ${edge.data?.condition ?? ""}`.toLowerCase().includes(route));
      return [matching?.target ?? outgoing[0]?.target].filter((target): target is string => Boolean(target));
    }
    if (current?.data.nodeType === "condition") {
      const flag = Boolean(state.lastCondition);
      const matching = outgoing.find((edge) => {
        const label = `${edge.label ?? ""} ${edge.data?.condition ?? ""}`.toLowerCase();
        return flag
          ? label.includes("true") || label.includes("是") || label.includes("通过")
          : label.includes("false") || label.includes("否") || label.includes("失败");
      });
      const hasExplicitBranches = outgoing.some((edge) => Boolean(edge.label || edge.data?.condition));
      return matching ? [matching.target] : hasExplicitBranches ? [] : outgoing.map((edge) => edge.target);
    }
    if (current?.data.nodeType === "loop") {
      const done = Boolean(state.loopDone);
      const labelled = outgoing.find((edge) => {
        const label = `${edge.label ?? ""} ${edge.data?.condition ?? ""}`.toLowerCase();
        return done
          ? label.includes("done") || label.includes("exit") || label.includes("complete") || label.includes("结束")
          : label.includes("continue") || label.includes("loop") || label.includes("继续") || label.includes("循环");
      });
      if (labelled) return [labelled.target];
      const selfLoop = outgoing.find((edge) => edge.target === currentId);
      const nonSelf = outgoing.filter((edge) => edge.target !== currentId);
      if (done) return nonSelf.length > 1 ? [nonSelf[nonSelf.length - 1].target] : [];
      return [nonSelf[0]?.target ?? selfLoop?.target].filter((target): target is string => Boolean(target));
    }
    return outgoing.map((edge) => edge.target);
  };

  if (resume) {
    state.approvalDecision = resume.decision;
    if (resume.comment) state.approvalComment = resume.comment;
    const approvalNode = nodeMap.get(resume.approvalNodeId);
    logs.push({
      step: logs.length + 1,
      nodeId: resume.approvalNodeId,
      nodeType: "human_approval",
      label: approvalNode?.data.label ?? "人工审批",
      status: resume.decision === "approved" ? "completed" : "failed",
      durationMs: 0,
      output: resume.decision === "approved"
        ? `人工审批通过${resume.comment ? `（${resume.comment}）` : ""}，从 Checkpoint 恢复执行。`
        : `人工审批驳回${resume.comment ? `（${resume.comment}）` : ""}，流程终止。`,
      stateDiff: { approvalDecision: resume.decision, approvalComment: resume.comment ?? "" },
      timestamp: new Date().toISOString(),
      executionMode: "local_compute",
    });
    if (resume.decision === "rejected") finalStatus = "rejected";
    else queue.push(...pickNextNodes(resume.approvalNodeId));
  } else {
    const startNode = nodes.find((node) => node.data.nodeType === "start") ?? nodes[0];
    if (startNode) queue.push(startNode.id);
    else finalStatus = "failed";
  }

  const startNext = (): WorkflowStep | null => {
    if (finalStatus || pendingNode) return null;
    while (queue.length > 0 && scheduledSteps < maxSteps) {
      const currentId = queue.shift()!;
      const node = nodeMap.get(currentId);
      if (!node) continue;
      const count = (seenCount.get(currentId) ?? 0) + 1;
      if (count > maxSteps) continue;
      seenCount.set(currentId, count);
      scheduledSteps++;
      visitedNodeIds.push(currentId);
      if (node.data.nodeType === "human_approval") {
        const log: WfLogEntry = {
          step: logs.length + 1,
          nodeId: node.id,
          nodeType: node.data.nodeType,
          label: node.data.label,
          status: "waiting_approval",
          durationMs: 0,
          output: `在节点「${node.data.label}」暂停，待人工审批；Checkpoint 包含当前 State 与已完成节点。`,
          stateDiff: { pendingApproval: node.id },
          timestamp: new Date().toISOString(),
          executionMode: "local_compute",
        };
        logs.push(log);
        pendingApprovalNode = node.id;
        finalStatus = "waiting_approval";
        return { phase: "waiting_approval", log, state: { ...state }, pendingApprovalNode };
      }
      pendingNode = node;
      return { phase: "started", node, state: { ...state } };
    }
    if (!pendingNode && !finalStatus) {
      if (queue.length === 0) finalStatus = "completed";
      else if (scheduledSteps >= maxSteps) finalStatus = "failed";
    }
    return null;
  };

  const completeCurrent = (): WorkflowStep | null => {
    if (!pendingNode || finalStatus) return null;
    const computeStartedAt = performance.now();
    const node = pendingNode;
    const config = node.data.config ?? {};
    const maxRetries = Math.max(0, Math.min(3, Number(config.retryCount ?? 0)));
    let result: NodeComputeResult | null = null;
    let errorMessage = "";
    let attempts = 0;
    while (attempts <= maxRetries && !result) {
      attempts++;
      try {
        result = executeNode(node, state, attempts);
      } catch (error) {
        errorMessage = error instanceof Error ? error.message : String(error);
      }
    }

    const durationMs = Number((performance.now() - computeStartedAt).toFixed(3));
    pendingNode = null;
    if (!result) {
      const log: WfLogEntry = {
        step: logs.length + 1,
        nodeId: node.id,
        nodeType: node.data.nodeType,
        label: node.data.label,
        status: "failed",
        durationMs,
        output: `执行失败：${errorMessage || "未知错误"}${maxRetries > 0 ? `（已尝试 ${attempts} 次）` : ""}`,
        stateDiff: { error: errorMessage, attempts },
        timestamp: new Date().toISOString(),
        executionMode: "local_compute",
      };
      logs.push(log);
      finalStatus = "failed";
      return { phase: "failed", log, state: { ...state }, pendingApprovalNode: null };
    }

    Object.assign(state, result.diff);
    const log: WfLogEntry = {
      step: logs.length + 1,
      nodeId: node.id,
      nodeType: node.data.nodeType,
      label: node.data.label,
      status: result.executionMode === "unconfigured" ? "skipped" : "completed",
      durationMs,
      plan: result.plan,
      toolCall: result.toolCall,
      output: result.output,
      stateDiff: result.diff,
      timestamp: new Date().toISOString(),
      executionMode: result.executionMode,
    };
    logs.push(log);

    if (node.data.nodeType !== "end") {
      const nextIds = pickNextNodes(node.id);
      for (const nextId of nextIds) if (!queue.includes(nextId)) queue.push(nextId);
    }
    return { phase: "completed", log, state: { ...state }, pendingApprovalNode: null };
  };

  return {
    startNext,
    completeCurrent,
    stop: () => { if (!finalStatus) finalStatus = "cancelled"; },
    getResult: () => ({
      status: finalStatus ?? (pendingNode || queue.length ? "running" : "completed"),
      state: { ...state, ...(finalStatus === "cancelled" ? { status: "cancelled" } : {}) },
      logs: [...logs],
      pendingApprovalNode,
      visitedNodeIds: Array.from(new Set(visitedNodeIds)),
      durationMs: Number(logs.reduce((sum, log) => sum + log.durationMs, 0).toFixed(3)),
    }),
  };
}

export function executeWorkflowGraph(
  nodes: WfNode[],
  edges: WfEdge[],
  input: Record<string, unknown>,
  resume?: WorkflowResume
): WfExecutionResult {
  const stepper = createWorkflowStepper(nodes, edges, input, resume);
  while (true) {
    const started = stepper.startNext();
    if (!started) break;
    if (started.phase === "waiting_approval") break;
    stepper.completeCurrent();
    const result = stepper.getResult();
    if (result.status === "failed" || result.status === "cancelled") break;
  }
  return stepper.getResult();
}

export function generateLangGraphCode(workflowName: string, nodes: WfNode[], edges: WfEdge[]): string {
  const safeFn = (id: string) => "node_" + id.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
  const fnBlocks = nodes
    .filter((node) => node.data.nodeType !== "start" && node.data.nodeType !== "end")
    .map((node) => {
      const fn = safeFn(node.id);
      if (node.data.nodeType === "human_approval") {
        return `def ${fn}(state: AgentState) -> dict:
    """人工审批节点: ${node.data.label}（依赖 LangGraph interrupt / Checkpointer）"""
    decision = interrupt({"node": "${node.data.label}", "query": state["query"]})
    return {"approval_decision": decision}`;
      }
      return `def ${fn}(state: AgentState) -> dict:
    """[${node.data.nodeType.toUpperCase()}] ${node.data.label}"""
    # TODO: 接入真实 ${node.data.nodeType} 实现或企业服务客户端
    return {"logs": state.get("logs", []) + ["executed:${node.data.label}"]}`;
    })
    .join("\n\n");
  const startNode = nodes.find((node) => node.data.nodeType === "start");
  const endIds = new Set(nodes.filter((node) => node.data.nodeType === "end").map((node) => node.id));
  const nodeName = (id: string) => id === startNode?.id ? "START" : endIds.has(id) ? "END" : `"${id}"`;
  const addNodes = nodes
    .filter((node) => node.data.nodeType !== "start" && node.data.nodeType !== "end")
    .map((node) => `builder.add_node("${node.id}", ${safeFn(node.id)})`)
    .join("\n");
  const addEdges = edges.map((edge) => `builder.add_edge(${nodeName(edge.source)}, ${nodeName(edge.target)})`).join("\n");

  return `# 由 AI Nexus 自动生成的 LangGraph 状态机代码
# 工作流名称: ${workflowName}
# 依赖版本参考: langgraph>=0.2.0, langchain-core>=0.3.0
# 非审批节点需实现并配置实际模型 / 工具客户端。
from typing import TypedDict, Any
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver
from langgraph.types import interrupt


class AgentState(TypedDict, total=False):
    query: str
    route: str
    context: list[str]
    generated_sql: str
    approval_decision: str
    final_answer: str
    logs: list[str]


${fnBlocks || "def placeholder(state: AgentState) -> dict:\n    return state"}


def build_graph():
    builder = StateGraph(AgentState)
${addNodes || "    pass"}

${addEdges || "    pass"}

    checkpointer = MemorySaver()  # 生产环境请替换为 PostgresSaver
    return builder.compile(checkpointer=checkpointer)


if __name__ == "__main__":
    app = build_graph()
    result = app.invoke(
        {"query": "查询企业知识库中 RAG 混合检索方案", "logs": []},
        config={"configurable": {"thread_id": "demo-thread-1"}},
    )
    print(result)
`;
}
