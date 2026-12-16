"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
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
  const meta = TYPE_MAP.get(data.nodeType) ?? { label: data.nodeType, zh: "", color: "#2563eb" };
  const ring =
    data.activeStatus === "waiting_approval"
      ? "ring-2 ring-amber-500 border-amber-500"
      : data.activeStatus === "completed"
      ? "ring-2 ring-emerald-500 border-emerald-500"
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
      <div className="mt-0.5 text-xs font-semibold text-[var(--text-primary)] truncate max-w-[165px]">{data.label}</div>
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
  const [rightTab, setRightTab] = useState<"logs" | "config" | "state">("logs");

  const loadWorkflow = useCallback((wf: SavedWorkflow) => {
    setCurrentWfId(wf.isTemplate ? undefined : wf.id);
    setWfName(wf.name);
    setNodes(wf.nodesJson || []);
    setEdges(wf.edgesJson || []);
    setSelectedNodeId(null);
    setLogs([]);
    setRunStatus("");
    setRunId(null);
  }, [setNodes, setEdges]);

  const fetchList = useCallback(async (autoPick = false) => {
    const res = await fetch("/api/workflows", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setTemplates(d.workflows || []);
      if (autoPick && d.workflows?.[0]) loadWorkflow(d.workflows[0]);
    }
  }, [loadWorkflow]);

  useEffect(() => {
    setAssistantContext({ type: "lab", slug: "workflow", title: "Agent 工作流实验室" });
    fetchList(true);
  }, [setAssistantContext, fetchList]);

  const onConnect = useCallback(
    (connection: Connection) => setEdges((eds) => addEdge({ ...connection, label: "" }, eds)),
    [setEdges]
  );

  const addNodeOfType = (nodeType: string, zh: string) => {
    const id = `n_${Date.now().toString(36)}`;
    const newNode: Node<NexusNodeData> = {
      id,
      type: "nexusNode",
      position: { x: 280 + Math.round(Math.random() * 240), y: 80 + Math.round(Math.random() * 200) },
      data: { nodeType, label: zh || nodeType, config: {} },
    };
    setNodes((nds) => [...nds, newNode]);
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
    try {
      const res = await fetch("/api/workflows/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workflowId: currentWfId, workflowName: wfName, nodes, edges, query }),
      });
      const d = await res.json();
      if (!res.ok) { toast(d.error || "执行失败", "error"); return; }
      setRunId(d.run.id);
      setRunStatus(d.result.status);
      setLogs(d.result.logs || []);
      setRunState(d.result.state || {});
      paintNodeStatuses(d.result.logs || []);
      if (d.result.status === "waiting_approval") {
        toast("已挂起在人工审批节点（Checkpoint 已持久化），请在右侧审批", "info");
      } else {
        toast("工作流执行完成", "success");
      }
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
      if (!res.ok) { toast(d.error || "审批失败", "error"); return; }
      setRunStatus(d.result.status);
      setLogs(d.result.logs || []);
      setRunState(d.result.state || {});
      paintNodeStatuses(d.result.logs || []);
      toast(decision === "approved" ? "审批通过，已从 Checkpoint 恢复并完成" : "审批已驳回，流程终止", "success");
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
    const blob = new Blob([JSON.stringify({ name: wfName, nodes, edges }, null, 2)], { type: "application/json" });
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
    <div className="flex flex-col h-[calc(100vh-3.5rem)] overflow-hidden bg-[var(--bg-canvas)]">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Link href="/labs" className="text-[var(--text-muted)] hover:text-[var(--accent-text)]">实验室 /</Link>
          <input value={wfName} onChange={(e) => setWfName(e.target.value)} className="w-56 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 font-semibold text-[var(--text-primary)]" />
          <select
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
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="测试输入..." className="w-48 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-xs" />
          <button type="button" disabled={running} onClick={runGraph} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700 disabled:opacity-60">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />} 运行
          </button>
          <button type="button" onClick={saveWorkflow} className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 hover:border-[var(--accent)]">
            <Save className="h-3.5 w-3.5" /> 保存
          </button>
          <button type="button" onClick={() => setCodeModalOpen(true)} className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/50 bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-[var(--accent-text)]">
            <Code2 className="h-3.5 w-3.5" /> 导出 LangGraph
          </button>
          <button type="button" onClick={exportJson} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1.5" title="导出 JSON"><Download className="h-3.5 w-3.5" /></button>
          <label className="cursor-pointer rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-1.5" title="导入 JSON">
            <Upload className="h-3.5 w-3.5" />
            <input type="file" accept=".json" onChange={importJson} className="hidden" />
          </label>
        </div>
      </div>

      {/* 3-Pane Editor */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Left Palette (17 node types) */}
        <aside className="w-full lg:w-[205px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-surface)]/70 p-2.5 overflow-y-auto">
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
        <div className="flex-1 min-h-[340px] min-w-0">
          <ReactFlow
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
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        {/* Right Inspector: Logs / Config / State */}
        <aside className="w-full lg:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col min-h-0">
          <div className="grid grid-cols-3 border-b border-[var(--border-default)] p-1 text-xs">
            {[
              { id: "logs", label: `执行日志 (${logs.length})` },
              { id: "config", label: "节点配置" },
              { id: "state", label: "State 快照" },
            ].map((t) => (
              <button key={t.id} type="button" onClick={() => setRightTab(t.id as typeof rightTab)} className={`rounded py-1.5 font-medium ${rightTab === t.id ? "bg-[var(--bg-canvas)] text-[var(--accent-text)] shadow-xs" : "text-[var(--text-muted)]"}`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 text-xs">
            {runStatus === "waiting_approval" && (
              <div className="rounded-lg border border-amber-400 bg-amber-50 p-3 dark:bg-amber-950/50 space-y-2">
                <div className="flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
                  <ShieldAlert className="h-4 w-4" /> 待人工审批 (Checkpoint 已保存)
                </div>
                <input value={approvalComment} onChange={(e) => setApprovalComment(e.target.value)} className="w-full rounded border border-amber-300 bg-[var(--bg-canvas)] px-2 py-1 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={running} onClick={() => handleApproval("approved")} className="rounded bg-emerald-600 py-1.5 font-medium text-white hover:bg-emerald-700">✓ 批准并恢复</button>
                  <button type="button" disabled={running} onClick={() => handleApproval("rejected")} className="rounded bg-rose-600 py-1.5 font-medium text-white hover:bg-rose-700">✕ 驳回终止</button>
                </div>
              </div>
            )}

            {rightTab === "logs" && (
              <>
                <div className="rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] p-2 text-[10.5px] text-[var(--text-muted)]">
                  提示：输入含「审批/重启」将路由至人工审批暂停；含「SQL/统计」将走只读问数；其它走混合 RAG。
                </div>
                {logs.map((l) => (
                  <div key={l.step} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)] inline-flex items-center gap-1">
                        {l.status === "completed" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                        {l.status === "waiting_approval" && <Clock className="h-3.5 w-3.5 text-amber-500" />}
                        {l.status === "failed" && <XCircle className="h-3.5 w-3.5 text-rose-500" />}
                        #{l.step} {l.label}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">{l.durationMs}ms</span>
                    </div>
                    {l.plan && <p className="text-[10.5px] text-indigo-600 dark:text-indigo-400">计划：{l.plan}</p>}
                    {l.toolCall && <code className="block rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] truncate">{l.toolCall}</code>}
                    <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">{l.output}</p>
                  </div>
                ))}
                {logs.length === 0 && <p className="py-10 text-center text-[var(--text-muted)]">点击顶部「运行」查看节点级执行日志（教学模拟执行）。</p>}
              </>
            )}

            {rightTab === "config" && (
              selectedNode ? (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-muted)]">节点显示名称</label>
                    <input
                      value={selectedNode.data.label}
                      onChange={(e) => setNodes((nds) => nds.map((n) => n.id === selectedNode.id ? { ...n, data: { ...n.data, label: e.target.value } } : n))}
                      className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5"
                    />
                  </div>
                  <div className="rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] p-2 font-mono text-[11px]">
                    ID: {selectedNode.id} · Type: {selectedNode.data.nodeType}
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-[var(--text-muted)]">参数 JSON 配置</label>
                    <textarea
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
                    className="inline-flex w-full items-center justify-center gap-1 rounded border border-rose-300 bg-rose-50 py-1.5 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300"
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
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4" onClick={() => setCodeModalOpen(false)}>
          <div className="w-full max-w-3xl rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 shadow-md space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">自动生成的 LangGraph Python StateGraph 代码</h2>
              <button type="button" onClick={() => setCodeModalOpen(false)} className="rounded px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]">关闭</button>
            </div>
            <CodeBlock code={langGraphCode} language="python" title="workflow_graph.py" env="langgraph>=0.2.0" maxHeight="max-h-[65vh]" />
          </div>
        </div>
      )}
    </div>
  );
}
