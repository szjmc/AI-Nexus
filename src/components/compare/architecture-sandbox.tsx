"use client";

import { useCallback, useMemo, useState, useSyncExternalStore, type ChangeEvent } from "react";
import {
  addEdge,
  Background,
  Controls,
  Handle,

  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
} from "@xyflow/react";
import { AlertTriangle, ArrowDownToLine, Boxes, GitBranch, Plus, RotateCcw, Save, ShieldCheck, Trash2, Waypoints } from "lucide-react";
import { getComparisonItemLabel, type ComparisonRecord } from "@/lib/compare-data";
import type { ComparisonRecommendationResult } from "@/lib/compare-recommendations";
import { traceArchitecture } from "@/lib/architecture-trace";

type SandboxNodeData = {
  label: string;
  kind: "input" | "technology" | "custom" | "output";
  candidateIndex?: number;
  note: string;
};
type SandboxNode = Node<SandboxNodeData, "sandboxNode">;
type TemplateName = "alternatives" | "blank";
type SavedGraph = { nodes: SandboxNode[]; edges: Edge[] };

interface ArchitectureSandboxProps {
  comparison: ComparisonRecord;
  selectedCandidates: [number, number];
  recommendation: ComparisonRecommendationResult | null;
}

let localIdCounter = 0;
function newId(prefix: string): string {
  localIdCounter += 1;
  return `${prefix}-${Date.now()}-${localIdCounter}`;
}

function makeCandidateNode(comparison: ComparisonRecord, candidateIndex: number, x: number, y: number): SandboxNode {
  const item = comparison.itemsJson[candidateIndex];
  return {
    id: `candidate-${candidateIndex}-${x}`,
    type: "sandboxNode",
    position: { x, y },
    data: {
      label: getComparisonItemLabel(item, candidateIndex),
      kind: "technology",
      candidateIndex,
      note: String(item.positioning || "补充组件的输入、输出和职责。"),
    },
  };
}

function makeAlternativeGraph(comparison: ComparisonRecord, candidateIndexes: number[]): SavedGraph {
  const unique = [...new Set(candidateIndexes.filter((index) => index >= 0 && index < comparison.itemsJson.length))].slice(0, 2);
  const indexes = unique.length ? unique : [0];
  const nodes: SandboxNode[] = [
    { id: "input", type: "sandboxNode", position: { x: 40, y: 190 }, data: { label: "业务请求 / 输入", kind: "input", note: "描述任务、数据与访问边界。" } },
    ...indexes.map((index, lane) => makeCandidateNode(comparison, index, 310, indexes.length === 1 ? 190 : 82 + lane * 220)),
    { id: "output", type: "sandboxNode", position: { x: 610, y: 190 }, data: { label: "校验 / 输出", kind: "output", note: "由团队补充验收、引用和失败处理约束。" } },
  ];
  const edges: Edge[] = indexes.flatMap((index, lane) => {
    const id = `candidate-${index}-${310}`;
    return [
      { id: `in-${index}`, source: "input", target: id, label: `候选路径 ${String.fromCharCode(65 + lane)}`, type: "smoothstep" },
      { id: `out-${index}`, source: id, target: "output", type: "smoothstep" },
    ];
  });
  return { nodes, edges };
}

function makeBlankGraph(): SavedGraph {
  return {
    nodes: [
      { id: "input", type: "sandboxNode", position: { x: 40, y: 190 }, data: { label: "业务请求 / 输入", kind: "input", note: "填写输入范围与数据访问约束。" } },
      { id: "output", type: "sandboxNode", position: { x: 610, y: 190 }, data: { label: "验收 / 输出", kind: "output", note: "填写输出验证、拒答或回滚条件。" } },
    ],
    edges: [],
  };
}

