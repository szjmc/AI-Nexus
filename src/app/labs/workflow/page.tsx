"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  addEdge,
  useNodesState,
  useEdgesState,
  Handle,
  Position,
  type Connection,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import {
  Play,
  Save,
  Code2,
  Download,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { WORKFLOW_NODE_TYPES, generateLangGraphCode, type WfNode, type WfEdge, type WfLogEntry } from "@/lib/engines/workflow-engine";
import { CodeBlock } from "@/components/code-block";
import { useApp } from "@/components/providers";

interface NexusNodeData extends Record<string, unknown> {
  nodeType: string;
  label: string;
  config?: Record<string, unknown>;
  activeStatus?: string;
}

const TYPE_MAP = new Map<string, (typeof WORKFLOW_NODE_TYPES)[number]>(
  WORKFLOW_NODE_TYPES.map((t) => [t.type, t])
);

function NexusNode({ data, selected }: NodeProps<Node<NexusNodeData>>) {
  const meta = TYPE_MAP.get(data.nodeType) ?? { label: data.nodeType, zh: "", color: "var(--accent)" };
  const statusLabels: Record<string, string> = {
    running: "执行中",
    completed: "已完成",
    waiting_approval: "等待人工审批",
    failed: "执行失败",
    skipped: "未配置 · 已跳过",
    retried: "已重试",
  };
  const statusColors: Record<string, string> = {
    running: "var(--accent)",
    completed: "var(--success)",
    waiting_approval: "var(--warning)",
    failed: "var(--danger)",
    skipped: "var(--muted-foreground)",
    retried: "var(--warning)",
  };
  const ring =
    data.activeStatus === "waiting_approval" || data.activeStatus === "retried"
      ? "ring-2 ring-[var(--warning)] border-[var(--warning)]"
      : data.activeStatus === "failed"
      ? "ring-2 ring-[var(--danger)] border-[var(--danger)]"
      : data.activeStatus === "completed"
      ? "ring-2 ring-[var(--success)] border-[var(--success)]"
      : data.activeStatus === "running"
      ? "ring-2 ring-[var(--accent)] border-[var(--accent)]"
      : selected
      ? "ring-2 ring-[var(--accent)] border-[var(--accent)]"
      : "border-[var(--border-strong)]";

  return (
    <div className={`min-w-[152px] rounded-lg border bg-[var(--bg-elevated)] px-3 py-2 shadow-sm text-left ${ring}`}>
      {data.nodeType !== "start" && <Handle type="target" position={Position.Left} className="!h-2.5 !w-2.5 !bg-[var(--accent)]" />}
      <div className="flex items-center gap-1.5 text-[10px] font-mono">
        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: meta.color }} />
        <span className="uppercase font-semibold text-[var(--text-muted)]">{meta.label}</span>
      </div>
      <div className="mt-0.5 max-w-[165px] truncate text-xs font-semibold text-[var(--text-primary)]">{data.label}</div>
      {data.activeStatus && (
        <div className="mt-1 text-[9px] font-medium" style={{ color: statusColors[data.activeStatus] ?? "var(--text-muted)" }}>
          {statusLabels[data.activeStatus] ?? data.activeStatus}
        </div>
      )}
      {data.nodeType !== "end" && <Handle type="source" position={Position.Right} className="!h-2.5 !w-2.5 !bg-[var(--accent)]" />}
    </div>
  );
}

const nodeTypes = { nexusNode: NexusNode };

interface SavedWorkflow {
  id: number; slug: string; name: string; category: string; description: string;
  isTemplate: boolean; nodesJson: Node<NexusNodeData>[]; edgesJson: Edge[];
}

