/**
 * Agent Workflow Execution Engine & LangGraph Code Generator.
 * Supports all 17 node types defined in section 4.4, conditional branching,
 * loop/retry guards, checkpointing, and human-in-the-loop pause & resume.
 */

export const WORKFLOW_NODE_TYPES = [
  { type: "start", label: "Start", zh: "开始", category: "控制", color: "#059669" },
  { type: "end", label: "End", zh: "结束", category: "控制", color: "#475569" },
  { type: "llm", label: "LLM", zh: "大模型节点", category: "AI", color: "#2563eb" },
  { type: "agent", label: "Agent", zh: "智能体节点", category: "AI", color: "#4f46e5" },
  { type: "tool", label: "Tool", zh: "工具调用", category: "能力", color: "#0284c7" },
  { type: "mcp", label: "MCP", zh: "MCP Server", category: "能力", color: "#0d9488" },
  { type: "skills", label: "Skills", zh: "Agent Skill", category: "能力", color: "#0891b2" },
  { type: "rag", label: "RAG", zh: "知识库检索", category: "数据", color: "#7c3aed" },
  { type: "sql", label: "SQL", zh: "NL2SQL 查询", category: "数据", color: "#6d28d9" },
  { type: "router", label: "Router", zh: "意图路由", category: "控制", color: "#d97706" },
  { type: "condition", label: "Condition", zh: "条件分支", category: "控制", color: "#ea580c" },
  { type: "loop", label: "Loop", zh: "循环迭代", category: "控制", color: "#b45309" },
  { type: "parallel", label: "Parallel", zh: "并行调度", category: "控制", color: "#0369a1" },
  { type: "memory", label: "Memory", zh: "记忆读写", category: "数据", color: "#9333ea" },
  { type: "human_approval", label: "Human Approval", zh: "人工审批", category: "治理", color: "#dc2626" },
  { type: "python", label: "Python", zh: "沙箱脚本", category: "能力", color: "#15803d" },
  { type: "http_request", label: "HTTP Request", zh: "外部 API", category: "能力", color: "#334155" },
] as const;