function makeCombinationGraph(comparison: ComparisonRecord, candidateIndexes: number[], rationale: string): SavedGraph {
  const indexes = [...new Set(candidateIndexes.filter((index) => comparison.itemsJson[index]))].slice(0, 4);
  if (indexes.length < 2) return makeAlternativeGraph(comparison, indexes);
  const nodes: SandboxNode[] = [
    { id: "input", type: "sandboxNode", position: { x: 20, y: 210 }, data: { label: "业务请求 / 输入", kind: "input", note: "填写请求、权限和数据边界。" } },
    ...indexes.map((index, order) => {
      const node = makeCandidateNode(comparison, index, 280 + order * 250, 210);
      return { ...node, id: `combination-${index}`, data: { ...node.data, note: `${rationale} 本组合由专题规则建议；请核对具体版本、API 与运行边界。` } };
    }),
    { id: "output", type: "sandboxNode", position: { x: 330 + indexes.length * 250, y: 210 }, data: { label: "校验 / 输出", kind: "output", note: "由团队定义验收、异常分支和审计要求。" } },
  ];
  const edges: Edge[] = [
    { id: "combination-in", source: "input", target: `combination-${indexes[0]}`, type: "smoothstep" },
    ...indexes.slice(0, -1).map((index, order) => ({ id: `combination-link-${index}`, source: `combination-${index}`, target: `combination-${indexes[order + 1]}`, label: "显式组合建议", type: "smoothstep" as const })),
    { id: "combination-out", source: `combination-${indexes[indexes.length - 1]}`, target: "output", type: "smoothstep" },
  ];
  return { nodes, edges };
}

const ARCHITECTURE_STORE_EVENT = "ai-nexus-architecture-graph-change";
const memoryArchitectureGraphs = new Map<string, string>();

function readSavedGraph(storageKey: string) {
  try { return localStorage.getItem(storageKey) ?? memoryArchitectureGraphs.get(storageKey) ?? ""; }
  catch { return memoryArchitectureGraphs.get(storageKey) ?? ""; }
}

function usePersistentGraph(storageKey: string, fallback: SavedGraph): [SavedGraph, (next: SavedGraph | ((current: SavedGraph) => SavedGraph)) => void] {
  const subscribe = useCallback((listener: () => void) => {
    if (typeof window === "undefined") return () => {};
    window.addEventListener("storage", listener);
    window.addEventListener(ARCHITECTURE_STORE_EVENT, listener);
    return () => {
      window.removeEventListener("storage", listener);
      window.removeEventListener(ARCHITECTURE_STORE_EVENT, listener);
    };
  }, []);
  const getSnapshot = useCallback(() => readSavedGraph(storageKey), [storageKey]);
  const savedJson = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const graph = useMemo(() => {
    try {
      const saved = JSON.parse(savedJson) as unknown;
      return validSavedGraph(saved) ? saved : fallback;
    } catch {
      return fallback;
    }
  }, [fallback, savedJson]);
  const updateGraph = useCallback((next: SavedGraph | ((current: SavedGraph) => SavedGraph)) => {
    if (typeof window === "undefined") return;
    let current = fallback;
    try {
      const saved = JSON.parse(readSavedGraph(storageKey) || "null") as unknown;
      if (validSavedGraph(saved)) current = saved;
    } catch { /* use the workspace template as the baseline */ }
    const updated = typeof next === "function" ? next(current) : next;
    const serialized = JSON.stringify(updated);
    try {
      localStorage.setItem(storageKey, serialized);
      memoryArchitectureGraphs.delete(storageKey);
    } catch {
      memoryArchitectureGraphs.set(storageKey, serialized);
    }
    window.dispatchEvent(new Event(ARCHITECTURE_STORE_EVENT));
  }, [fallback, storageKey]);
  return [graph, updateGraph];
}