export default function WorkflowLabPage() {
  const { user, setAuthOpen, setAssistantContext, toast } = useApp();
  const [templates, setTemplates] = useState<SavedWorkflow[]>([]);
  const [currentWfId, setCurrentWfId] = useState<number | undefined>(undefined);
  const [wfName, setWfName] = useState("企业 RAG + 路由 + 人工审批客服流");
  const [learningNote, setLearningNote] = useState("");
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<NexusNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [query, setQuery] = useState("请申请生产环境重启审批");
  const [running, setRunning] = useState(false);
  const [runId, setRunId] = useState<number | null>(null);
  const [runStatus, setRunStatus] = useState<string>("");
  const [logs, setLogs] = useState<WfLogEntry[]>([]);
  const [runState, setRunState] = useState<Record<string, unknown>>({});
  const [approvalComment, setApprovalComment] = useState("已核验变更单，同意继续执行");
  const [codeModalOpen, setCodeModalOpen] = useState(false);
  const codeDialogRef = useRef<HTMLDivElement>(null);
  const codeTriggerRef = useRef<HTMLButtonElement>(null);
  const [rightTab, setRightTab] = useState<"logs" | "config" | "state">("logs");

  const loadWorkflow = useCallback((wf: SavedWorkflow) => {
    setCurrentWfId(wf.isTemplate ? undefined : wf.id);
    setWfName(wf.name);
    setLearningNote(wf.description || "");
    setNodes(wf.nodesJson || []);
    setEdges(wf.edgesJson || []);
    setSelectedNodeId(null);
    setLogs([]);
    setRunStatus("");
    setRunId(null);
  }, [setNodes, setEdges]);

  const fetchList = useCallback(async (autoPick = false) => {
    try {
      const res = await fetch("/api/workflows", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const d = await res.json();
      setTemplates(d.workflows || []);
      if (autoPick && d.workflows?.[0]) loadWorkflow(d.workflows[0]);
    } catch (error) {
      console.error("Failed to load workflow templates", error);
    }
  }, [loadWorkflow]);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "workflow", title: "Agent 工作流实验室" });
    const timer = window.setTimeout(() => { void fetchList(true); }, 0);
    return () => window.clearTimeout(timer);
  }, [setAssistantContext, fetchList]);

  useEffect(() => {
    if (!codeModalOpen) return;
    const trigger = codeTriggerRef.current;
    codeDialogRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setCodeModalOpen(false);
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      trigger?.focus();
    };
  }, [codeModalOpen]);

  const onConnect = useCallback(
    (connection: Connection) => setEdges((eds) => addEdge({ ...connection, label: "" }, eds)),
    [setEdges]
  );

  const addNodeOfType = (nodeType: string, zh: string) => {
    let suffix = nodes.length + 1;
    while (nodes.some((node) => node.id === `n_${suffix}`)) suffix++;
    const id = `n_${suffix}`;
    const column = (nodes.length % 4) + 1;
    const row = Math.floor(nodes.length / 4);
    const newNode: Node<NexusNodeData> = {
      id,
      type: "nexusNode",
      position: { x: 220 + column * 210, y: 60 + row * 130 },
      data: { nodeType, label: zh || nodeType, config: {} },
    };
    setNodes((current) => [...current, newNode]);
    setSelectedNodeId(id);
    setRightTab("config");
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const paintNodeStatuses = useCallback((logList: WfLogEntry[]) => {
    const map = new Map<string, string>();
    for (const l of logList) map.set(l.nodeId, l.status);
    setNodes((nds) =>
      nds.map((n) => ({ ...n, data: { ...n.data, activeStatus: map.get(n.id) } }))
    );
  }, [setNodes]);

  const runGraph = async () => {
    if (nodes.length === 0) { toast("请先添加节点", "error"); return; }
    setRunning(true);
    setRightTab("logs");
    setRunId(null);
    setRunStatus("running");
    setLogs([]);
    setRunState({ query, status: "running" });
    setNodes((current) => current.map((node) => ({ ...node, data: { ...node.data, activeStatus: undefined } })));

    try {
      const res = await fetch("/api/workflows/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowId: currentWfId, workflowName: wfName, nodes, edges, query, stream: true }),
      });
      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        throw new Error(error.error || "执行失败");
      }
      if (!res.body) throw new Error("浏览器未能建立工作流执行流");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedLogs: WfLogEntry[] = [];
      let streamedState: Record<string, unknown> = { query, status: "running" };
      let receivedDone = false;
      let finalStatus = "";
      let skippedNodes = 0;

      const handleLine = (line: string) => {
        const event = JSON.parse(line) as {
          type: string;
          nodeId?: string;
          log?: WfLogEntry;
          run?: { id: number };
          result?: { status: string; logs: WfLogEntry[]; state: Record<string, unknown> };
          error?: string;
        };
        if (event.type === "error") throw new Error(event.error || "执行工作流失败");
        if (event.type === "node_started" && event.nodeId) {
          setNodes((current) => current.map((node) => node.id === event.nodeId
            ? { ...node, data: { ...node.data, activeStatus: "running" } }
            : node));
          return;
        }
        if (event.type === "node_log" && event.log) {
          streamedLogs = [...streamedLogs, event.log];
          setLogs(streamedLogs);
          streamedState = { ...streamedState, ...event.log.stateDiff };
          setRunState(streamedState);
          paintNodeStatuses(streamedLogs);
          if (event.log.status === "waiting_approval") setRunStatus("waiting_approval");
          return;
        }
        if (event.type === "done" && event.run && event.result) {
          receivedDone = true;
          finalStatus = event.result.status;
          skippedNodes = event.result.logs.filter((log) => log.status === "skipped").length;
          setRunId(event.run.id);
          setRunStatus(event.result.status);
          setLogs(event.result.logs);
          setRunState({ ...event.result.state, status: event.result.status });
          paintNodeStatuses(event.result.logs);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        let newline = buffer.indexOf("\n");
        while (newline >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (line) handleLine(line);
          newline = buffer.indexOf("\n");
        }
        if (done) break;
      }
      if (buffer.trim()) handleLine(buffer.trim());
      if (!receivedDone) throw new Error("工作流执行流提前结束，未收到最终运行状态");

      if (finalStatus === "waiting_approval") {
        toast("已挂起在人工审批节点（Checkpoint 已持久化），请在右侧审批", "info");
      } else if (finalStatus === "completed") {
        toast(skippedNodes ? `工作流已完成；${skippedNodes} 个未配置节点被明确跳过` : "工作流执行完成", skippedNodes ? "info" : "success");
      } else {
        toast(`工作流状态：${finalStatus}`, "error");
      }
    } catch (error) {
      console.error("Workflow execution failed", error);
      setRunStatus("failed");
      toast(error instanceof Error ? error.message : "执行工作流失败", "error");
    } finally {
      setRunning(false);
    }
  };

  const handleApproval = async (decision: "approved" | "rejected") => {
    if (!runId) return;
    setRunning(true);
    try {
      const res = await fetch(`/api/workflows/runs/${runId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, comment: approvalComment, nodes, edges }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "审批失败");
      setRunStatus(d.result.status);
      setLogs(d.result.logs || []);
      setRunState(d.result.state || {});
      paintNodeStatuses(d.result.logs || []);
      toast(
        decision === "approved" ? "审批通过，已从 Checkpoint 恢复执行" : "审批已驳回，流程终止",
        decision === "approved" ? "success" : "info"
      );
    } catch (error) {
      console.error("Workflow approval failed", error);
      toast(error instanceof Error ? error.message : "审批失败", "error");
    } finally {
      setRunning(false);
    }
  };

  const saveWorkflow = async () => {
    if (!user) { setAuthOpen(true); toast("请先登录后保存自定义工作流", "info"); return; }
    const res = await fetch("/api/workflows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: currentWfId,
        name: wfName.trim() || "未命名工作流",
        description: learningNote.slice(0, 400),
        nodesJson: nodes.map((n) => ({ ...n, data: { ...n.data, activeStatus: undefined } })),
        edgesJson: edges,
      }),
    });
    const d = await res.json();
    if (!res.ok) { toast(d.error || "保存失败", "error"); return; }
    setCurrentWfId(d.workflow.id);
    toast(`已保存工作流「${d.workflow.name}」`, "success");
    fetchList(false);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ name: wfName, learningNote, nodes, edges }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${wfName || "workflow"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
        setWfName(parsed.name || file.name);
        setLearningNote(typeof parsed.learningNote === "string" ? parsed.learningNote.slice(0, 400) : "");
        setNodes(parsed.nodes);
        setEdges(parsed.edges);
        setCurrentWfId(undefined);
        toast("工作流 JSON 导入成功", "success");
      }
    } catch {
      toast("JSON 格式无效", "error");
    }
  };

  const langGraphCode = useMemo(
    () => generateLangGraphCode(wfName, nodes as unknown as WfNode[], edges as unknown as WfEdge[]),
    [wfName, nodes, edges]
  );

  return (
    <div className="flex min-h-[calc(100dvh-4rem)] flex-col bg-[var(--bg-canvas)] lg:h-[calc(100dvh-4rem)] lg:overflow-hidden">
      <h1 className="sr-only">Agent 工作流实验室</h1>
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Link href="/labs" className="text-[var(--text-muted)] hover:text-[var(--accent-text)]">实验室 /</Link>
          <input aria-label="工作流名称" value={wfName} onChange={(e) => setWfName(e.target.value)} className="w-56 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 font-semibold text-[var(--text-primary)]" />
          <input aria-label="工作流描述或学习备注" value={learningNote} onChange={(e) => setLearningNote(e.target.value)} maxLength={400} placeholder="描述 / 学习备注" className="w-40 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[10px]" />
          <select
            aria-label="切换工作流模板或已保存工作流"
            value=""
            onChange={(e) => {
              const found = templates.find((t) => String(t.id) === e.target.value);
              if (found) loadWorkflow(found);
            }}
            className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-xs"
          >
            <option value="">切换模板 / 已保存 ({templates.length})</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.isTemplate ? "[模板] " : "[我的] "}{t.name}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input aria-label="工作流测试输入" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="测试输入..." className="w-48 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-xs" />
          {runStatus && <span className="rounded border border-[var(--border-default)] px-2 py-1 font-mono text-[10px] text-[var(--text-secondary)]">状态：{({ running: "执行中", completed: "已完成", waiting_approval: "待审批", failed: "失败", rejected: "已驳回", cancelled: "已取消" } as Record<string, string>)[runStatus] ?? runStatus}</span>}
          <button type="button" disabled={running} onClick={runGraph} className="inline-flex items-center gap-1 rounded bg-[var(--accent)] px-3 py-1.5 font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] disabled:opacity-60">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} 运行
          </button>
          <button type="button" onClick={saveWorkflow} className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 hover:border-[var(--accent)]">
            <Save className="h-3.5 w-3.5" /> 保存
          </button>
          <button ref={codeTriggerRef} type="button" onClick={() => setCodeModalOpen(true)} className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-[var(--accent-text)]">
            <Code2 className="h-3.5 w-3.5" /> 导出 LangGraph
          </button>
          <button type="button" onClick={exportJson} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1.5" title="导出 JSON" aria-label="导出工作流 JSON"><Download className="h-3.5 w-3.5" /></button>
          <label className="cursor-pointer rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1.5 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--focus-ring)]" title="导入 JSON">
            <Upload aria-hidden="true" className="h-3.5 w-3.5" />
            <span className="sr-only">导入工作流 JSON</span>
            <input type="file" accept=".json" onChange={importJson} aria-label="导入工作流 JSON 文件" className="sr-only" />
          </label>
        </div>
      </div>

      {/* 3-Pane Editor */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Left Palette (17 node types) */}
        <aside className="max-h-[210px] w-full shrink-0 overflow-y-auto border-b border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 lg:max-h-none lg:w-[205px] lg:border-b-0 lg:border-r">
          <div className="mb-2 text-[11px] font-semibold text-[var(--text-muted)]">节点库（点击添加 · 17 类）</div>
          <div className="grid grid-cols-3 lg:grid-cols-1 gap-1">
            {WORKFLOW_NODE_TYPES.map((nt) => (
              <button
                key={nt.type}
                type="button"
                onClick={() => addNodeOfType(nt.type, `${nt.label} ${nt.zh}`)}
                className="flex items-center justify-between gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-left text-[11px] hover:border-[var(--accent)] transition-colors"
              >
                <span className="flex items-center gap-1.5 truncate">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: nt.color }} />
                  <span className="truncate font-medium text-[var(--text-primary)]">{nt.label}</span>
                  <span className="hidden lg:inline text-[10px] text-[var(--text-muted)] truncate">{nt.zh}</span>
                </span>
                <Plus className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
              </button>
            ))}
          </div>
        </aside>

        {/* Center React Flow Canvas */}
        <div className="h-[340px] min-w-0 shrink-0 lg:h-auto lg:flex-1">
          <ReactFlow
            className="ai-workflow-canvas"
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_e, node) => { setSelectedNodeId(node.id); setRightTab("config"); }}
            fitView
          >
            <Background gap={18} size={1} />
            <Controls />
            <MiniMap className="max-sm:max-w-28 max-sm:max-h-20" pannable zoomable />
          </ReactFlow>
        </div>

        {/* Right Inspector: Logs / Config / State */}
        <aside className="flex h-[360px] w-full min-h-0 shrink-0 flex-col border-t border-[var(--border-default)] bg-[var(--bg-surface)] lg:h-auto lg:w-[340px] lg:border-l lg:border-t-0">
          <div className="grid grid-cols-3 border-b border-[var(--border-default)] p-1 text-xs">
            {[
              { id: "logs", label: `执行日志 (${logs.length})` },
              { id: "config", label: "节点配置" },
              { id: "state", label: "State 快照" },
            ].map((t) => (
              <button key={t.id} type="button" aria-pressed={rightTab === t.id} onClick={() => setRightTab(t.id as typeof rightTab)} className={`rounded py-1.5 font-medium ${rightTab === t.id ? "bg-[var(--bg-canvas)] text-[var(--accent-text)] shadow-xs" : "text-[var(--text-muted)]"}`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            {runStatus === "waiting_approval" && (
              <div className="space-y-2 rounded-lg border border-[var(--warning)] bg-[var(--warning-soft)] p-3">
                <div className="flex items-center gap-1.5 font-semibold text-[var(--warning)]">
                  <ShieldAlert className="h-4 w-4" /> 待人工审批 (Checkpoint 已保存)
                </div>
                <input aria-label="审批备注" value={approvalComment} onChange={(e) => setApprovalComment(e.target.value)} className="w-full rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 py-1 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={running} onClick={() => handleApproval("approved")} className="rounded bg-[var(--success-action)] py-1.5 font-medium text-[var(--accent-foreground)] hover:bg-[var(--success-action-hover)] disabled:opacity-60">✓ 批准并恢复</button>
                  <button type="button" disabled={running} onClick={() => handleApproval("rejected")} className="rounded border border-[var(--danger)] bg-[var(--danger-soft)] py-1.5 font-medium text-[var(--danger)] hover:opacity-90 disabled:opacity-60">✕ 驳回终止</button>
                </div>
              </div>
            )}

            {rightTab === "logs" && (
              <>
                <div className="rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] p-2 text-[10.5px] text-[var(--text-muted)]">
                  本地教学 Runtime 按节点实际运行并逐步更新画布；输入含「审批/重启」会暂停等待人工确认，含「SQL/统计」使用明确标注的本地 Fixture，其它走真实执行的本地教学 RAG。未配置模型、数据库、MCP、Python 沙箱或 HTTP Connector 时不会伪造外部结果。
                </div>
                {logs.map((l) => (
                  <div key={l.step} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                        {l.status === "completed" && <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />}
                        {l.status === "waiting_approval" && <Clock className="h-3.5 w-3.5 text-[var(--warning)]" />}
                        {l.status === "failed" && <XCircle className="h-3.5 w-3.5 text-[var(--danger)]" />}
                        {l.status === "skipped" && <ShieldAlert className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
                        #{l.step} {l.label}
                      </span>
                      <span className="whitespace-nowrap font-mono text-[10px] text-[var(--text-muted)]">{l.durationMs.toFixed(3)} ms</span>
                    </div>
                    {l.plan && <p className="text-[10.5px] text-[var(--accent-text)]">公开计划：{l.plan}</p>}
                    {l.toolCall && <code className="block truncate rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px]">{l.toolCall}</code>}
                    <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">{l.output}</p>
                    {l.executionMode && <p className="text-[9px] text-[var(--text-muted)]">执行类型：{({ local_compute: "本地计算", local_fixture: "本地教学数据", extractive_teaching: "抽取式教学输出", unconfigured: "未配置连接器" } as Record<string, string>)[l.executionMode] ?? l.executionMode}</p>}
                  </div>
                ))}
                {logs.length === 0 && <p className="py-10 text-center text-[var(--text-muted)]">点击顶部「运行」逐节点执行工作流。节点卡片会同步显示运行中、完成、待审批、失败或跳过状态。</p>}
              </>
            )}

            {rightTab === "config" && (
              selectedNode ? (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="workflow-node-label" className="mb-1 block text-[11px] text-[var(--text-muted)]">节点显示名称</label>
                    <input
                      id="workflow-node-label"
                      value={selectedNode.data.label}
                      onChange={(e) => setNodes((nds) => nds.map((n) => n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n))}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                    />
                  </div>
                  <div className="rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] p-2 font-mono text-[11px]">
                    ID: {selectedNode.id} · Type: {selectedNode.data.nodeType}
                  </div>
                  <div>
                    <label htmlFor="workflow-node-config" className="mb-1 block text-[11px] text-[var(--text-muted)]">参数 JSON 配置</label>
                    <textarea
                      id="workflow-node-config"
                      rows={6}
                      value={JSON.stringify(selectedNode.data.config || {}, null, 2)}
                      onChange={(e) => {
                        try {
                          const parsed = JSON.parse(e.target.value);
                          setNodes((nds) => nds.map((n) => n.id === selectedNode.id ? { ...n, data: { ...n.data, config: parsed } } : n));
                        } catch { /* wait until valid */ }
                      }}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 font-mono text-[11px]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                      setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                      setSelectedNodeId(null);
                    }}
                    className="inline-flex w-full items-center justify-center gap-1 rounded border border-[var(--danger)] bg-[var(--danger-soft)] py-1.5 text-[var(--danger)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> 删除此节点
                  </button>
                </div>
              ) : <p className="py-10 text-center text-[var(--text-muted)]">点击画布中任意节点编辑参数。</p>
            )}

            {rightTab === "state" && (
              <pre className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[10.5px] whitespace-pre-wrap break-all">
                {JSON.stringify(Object.fromEntries(Object.entries(runState).filter(([k]) => k !== "_graphSnapshot")), null, 2)}
              </pre>
            )}
          </div>
        </aside>
      </div>

      {/* LangGraph Code Modal */}
      {codeModalOpen && (
        <div className="nx-backdrop fixed inset-0 z-[80] flex items-center justify-center p-4" onClick={() => setCodeModalOpen(false)}>
          <div ref={codeDialogRef} role="dialog" aria-modal="true" aria-labelledby="workflow-code-dialog-title" tabIndex={-1} className="nx-overlay w-full max-w-3xl p-4 shadow-md space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 id="workflow-code-dialog-title" className="text-sm font-bold">自动生成的 LangGraph Python StateGraph 代码</h2>
              <button type="button" onClick={() => setCodeModalOpen(false)} className="rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]">关闭</button>
            </div>
            <CodeBlock code={langGraphCode} language="python" title="workflow_graph.py" env="langgraph>=0.2.0" maxHeight="max-h-[65vh]" />
          </div>
        </div>
      )}
    </div>
  );
}