export interface WfNode {
  id: string;
  type?: string;
  position: { x: number; y: number };
  data: {
    nodeType: string;
    label: string;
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
}

export interface WfExecutionResult {
  status: "completed" | "waiting_approval" | "failed" | "rejected";
  state: Record<string, unknown>;
  logs: WfLogEntry[];
  pendingApprovalNode: string | null;
  visitedNodeIds: string[];
  durationMs: number;
}

function simulateNodeExecution(
  node: WfNode,
  state: Record<string, unknown>
): { output: string; diff: Record<string, unknown>; plan?: string; toolCall?: string } {
  const nt = node.data.nodeType;
  const cfg = node.data.config || {};
  const query = String(state.query ?? "");

  switch (nt) {
    case "start":
      return {
        output: `接收用户输入并初始化状态：query="${query.slice(0, 60)}"`,
        diff: { startedAt: new Date().toISOString(), status: "running" },
      };
    case "router": {
      const lower = query.toLowerCase();
      let route = "rag";
      if (/sql|统计|报表|人数|营收|gmV|同比/i.test(lower)) route = "sql";
      else if (/退款|重启|删除|审批|发布|下单|转账/i.test(lower)) route = "approval";
      else if (/代码|python|计算|算法/i.test(lower)) route = "tool";
      return {
        plan: `分析用户意图，选择最优执行分支`,
        output: `路由决策 → route="${route}"（匹配规则: ${cfg.strategy ?? "关键词+语义分类"}）`,
        diff: { route },
      };
    }
    case "rag":
      return {
        toolCall: `rag.hybrid_search(query="${query.slice(0, 30)}", top_k=${cfg.topK ?? 3})`,
        output: `召回 3 条知识片段（RRF + Rerank 最高分 0.89），已写入 state.context`,
        diff: {
          context: [
            "[1] 企业知识库：RAG 混合检索结合 BM25 与 Dense 向量，并通过 RRF 融合排序。",
            "[2] 操作规范：涉及生产变更或资金操作必须经过 Human Approval 节点审批。",
          ],
          retrievalScore: 0.89,
        },
      };
    case "sql":
      return {
        toolCall: `nl2sql.query(readonly=true, schema="${cfg.schema ?? "analytics"}")`,
        output: `生成只读 SQL 并通过 AST 安全校验：SELECT dept, COUNT(*) AS cnt FROM orders GROUP BY dept LIMIT 10 → 返回 4 行`,
        diff: {
          generatedSql: "SELECT dept, COUNT(*) AS cnt, ROUND(AVG(score),2) AS avg_score FROM ai_metrics GROUP BY dept LIMIT 10;",
          sqlRows: 4,
        },
      };
    case "mcp":
      return {
        toolCall: `mcp.call(server="${cfg.server ?? "enterprise-ops"}", tool="${cfg.tool ?? "list_tickets"}")`,
        output: `通过 MCP Streamable HTTP 协议调用成功，返回 2 条待处理工单记录`,
        diff: { mcpResult: { server: cfg.server ?? "enterprise-ops", tickets: 2, ok: true } },
      };
    case "skills":
      return {
        plan: `按渐进式披露加载 SKILL.md 指南`,
        toolCall: `skill.load("${cfg.skillName ?? "sop-incident-triage"}")`,
        output: `已装载技能「${cfg.skillName ?? "sop-incident-triage"}」的检查清单与输出模板`,
        diff: { activeSkill: cfg.skillName ?? "sop-incident-triage" },
      };
    case "tool":
      return {
        toolCall: `${cfg.toolName ?? "calculator"}(input="${query.slice(0, 24)}")`,
        output: `工具 ${cfg.toolName ?? "calculator"} 执行成功（教学模拟返回）`,
        diff: { toolOutput: `ok:${cfg.toolName ?? "calculator"}` },
      };
    case "memory":
      return {
        output: `读取用户短期会话记忆（3 轮）与长期偏好（targetRole=AI架构师）`,
        diff: { memoryLoaded: true, recentTurns: 3 },
      };
    case "condition": {
      const expr = String(cfg.condition ?? "retrievalScore >= 0.6");
      const score = Number(state.retrievalScore ?? 0.85);
      const passed = expr.includes("<") ? score < 0.6 : score >= 0.6;
      return {
        output: `条件求值 [${expr}] → ${passed ? "TRUE" : "FALSE"}`,
        diff: { lastCondition: passed },
      };
    }
    case "loop": {
      const iter = Number(state.loopIter ?? 0) + 1;
      const maxIter = Number(cfg.maxIter ?? 2);
      return {
        output: `循环计数器 ${iter}/${maxIter}（${iter >= maxIter ? "达到终止条件" : "继续执行"}）`,
        diff: { loopIter: iter, loopDone: iter >= maxIter },
      };
    }
    case "parallel":
      return {
        plan: "并行扇出下游多个子任务并等待汇聚",
        output: `并行调度完成（教学模拟：串行记录并行轨迹）`,
        diff: { parallelDispatched: true },
      };
    case "python":
      return {
        toolCall: `sandbox.python.exec(timeout=5s, net=off)`,
        output: `隔离沙箱执行完成（教学模拟）：输出 JSON 校验通过`,
        diff: { pythonResult: { status: "ok", validated: true } },
      };
    case "http_request":
      return {
        toolCall: `http.${String(cfg.method ?? "GET")}("${cfg.url ?? "https://api.internal.example/health"}")`,
        output: `外部 API 模拟响应 HTTP 200 OK（SSRF 防护已拦截私网真实外连）`,
        diff: { httpStatus: 200 },
      };
    case "agent":
      return {
        plan: `制定公开执行计划：1) 汇总上下文 2) 校验约束 3) 生成结构化建议`,
        output: `Agent 节点「${node.data.label}」完成推理汇总（教学模拟输出）`,
        diff: {
          agentSummary: `针对「${query}」已完成多源校验，建议按标准流程执行并保留审计记录。`,
        },
      };
    case "llm":
      return {
        output: `LLM（${cfg.model ?? "gpt-4o-mini · 教学模拟"}）生成最终回复，引用 ${Array.isArray(state.context) ? state.context.length : 0} 条证据`,
        diff: {
          finalAnswer: `【AI Nexus 工作流回复】已围绕「${query}」完成检索与编排分析。${
            state.generatedSql ? ` 已执行只读 SQL 统计（返回 ${state.sqlRows} 行）。` : ""
          }${state.approvalDecision === "approved" ? " 人工审批已通过，高风险动作已记录审计日志。" : ""} 建议结合业务指标进一步验证。`,
        },
      };
    case "end":
      return {
        output: `工作流执行结束，状态快照已持久化。`,
        diff: { status: "completed", finishedAt: new Date().toISOString() },
      };
    default:
      return { output: `执行节点 ${node.data.label}`, diff: {} };
  }
}

export function executeWorkflowGraph(
  nodes: WfNode[],
  edges: WfEdge[],
  input: Record<string, unknown>,
  resume?: {
    state: Record<string, unknown>;
    logs: WfLogEntry[];
    approvalNodeId: string;
    decision: "approved" | "rejected";
    comment?: string;
  }
): WfExecutionResult {
  const t0 = Date.now();
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const state: Record<string, unknown> = resume ? { ...resume.state } : { ...input };
  const logs: WfLogEntry[] = resume ? [...resume.logs] : [];
  const visitedNodeIds: string[] = logs.map((l) => l.nodeId);

  const pickNextNodes = (currId: string): string[] => {
    const outEdges = edges.filter((e) => e.source === currId);
    if (outEdges.length <= 1) return outEdges.map((e) => e.target);

    const curr = nodeMap.get(currId);
    if (curr?.data.nodeType === "parallel") {
      return outEdges.map((e) => e.target);
    }
    if (curr?.data.nodeType === "router") {
      const route = String(state.route ?? "").toLowerCase();
      const matched = outEdges.find(
        (e) =>
          (e.label || "").toLowerCase().includes(route) ||
          (e.data?.condition || "").toLowerCase().includes(route)
      );
      return matched ? [matched.target] : [outEdges[0].target];
    }
    if (curr?.data.nodeType === "condition") {
      const flag = Boolean(state.lastCondition);
      const matched = outEdges.find((e) => {
        const lbl = `${e.label || ""} ${e.data?.condition || ""}`.toLowerCase();
        return flag ? lbl.includes("true") || lbl.includes("是") || lbl.includes("通过") : lbl.includes("false") || lbl.includes("否") || lbl.includes("失败");
      });
      return matched ? [matched.target] : [outEdges[0].target];
    }
    return outEdges.map((e) => e.target);
  };

  let queue: string[] = [];
  if (resume) {
    state.approvalDecision = resume.decision;
    if (resume.comment) state.approvalComment = resume.comment;
    const appNode = nodeMap.get(resume.approvalNodeId);
    logs.push({
      step: logs.length + 1,
      nodeId: resume.approvalNodeId,
      nodeType: "human_approval",
      label: appNode?.data.label ?? "人工审批",
      status: resume.decision === "approved" ? "completed" : "failed",
      durationMs: 12,
      output:
        resume.decision === "approved"
          ? `审批通过${resume.comment ? `（备注：${resume.comment}）` : ""}，从 Checkpoint 恢复执行`
          : `审批驳回${resume.comment ? `（原因：${resume.comment}）` : ""}，终止高风险后续分支`,
      stateDiff: { approvalDecision: resume.decision },
      timestamp: new Date().toISOString(),
    });
    if (resume.decision === "rejected") {
      return {
        status: "rejected",
        state: { ...state, status: "rejected" },
        logs,
        pendingApprovalNode: null,
        visitedNodeIds,
        durationMs: Math.max(15, Date.now() - t0),
      };
    }
    queue = pickNextNodes(resume.approvalNodeId);
  } else {
    const startNode = nodes.find((n) => n.data.nodeType === "start") ?? nodes[0];
    if (!startNode) {
      return {
        status: "failed",
        state,
        logs: [],
        pendingApprovalNode: null,
        visitedNodeIds: [],
        durationMs: 1,
      };
    }
    queue = [startNode.id];
  }

  let guard = 0;
  const maxSteps = 25;
  const seenCount = new Map<string, number>();

  while (queue.length > 0 && guard < maxSteps) {
    guard++;
    const currId = queue.shift()!;
    const node = nodeMap.get(currId);
    if (!node) continue;

    const hits = (seenCount.get(currId) ?? 0) + 1;
    if (hits > 2) continue;
    seenCount.set(currId, hits);
    visitedNodeIds.push(currId);

    if (node.data.nodeType === "human_approval") {
      logs.push({
        step: logs.length + 1,
        nodeId: node.id,
        nodeType: "human_approval",
        label: node.data.label,
        status: "waiting_approval",
        durationMs: 5,
        output: `触发高风险人工确认点：请审批是否继续执行后续动作（Checkpoint 已持久化）`,
        stateDiff: { pendingApproval: node.id },
        timestamp: new Date().toISOString(),
      });
      return {
        status: "waiting_approval",
        state,
        logs,
        pendingApprovalNode: node.id,
        visitedNodeIds,
        durationMs: Math.max(20, Date.now() - t0 + logs.length * 18),
      };
    }

    const res = simulateNodeExecution(node, state);
    Object.assign(state, res.diff);
    logs.push({
      step: logs.length + 1,
      nodeId: node.id,
      nodeType: node.data.nodeType,
      label: node.data.label,
      status: "completed",
      durationMs: 18 + ((guard * 13) % 45),
      plan: res.plan,
      toolCall: res.toolCall,
      output: res.output,
      stateDiff: res.diff,
      timestamp: new Date().toISOString(),
    });

    if (node.data.nodeType === "end") continue;
    const nextIds = pickNextNodes(currId);
    for (const nid of nextIds) {
      if (!queue.includes(nid)) queue.push(nid);
    }
  }

  const totalSimMs = logs.reduce((s, l) => s + l.durationMs, 0);
  return {
    status: "completed",
    state,
    logs,
    pendingApprovalNode: null,
    visitedNodeIds: Array.from(new Set(visitedNodeIds)),
    durationMs: Math.max(totalSimMs, Date.now() - t0),
  };
}

export function generateLangGraphCode(workflowName: string, nodes: WfNode[], edges: WfEdge[]): string {
  const safeFn = (id: string) =>
    "node_" + id.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();

  const fnBlocks = nodes
    .filter((n) => n.data.nodeType !== "start" && n.data.nodeType !== "end")
    .map((n) => {
      const fn = safeFn(n.id);
      const nt = n.data.nodeType;
      if (nt === "human_approval") {
        return `def ${fn}(state: AgentState) -> dict:
    """人工审批节点: ${n.data.label}（依赖 LangGraph interrupt / Checkpointer）"""
    decision = interrupt({"node": "${n.data.label}", "query": state["query"]})
    return {"approval_decision": decision}`;
      }
      return `def ${fn}(state: AgentState) -> dict:
    """[${nt.toUpperCase()}] ${n.data.label}"""
    # TODO: 接入真实 ${nt} 实现或企业服务客户端
    return {"logs": state.get("logs", []) + ["executed:${n.data.label}"]}`;
    })
    .join("\n\n");

  const startNode = nodes.find((n) => n.data.nodeType === "start");
  const endIds = new Set(nodes.filter((n) => n.data.nodeType === "end").map((n) => n.id));
  const nodeName = (id: string) =>
    id === startNode?.id ? "START" : endIds.has(id) ? "END" : `"${id}"`;

  const addNodes = nodes
    .filter((n) => n.data.nodeType !== "start" && n.data.nodeType !== "end")
    .map((n) => `builder.add_node("${n.id}", ${safeFn(n.id)})`)
    .join("\n");

  const addEdges = edges
    .map((e) => `builder.add_edge(${nodeName(e.source)}, ${nodeName(e.target)})`)
    .join("\n");

  return `# 由 AI Nexus 自动生成的 LangGraph 状态机代码
# 工作流名称: ${workflowName}
# 依赖版本参考: langgraph>=0.2.0, langchain-core>=0.3.0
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