function validSavedGraph(value: unknown): value is SavedGraph {
  if (!value || typeof value !== "object") return false;
  const graph = value as Partial<SavedGraph>;
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return false;
  const nodeIds = new Set<string>();
  const nodesAreValid = graph.nodes.every((node) => {
    if (!node || typeof node.id !== "string" || nodeIds.has(node.id) || !node.position || !Number.isFinite(node.position.x) || !Number.isFinite(node.position.y) || !node.data || typeof node.data.label !== "string") return false;
    if (!["input", "technology", "custom", "output"].includes(node.data.kind)) return false;
    if (typeof node.data.note !== "string") return false;
    if (node.data.kind === "technology" && !Number.isInteger(node.data.candidateIndex)) return false;
    nodeIds.add(node.id);
    return true;
  });
  if (!nodesAreValid) return false;
  const edgeIds = new Set<string>();
  return graph.edges.every((edge) => edge && typeof edge.id === "string" && !edgeIds.has(edge.id) && typeof edge.source === "string" && nodeIds.has(edge.source) && typeof edge.target === "string" && nodeIds.has(edge.target) && edge.source !== edge.target && (edge.type === undefined || typeof edge.type === "string") && (edge.label === undefined || typeof edge.label === "string") && (edgeIds.add(edge.id), true));
}

const nodeTypes = { sandboxNode: SandboxFlowNode };

function makeToolChain(comparison: ComparisonRecord) {
  const graph = makeCombinationGraph(comparison, [0, 1], "");
  const labels = ["计算 128 + 256", "Function Calling", "MCP 客户端与服务端", "返回计算结果"];
  const notes = ["用户提交算式。", "模型提出调用 calculator，参数为算式。", "应用校验参数和权限，通过 MCP 客户端调用计算器服务。", "应用校验返回结果，再交给模型生成回复。"];
  graph.nodes.forEach((node, i) => {
    node.data = { ...node.data, label: labels[i], note: notes[i] };
    node.position = { x: 36 + i * 255, y: 120 };
  });
  graph.edges.forEach(edge => { edge.label = undefined; });
  return graph;
}

export function ArchitectureSandbox({ comparison, selectedCandidates, recommendation }: ArchitectureSandboxProps) {
  const storageKey = `ai-nexus-architecture-sandbox:${comparison.slug}`;
  const toolTopic = comparison.slug === "function-calling-vs-mcp" && comparison.itemsJson.length === 2;
  const initial = useMemo(() => toolTopic ? makeToolChain(comparison) : makeAlternativeGraph(comparison, selectedCandidates), [comparison, selectedCandidates, toolTopic]);
  const [graph, updateGraph] = usePersistentGraph(storageKey, initial);
  const { nodes, edges } = graph;
  const [selectedNodeId, setSelectedNodeId] = useState<string | null | undefined>(undefined);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [customLabel, setCustomLabel] = useState("");
  const [candidateToAdd, setCandidateToAdd] = useState(String(selectedCandidates[0] ?? 0));
  const selectedNode = selectedNodeId === undefined
    ? nodes.find((node) => node.data.kind === "technology") ?? nodes[0] ?? null
    : nodes.find((node) => node.id === selectedNodeId) ?? null;
  const selectedCandidateNames = selectedCandidates.map((index) => getComparisonItemLabel(comparison.itemsJson[index] ?? {}, index));
  const [disabledId, setDisabledId] = useState("");
  const [templateRevision, setTemplateRevision] = useState(0);
  const components = nodes.filter(n => n.data.kind === "technology" || n.data.kind === "custom");
  const unavailable = components.find(n => n.id === disabledId);
  const baseline = traceArchitecture(nodes, edges);
  const preview = unavailable ? traceArchitecture(nodes, edges, unavailable.id) : baseline;
  const describe = (ids: string[]) => ids.map(id => nodes.find(n => n.id === id)?.data.label || "未命名组件").join(" → ");
  const displayedEdges = edges.map(edge => {
    const used = preview.path.some((id, i) => id === edge.source && preview.path[i+1] === edge.target);
    const selected = edge.id === selectedEdgeId;
    return { ...edge, selected, style: { strokeWidth: selected || used ? 2.5 : 1.5,
      stroke: selected ? "var(--accent-text)" : used ? "var(--success)" : "var(--graph-edge)",
      strokeDasharray: unavailable && (edge.source === disabledId || edge.target === disabledId) ? "5 5" : undefined },
      labelStyle: { fill: "var(--text-primary)", fontSize: 13 }, labelBgStyle: { fill: "var(--bg-surface)" } };
  });

  const onNodesChange: OnNodesChange<SandboxNode> = useCallback((changes) => updateGraph((current) => ({ ...current, nodes: changes.applyTo(current.nodes) as SandboxNode[] })), [updateGraph]);
  const onEdgesChange: OnEdgesChange<Edge> = useCallback((changes) => updateGraph((current) => ({ ...current, edges: changes.applyTo(current.edges) })), [updateGraph]);
  const onConnect = useCallback((connection: Connection) => {
    const id = newId("edge");
    updateGraph((current) => ({ ...current, edges: addEdge({ ...connection, id, type: "smoothstep", label: "用户定义" }, current.edges) }));
    setSelectedEdgeId(id);
  }, [updateGraph]);

  const diagnostics = useMemo(() => diagnoseGraph(nodes, edges, comparison), [comparison, edges, nodes]);
  const replaceGraph = (nextGraph: SavedGraph) => {
    setDisabledId("");
    setTemplateRevision(value => value + 1);
    updateGraph(nextGraph);
    setSelectedNodeId(nextGraph.nodes.find((node) => node.data.kind === "technology")?.id ?? nextGraph.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
  };

  const applyTemplate = (event: ChangeEvent<HTMLSelectElement>) => {
    const template = event.target.value as TemplateName | "recommended" | "tools";
    if (template === "tools" && toolTopic) replaceGraph(makeToolChain(comparison));
    if (template === "blank") replaceGraph(makeBlankGraph());
    if (template === "alternatives") replaceGraph(makeAlternativeGraph(comparison, selectedCandidates));
    if (template === "recommended" && recommendation?.combination) replaceGraph(makeCombinationGraph(comparison, recommendation.combination.candidateIndexes, recommendation.combination.rationale));
  };

  const addCandidate = () => {
    const index = Number(candidateToAdd);
    const node: SandboxNode = {
      id: newId(`candidate-${index}`), type: "sandboxNode", position: { x: 330 + (nodes.length % 3) * 230, y: 80 + Math.floor(nodes.length / 3) * 150 },
      data: { label: getComparisonItemLabel(comparison.itemsJson[index], index), kind: "technology", candidateIndex: index, note: "由用户加入的候选组件；与其他节点的兼容性尚未验证。" },
    };
    updateGraph((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelectedNodeId(node.id);
  };

  const addCustomNode = () => {
    const label = customLabel.trim();
    if (!label) return;
    const node: SandboxNode = { id: newId("component"), type: "sandboxNode", position: { x: 300 + (nodes.length % 3) * 220, y: 90 + Math.floor(nodes.length / 3) * 150 }, data: { label, kind: "custom", note: "用户自定义组件。请补充版本、接口契约、运行负责人和失败行为。" } };
    updateGraph((current) => ({ ...current, nodes: [...current.nodes, node] }));
    setSelectedNodeId(node.id);
    setCustomLabel("");
  };

  const updateSelectedNode = (patch: Partial<SandboxNodeData>) => {
    if (!selectedNode) return;
    updateGraph((current) => ({ ...current, nodes: current.nodes.map((node) => node.id === selectedNode.id ? { ...node, data: { ...node.data, ...patch } } : node) }));
  };

  const deleteSelectedNode = () => {
    if (!selectedNode || selectedNode.data.kind === "input" || selectedNode.data.kind === "output") return;
    updateGraph((current) => ({ nodes: current.nodes.filter((node) => node.id !== selectedNode.id), edges: current.edges.filter((edge) => edge.source !== selectedNode.id && edge.target !== selectedNode.id) }));
    setSelectedNodeId(null);
  };

  const saveNow = () => updateGraph({ nodes, edges });
  const deleteSelectedEdge = () => {
    if (!selectedEdgeId) return;
    updateGraph((current) => ({ ...current, edges: current.edges.filter((edge) => edge.id !== selectedEdgeId) }));
    setSelectedEdgeId(null);
  };

  const exportJson = () => {
    const payload = { schemaVersion: 1, topic: comparison.slug, title: comparison.title, nodes, edges, diagnostics, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ai-nexus-architecture-${comparison.slug}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section id="architecture-preview" className="min-w-0" aria-labelledby="architecture-heading">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h2 id="architecture-heading" className="text-xl font-semibold">架构沙箱</h2><p className="mt-1 max-w-4xl text-sm leading-relaxed text-[var(--text-secondary)]">验证一个组件停用后，请求还能否到达输出。这里按连线方向检查可达性，不会调用服务，也不验证接口兼容性或自动故障切换。</p></div>
        <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={deleteSelectedEdge} disabled={!selectedEdgeId} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--danger)] hover:text-[var(--danger)] disabled:opacity-40"><Trash2 className="h-3 w-3" />删除连线</button><button type="button" onClick={saveNow} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"><Save className="h-3 w-3" />保存到此浏览器</button><button type="button" onClick={exportJson} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 text-sm font-semibold text-[var(--accent-text)] hover:border-[var(--accent)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"><ArrowDownToLine className="h-3 w-3" />导出 JSON</button></div>
      </div>
      <section aria-label="断路模拟" className="nx-card mb-4 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-[var(--bg-region)] p-4">
          <h3 className="text-base font-semibold">模拟组件不可用</h3>
          <div className="flex max-w-full flex-wrap gap-2">
            <select aria-label="模拟停用组件" className="min-h-10 min-w-0 max-w-full rounded-md border bg-[var(--bg-surface)] px-3 text-sm" value={unavailable?.id ?? ""} onChange={event => setDisabledId(event.target.value)}>
              <option value="">全部可用</option>
              {components.map(n => <option key={n.id} value={n.id}>停用 {n.data.label}</option>)}
            </select>
            <button type="button" disabled={!components.length} onClick={() => setDisabledId(unavailable ? "" : components.find(n => baseline.path.includes(n.id))?.id ?? components[0]?.id ?? "")} className="min-h-10 rounded-md bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)]">{unavailable ? "恢复组件" : "试一次停用"}</button>
          </div>
        </div>
        <div className="space-y-2 p-4 text-sm leading-relaxed [overflow-wrap:anywhere]" aria-live="polite">
          <p className={preview.path.length ? "text-base font-semibold text-[var(--success)]" : "text-base font-semibold text-[var(--danger)]"}>
            {unavailable ? "停用「" + unavailable.data.label + "」后，" : ""}{preview.path.length ? "输入可以到达输出" : "输入无法到达输出"}
          </p>
          {unavailable && <p className="text-[var(--text-muted)]">原路径　{describe(baseline.path) || "没有完整路径"}</p>}
          <p className="font-medium">当前路径　{describe(preview.path) || "已断开"}</p>
          <p className="text-[var(--text-secondary)]">{!baseline.path.length
            ? "原图已经断开。检查输入和输出是否存在，再从上游组件右侧圆点拖到下游组件左侧圆点。"
            : unavailable ? !preview.path.length ? "所有可达路径都经过此组件。可在画布中接入备用分支，观察路径能否恢复。"
            : baseline.path.includes(unavailable.id) ? "图中仍有另一条路径。请确认备用组件能否完成相同任务。" : "当前展示的路径未经过此组件，其他分支可能受影响。"
            : "绿色连线标出一条可达路径。选择一个组件模拟停用，查看是否还有其他路径。模拟不会修改已保存的架构。"}</p>
          {toolTopic && <p className="border-t pt-2 text-[var(--text-secondary)]">计算器示例将两者串联使用。若改成并列路径，连通只表示图上有路，MCP 本身不能替代模型选择工具。</p>}
        </div>
      </section>
      <div className="mb-3 grid gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 lg:grid-cols-[auto_minmax(0,1fr)_minmax(220px,0.7fr)] lg:items-end">
        <label className="grid min-w-0 gap-1 text-xs font-medium text-[var(--text-muted)]">画布模板<select value="" onChange={applyTemplate} aria-label="选择架构画布模板" className="min-h-9 min-w-0 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"><option value="" disabled>切换模板（替换当前图）</option>{toolTopic && <option value="tools">计算器示例</option>}<option value="alternatives">当前 A/B 候选路径</option><option value="blank">空白设计画布</option>{recommendation?.combination && <option value="recommended">应用当前推荐组合</option>}</select></label>
        <div className="flex flex-wrap items-end gap-2"><label className="grid min-w-44 flex-1 gap-1 text-xs font-medium text-[var(--text-muted)]">加入专题候选<select value={candidateToAdd} onChange={(event) => setCandidateToAdd(event.target.value)} className="min-h-9 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">{comparison.itemsJson.map((item, index) => <option key={`${comparison.slug}-${index}`} value={String(index)}>{getComparisonItemLabel(item, index)}</option>)}</select></label><button type="button" onClick={addCandidate} className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[var(--border-default)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)]"><Plus className="h-3 w-3" />添加候选</button></div>
        <form className="flex min-w-0 items-end gap-2" onSubmit={(event) => { event.preventDefault(); addCustomNode(); }}><label className="grid min-w-0 flex-1 gap-1 text-xs font-medium text-[var(--text-muted)]">自定义组件<input value={customLabel} onChange={(event) => setCustomLabel(event.target.value)} maxLength={64} placeholder="例如：权限过滤服务" className="min-h-9 min-w-0 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]" /></label><button type="submit" disabled={!customLabel.trim()} className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[var(--border-default)] px-3 text-sm text-[var(--text-secondary)] hover:border-[var(--accent)] disabled:opacity-40"><Plus className="h-3 w-3" />添加</button></form>
      </div>

      <div className="grid min-w-0 gap-3 2xl:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.7fr)]">
        <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5"><div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"><Waypoints className="h-3.5 w-3.5 text-[var(--accent-text)]" />可编辑数据流</div><span className="text-xs text-[var(--text-muted)]">专题候选：{selectedCandidateNames.join(" / ")}</span></div>
          <div className="architecture-sandbox-flow h-[340px] w-full sm:h-[410px]" aria-label="架构沙箱画布"><ReactFlow key={templateRevision} nodes={nodes.map(n => ({ ...n, selected: selectedNode?.id === n.id, style: { opacity: n.id === unavailable?.id ? 0.45 : 1 } }))} edges={displayedEdges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} onConnect={onConnect} onNodeClick={(_event, node) => { setSelectedNodeId(node.id); setSelectedEdgeId(null); }} onEdgeClick={(_event, edge) => { setSelectedEdgeId(edge.id); setSelectedNodeId(null); }} onPaneClick={() => { setSelectedNodeId(null); setSelectedEdgeId(null); }} nodeTypes={nodeTypes} nodesDraggable nodesConnectable elementsSelectable fitView fitViewOptions={{ padding: 0.06, minZoom: 0.8, maxZoom: 1 }} minZoom={0.15} maxZoom={1.5}><Background color="var(--border-default)" gap={18} size={1} /><Controls showInteractive={false} /></ReactFlow></div>
          <p className="border-t p-3 text-sm text-[var(--text-secondary)]">从右侧圆点拖到下一个组件的左侧圆点来连线。点击组件编辑说明，点击连线可删除。图的修改会自动保存到此浏览器。</p>
        </div>

        <aside className="min-w-0 space-y-3" aria-label="架构组件详情与诊断">
          <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5"><h3 className="text-sm font-semibold text-[var(--text-primary)]">组件检查器</h3>{selectedNode && selectedNode.data.kind !== "input" && selectedNode.data.kind !== "output" && <button type="button" onClick={deleteSelectedNode} aria-label="删除选中组件" className="inline-flex min-h-7 items-center gap-1 rounded px-2 text-xs text-[var(--danger)] hover:bg-[var(--danger-soft)]"><Trash2 className="h-3 w-3" />删除</button>}</div>
            {selectedNode ? <div className="space-y-2.5 p-3">
              <label className="grid min-w-0 gap-1 text-xs text-[var(--text-muted)]">组件名称<input value={selectedNode.data.label} onChange={(event) => updateSelectedNode({ label: event.target.value })} maxLength={80} className="min-h-9 min-w-0 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" /></label>
              {selectedNode.data.kind === "technology" && <label className="grid min-w-0 gap-1 text-xs text-[var(--text-muted)]">关联候选<select value={String(selectedNode.data.candidateIndex ?? 0)} onChange={(event) => { const candidateIndex = Number(event.target.value); updateSelectedNode({ candidateIndex, label: getComparisonItemLabel(comparison.itemsJson[candidateIndex], candidateIndex) }); }} className="min-h-9 min-w-0 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">{comparison.itemsJson.map((item, index) => <option key={`${comparison.slug}-inspect-${index}`} value={String(index)}>{getComparisonItemLabel(item, index)}</option>)}</select></label>}
              <label className="grid min-w-0 gap-1 text-xs text-[var(--text-muted)]">设计说明<textarea value={selectedNode.data.note} onChange={(event) => updateSelectedNode({ note: event.target.value })} rows={4} maxLength={600} className="min-h-24 resize-y rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-2 text-sm leading-5 text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" /></label>

            </div> : <div className="px-3 py-7 text-center text-sm text-[var(--text-muted)]">选择一个组件来编辑其名称、候选和设计说明。</div>}
          </section>

          <section className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5"><h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"><ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-text)]" />依赖 / 兼容 / 缺失诊断</h3><span className="text-xs text-[var(--text-muted)]">{diagnostics.length} 项</span></div>
            <ul className="max-h-72 divide-y divide-[var(--border-default)] overflow-auto px-3">
              {diagnostics.map((entry, index) => <li key={`${entry.kind}-${index}`} className="flex items-start gap-2 py-2.5 text-xs leading-5"><span className={`mt-0.5 rounded border px-1 py-0.5 font-medium ${entry.kind === "blocking" ? "border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]" : entry.kind === "review" ? "border-[var(--warning)]/30 bg-[var(--warning-soft)] text-[var(--warning)]" : "border-[var(--border-default)] text-[var(--text-muted)]"}`}>{entry.kind === "blocking" ? "缺失" : entry.kind === "review" ? "需核验" : "提示"}</span><span className="text-[var(--text-secondary)]">{entry.message}</span></li>)}
            </ul>
            <p className="border-t border-[var(--border-default)] px-3 py-2 text-xs leading-5 text-[var(--text-muted)]">诊断只检查画布结构和专题字段；专题没有结构化兼容关系、官方版本矩阵或环境清单时，会标注需人工核验，不给出虚假的通过结论。</p>
          </section>
          {recommendation?.combination && <div className="rounded-lg border border-[var(--accent)]/25 bg-[var(--accent-soft)] p-3"><div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--accent-text)]"><GitBranch className="h-3.5 w-3.5" />推荐组合可用</div><p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{recommendation.combination.title}</p><p className="mt-1 text-xs leading-5 text-[var(--text-muted)]">应用该组合会重建当前画布；使用前请先导出需要保留的自定义内容。</p><button type="button" onClick={() => replaceGraph(makeCombinationGraph(comparison, recommendation.combination!.candidateIndexes, recommendation.combination!.rationale))} className="mt-2 inline-flex min-h-8 items-center gap-1.5 rounded border border-[var(--accent)]/30 bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]"><RotateCcw className="h-3 w-3" />应用推荐组合模板</button></div>}
        </aside>
      </div>
      <p className="mt-3 text-xs leading-5 text-[var(--text-muted)]">保存范围：本设备浏览器 localStorage。导出文件包含专题 slug、节点、连线和当前诊断，不会自动同步到项目或知识库。</p>
    </section>
  );
}

function diagnoseGraph(nodes: SandboxNode[], edges: Edge[], comparison: ComparisonRecord): { kind: "blocking" | "review" | "info"; message: string }[] {
  const diagnostics: { kind: "blocking" | "review" | "info"; message: string }[] = [];
  const input = nodes.some((node) => node.data.kind === "input");
  const output = nodes.some((node) => node.data.kind === "output");
  if (!input) diagnostics.push({ kind: "blocking", message: "缺少输入边界节点。" });
  if (!output) diagnostics.push({ kind: "blocking", message: "缺少输出 / 验收节点。" });
  const trace = traceArchitecture(nodes, edges);
  if (input && output && !trace.path.length) diagnostics.push({ kind: "blocking", message: "没有从输入到输出的有向路径，请检查连线方向和缺失的连接。" });
  for (const node of nodes) {
    if (node.data.kind === "input" || node.data.kind === "output") continue;

    if (trace.disconnected.includes(node.id)) diagnostics.push({ kind: "blocking", message: "组件「" + node.data.label + "」未连通输入和输出。" });
    if (node.data.kind === "custom") diagnostics.push({ kind: "review", message: `「${node.data.label}」是自定义组件；版本、接口、负责人和运行约束尚未由专题数据核验。` });
    if (node.data.kind === "technology") {
      const item = comparison.itemsJson[node.data.candidateIndex ?? -1];
      if (!item) diagnostics.push({ kind: "blocking", message: `组件「${node.data.label}」已失去专题候选映射。` });
      else if (!(typeof item.versionNote === "string" && item.versionNote.trim()) && !(typeof item.version === "string" && item.version.trim())) diagnostics.push({ kind: "review", message: `「${node.data.label}」没有结构化版本 / 许可信息；请核对官方来源。` });
    }
  }
  if (nodes.some((node) => node.data.kind === "technology") && !edges.length) diagnostics.push({ kind: "blocking", message: "画布没有定义组件之间的数据流或依赖连线。" });
  diagnostics.push({ kind: "review", message: "专题数据不包含机器可验证的兼容矩阵；所有跨组件连线均需在目标版本和部署环境中验证。" });
  diagnostics.push({ kind: "info", message: `当前节点 ${nodes.length} 个、连线 ${edges.length} 条；所有关系均为画布设计，不等于项目已落地。` });
  return diagnostics;
}

function SandboxFlowNode({ data, selected }: NodeProps<SandboxNode>) {
  const accent = data.kind === "technology" ? "var(--accent)" : data.kind === "input" ? "var(--chart-2)" : data.kind === "output" ? "var(--success)" : "var(--border-strong)";
  return <div className={`w-[200px] rounded-lg border bg-[var(--bg-surface)] px-3 py-2.5 shadow-sm ${selected ? "ring-2 ring-[var(--accent)]/50" : ""}`} style={{ borderColor: accent }}><Handle type="target" position={Position.Left} className="!h-3 !w-3 !border-2 !border-[var(--bg-surface)] !bg-[var(--accent)]" /><div className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]"><span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />{data.kind === "technology" ? "TECHNOLOGY" : data.kind}</div><div className="break-words text-base font-semibold leading-5 text-[var(--text-primary)]">{data.label}</div>{data.note && <div className="mt-1 line-clamp-3 max-w-48 text-xs leading-5 text-[var(--text-muted)]">{data.note}</div>}<Handle type="source" position={Position.Right} className="!h-3 !w-3 !border-2 !border-[var(--bg-surface)] !bg-[var(--accent)]" /></div>;
}
