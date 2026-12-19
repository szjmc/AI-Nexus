"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Edge,
  type EdgeProps,
  type Node as FlowNode,
  type NodeProps,
  type ReactFlowInstance,
  useNodesInitialized,
  useNodesState,
  useViewportStore,
} from "@xyflow/react";
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Compass,
  ExternalLink,
  Filter,
  FlaskConical,
  Focus,
  GitBranch,
  History,
  Layers3,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Shrink,
  Star,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  computeDomainPanoramaSummaries,
  computeGraphLayout,
  effectiveSemanticZoomLevel,
  exploredNodeDistances,
  graphNodeCoreSummary,
  getSemanticZoomLevel,
  GRAPH_LAYOUT_VERSION,
  GRAPH_NODE_LAYOUT_METRICS,
  findShortestGraphPath,
  getGraphNodeColor,
  graphNodeSearchText,
  matchesGraphNodeFilters,
  normalizeKnowledgeGraphResponse,
  normalizeStableId,
  relationColor,
  relationIsDirected,
  type GraphContentDensity,
  type GraphDomain,
  type GraphDomainPanoramaRelation,
  type GraphDomainPanoramaSummary,
  type GraphFilters,
  type GraphLayout,
  type GraphLayoutDirection,
  type GraphNode,
  type GraphPath,
  type GraphSemanticZoomLevel,
  type GraphPosition,
  type GraphRelation,
} from "@/lib/knowledge-graph";
import { DIFFICULTY_META, MASTERY_META, RELATION_META } from "@/lib/utils";
import { useApp } from "@/components/providers";
import {
  getKnowledgeGraphState,
  migrateLegacyKnowledgeGraphDomain,
  recordKnowledgeGraphVisit,
  updateKnowledgeGraphState,
  useKnowledgeGraphState,
} from "@/components/knowledge/knowledge-graph-state";
import type { GraphPathHighlight } from "@/components/knowledge/knowledge-graph-state";
import { KnowledgeGraphDirectory } from "@/components/knowledge/knowledge-graph-directory";
import { KnowledgeGraphNodePreview } from "@/components/knowledge/knowledge-graph-node-preview";
import { KnowledgeGraphReadingView } from "@/components/knowledge/knowledge-graph-reading-view";

type GraphFlowNodeData = {
  node: GraphNode;
  selectedSlug: string;
  contentDensity: GraphContentDensity;
  semanticLevel: GraphSemanticZoomLevel;
  scope: "all" | "explore";
  vertical: boolean;
  expanded: boolean;
  canExpand: boolean;
  routeKind: "none" | "recommended" | "relationship" | "dependency";
  routeStep: number;
  onToggleExpand: (slug: string) => void;
  onSelectNode: (slug: string) => void;
  onPreviewEnter: (slug: string, element: HTMLElement, immediate?: boolean) => void;
  onPreviewLeave: (slug: string) => void;
  onGraphHover: (slug: string | null) => void;
};
type GraphFlowNode = FlowNode<GraphFlowNodeData, "knowledgeNode">;
type GraphFlowEdgeData = {
  relationType: string;
  description: string;
  weight: number;
  highlight: "none" | "recommended" | "relationship" | "dependency";
  contentDensity: GraphContentDensity;
  semanticLevel: GraphSemanticZoomLevel;
  relatedToSelected: boolean;
};
type GraphFlowEdge = Edge<GraphFlowEdgeData, "knowledgeRelation">;

const GRAPH_LAYOUTS: Array<{ id: GraphLayout; label: string; description: string }> = [
  { id: "network", label: "全局知识网络", description: "显示所有已发布节点与真实关系；节点颜色表示领域，跨域边保持可见" },
  { id: "hierarchy", label: "依赖层级", description: "按真实前置、依赖和后续边分层，循环作为强连通组处理" },
  { id: "clusters", label: "领域全景", description: "按稳定领域 ID 浏览真实节点、关系端点与跨域连接；不把全图缩到不可读" },
  { id: "evolution", label: "技术演进", description: "沿已记录的真实演进关系组织" },
  { id: "local", label: "局部探索", description: "从焦点按真实邻接关系展开，最多两跳" },
];

const NODE_TYPES = { knowledgeNode: KnowledgeNodeCard };
const EDGE_TYPES = { knowledgeRelation: KnowledgeRelationEdge };
const DEFAULT_RELATIONS = Object.keys(RELATION_META);
const IMPORTANT_GRAPH_RELATION_LABELS = new Set(["prerequisite", "dependency", "next", "component", "evolution"]);
const SEMANTIC_LEVEL_LABELS: Record<GraphSemanticZoomLevel, string> = { overview: "全局概览", browse: "知识浏览", read: "知识阅读", focus: "深度聚焦" };

function DomainPanoramaRelationRows({
  relations,
  onOpenNode,
}: {
  relations: GraphDomainPanoramaRelation[];
  onOpenNode: (node: GraphNode) => void;
}) {
  return <ul className="space-y-1">
    {relations.map(({ relation, source, target }) => {
      const directed = relationIsDirected(relation.relationType);
      const relationLabel = RELATION_META[relation.relationType]?.label ?? relation.relationType;
      return <li key={relation.id} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-1" title={relation.description || `数据库关系记录 ID ${relation.id}`}>
        <div className="flex min-w-0 items-center gap-1 text-[9px]">
          <button type="button" onClick={() => onOpenNode(source)} title={`在全局知识网络中查看 ${source.title} · 节点 ${source.id}`} className="min-w-0 truncate text-left text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline">{source.title}</button>
          <span className="shrink-0 text-[var(--text-muted)]" aria-label={directed ? "记录方向" : "双向关系"}>{directed ? "→" : "↔"}</span>
          <button type="button" onClick={() => onOpenNode(target)} title={`在全局知识网络中查看 ${target.title} · 节点 ${target.id}`} className="min-w-0 truncate text-left text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline">{target.title}</button>
        </div>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[8px] text-[var(--text-muted)]">
          <span className="min-w-0 truncate">{source.domainName} {directed ? "→" : "↔"} {target.domainName}</span>
          <span className="shrink-0" style={{ color: relationColor(relation.relationType) }}>{relationLabel}</span>
          <span className="ml-auto shrink-0 font-mono">#{relation.id}</span>
        </div>
        {relation.description && <p className="mt-0.5 truncate text-[8px] text-[var(--text-muted)]" title={relation.description}>{relation.description}</p>}
      </li>;
    })}
  </ul>;
}

function DomainPanorama({
  summaries,
  activeDomainId,
  onEnterDomain,
  onOpenNode,
}: {
  summaries: GraphDomainPanoramaSummary[];
  activeDomainId: number | null;
  onEnterDomain: (domainId: number) => void;
  onOpenNode: (node: GraphNode) => void;
}) {
  const nodeCount = summaries.reduce((sum, summary) => sum + summary.nodeCount, 0);
  const internalRelationCount = summaries.reduce((sum, summary) => sum + summary.internalRelationCount, 0);
  const crossDomainRelationCount = summaries.reduce((sum, summary) => sum + summary.crossDomainRelationCount, 0) / 2;
  return <div className="absolute inset-0 z-10 overflow-auto bg-[var(--bg-canvas)] p-3 sm:p-4" aria-label="数据库领域全景" data-testid="domain-panorama">
    <header className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border-default)] pb-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2"><Layers3 className="h-4 w-4 text-[var(--accent-text)]" /><h2 className="text-sm font-semibold text-[var(--text-primary)]">领域全景 · {summaries.length} 个数据库领域</h2></div>
        <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-[var(--text-muted)]">这是可滚动的领域数据总览，不是全局网络的缩小截图。每张卡列出筛选后真实存在的节点、关系记录 ID 与端点；点击节点进入全局知识网络，点击领域进入该领域子图。</p>
      </div>
      <div className="flex flex-wrap gap-1.5 text-[9px] text-[var(--text-secondary)]">
        <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1">{nodeCount} 个匹配节点</span>
        <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1">{internalRelationCount} 条领域内关系</span>
        <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1">{crossDomainRelationCount} 条跨域关系</span>
      </div>
    </header>
    {summaries.length === 0 ? <div className="flex min-h-48 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">API 未返回任何领域记录。</div> :
      <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] items-start gap-3 pb-4">
        {summaries.map((summary) => {
          const relationCount = summary.internalRelationCount + summary.crossDomainRelationCount;
          return <article key={summary.id} id={`domain-card-${summary.id}`} data-domain-id={summary.id} data-node-count={summary.nodeCount} data-internal-relations={summary.internalRelationCount} data-cross-relations={summary.crossDomainRelationCount} className={`flex min-h-[300px] min-w-0 flex-col rounded-lg border bg-[var(--bg-surface)] shadow-sm ${activeDomainId === summary.id ? "border-[var(--accent)]/65 ring-1 ring-[var(--accent)]/20" : "border-[var(--border-default)]"}`}>
            <header className="flex items-start justify-between gap-2 border-b border-[var(--border-default)] px-3 py-2.5">
              <div className="min-w-0">
                <div className="text-[8px] font-mono text-[var(--text-muted)]">DOMAIN ID {summary.id}{activeDomainId === summary.id ? " · 当前筛选" : ""}</div>
                <h3 className="mt-0.5 truncate text-xs font-semibold" style={{ color: summary.color }} title={summary.name}>{summary.name}</h3>
              </div>
              <span className="shrink-0 rounded-full border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[9px] font-mono tabular-nums text-[var(--text-primary)]">{summary.nodeCount} 节点</span>
            </header>
            <div className="flex flex-wrap gap-1 px-3 pt-2 text-[8px] text-[var(--text-muted)]">
              <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5">领域内 {summary.internalRelationCount}</span>
              <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5">跨域 {summary.crossDomainRelationCount}</span>
              <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5">当前关联记录 {relationCount}</span>
            </div>
            <section className="px-3 pt-2" aria-label={`${summary.name}实际知识节点`}>
              <h4 className="mb-1 text-[9px] font-medium text-[var(--text-secondary)]">实际知识节点 · {summary.nodes.length}</h4>
              {summary.nodes.length ? <ul className="max-h-[104px] space-y-0.5 overflow-y-auto pr-1">
                {summary.nodes.map((node) => <li key={node.id}>
                  <button type="button" title={`${node.title} · 数据库节点 ID ${node.id} · ${node.slug}`} onClick={() => onOpenNode(node)} className="flex w-full min-w-0 items-center gap-1.5 rounded px-1 py-1 text-left text-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: summary.color }} />
                    <span className="min-w-0 flex-1 truncate">{node.title}</span>
                    <span className="shrink-0 font-mono text-[7px] text-[var(--text-muted)]">#{node.id}</span>
                  </button>
                </li>)}
              </ul> : <p className="rounded bg-[var(--bg-canvas)] px-2 py-2 text-[9px] leading-relaxed text-[var(--text-muted)]">当前节点筛选/展开范围未匹配记录；领域仍来自数据库，未隐藏或补造节点。</p>}
            </section>
            <section className="px-3 pt-2" aria-label={`${summary.name}真实跨域连接`}>
              <h4 className="mb-1 text-[9px] font-medium text-[var(--text-secondary)]">连接的其他领域 · {summary.connections.length}</h4>
              {summary.connections.length ? <div className="flex max-h-[50px] flex-wrap gap-1 overflow-y-auto">
                {summary.connections.map((connection) => <button key={connection.domainId} type="button" onClick={() => onEnterDomain(connection.domainId)} title={`${connection.domainName}：${connection.relationCount} 条筛选后真实跨域关系；打开该领域网络`} className="inline-flex max-w-full items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[8px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                  <span className="shrink-0 font-mono tabular-nums">{connection.relationCount}</span><span className="truncate" style={{ color: connection.domainColor }}>{connection.domainName}</span>
                </button>)}
              </div> : <p className="text-[8px] text-[var(--text-muted)]">当前关系筛选下没有真实跨域连接</p>}
            </section>
            <section className="mt-2 flex-1 border-t border-[var(--border-default)] px-3 pt-2" aria-label={`${summary.name}实际数据库关系记录`}>
              <div className="mb-1 flex items-center justify-between gap-1"><h4 className="text-[9px] font-medium text-[var(--text-secondary)]">实际关系端点 · {relationCount} 条</h4><span className="text-[7px] text-[var(--text-muted)]">按数据库 ID</span></div>
              {relationCount ? <div className="space-y-1.5 pb-2">
                {summary.internalRelations.length > 0 && <details open={relationCount <= 4} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-1">
                  <summary className="cursor-pointer list-inside text-[8px] text-[var(--text-secondary)]">领域内 · {summary.internalRelations.length} 条真实关系{relationCount > 4 && summary.internalRelations[0] ? <span className="ml-1 text-[var(--text-muted)]">例：{summary.internalRelations[0].source.title} {relationIsDirected(summary.internalRelations[0].relation.relationType) ? "→" : "↔"} {summary.internalRelations[0].target.title}</span> : null}</summary>
                  <div className="mt-1 max-h-[140px] overflow-y-auto pr-0.5"><DomainPanoramaRelationRows relations={summary.internalRelations} onOpenNode={onOpenNode} /></div>
                </details>}
                {summary.crossDomainRelations.length > 0 && <details open={relationCount <= 4} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-1">
                  <summary className="cursor-pointer list-inside text-[8px] text-[var(--text-secondary)]">跨领域 · {summary.crossDomainRelations.length} 条真实关系{relationCount > 4 && summary.crossDomainRelations[0] ? <span className="ml-1 text-[var(--text-muted)]">例：{summary.crossDomainRelations[0].source.title} {relationIsDirected(summary.crossDomainRelations[0].relation.relationType) ? "→" : "↔"} {summary.crossDomainRelations[0].target.title}</span> : null}</summary>
                  <div className="mt-1 max-h-[140px] overflow-y-auto pr-0.5"><DomainPanoramaRelationRows relations={summary.crossDomainRelations} onOpenNode={onOpenNode} /></div>
                </details>}
              </div> : <p className="rounded bg-[var(--bg-canvas)] px-2 py-2 text-[8px] leading-relaxed text-[var(--text-muted)]">当前筛选条件下没有匹配的关系记录。数据库关系不会在此自动补造。</p>}
            </section>
            <button type="button" onClick={() => onEnterDomain(summary.id)} className="mx-3 mb-2 mt-1 inline-flex min-h-7 items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-[9px] text-[var(--accent-text)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]">
              {activeDomainId === summary.id ? "返回全局知识网络" : "打开该领域节点网络"}<ArrowRight className="h-3 w-3" />
            </button>
          </article>;
        })}
      </div>
    }
  </div>;
}

function KnowledgeNodeCard({ data }: NodeProps<GraphFlowNode>) {
  const node = data.node;
  const selected = data.selectedSlug === node.slug;
  const mastery = MASTERY_META[node.masteryLevel] ?? MASTERY_META.unlearned;
  const difficulty = DIFFICULTY_META[node.difficulty] ?? DIFFICULTY_META.intermediate;
  const color = getGraphNodeColor(node);
  const summary = graphNodeCoreSummary(node);
  const level = data.semanticLevel;
  const showBrowse = level !== "overview";
  const showRead = level === "read" || level === "focus";
  const showFocus = level === "focus";
  const routeColor = data.routeKind === "recommended" ? "var(--graph-path)"
    : data.routeKind === "dependency" ? "var(--graph-learned)"
    : data.routeKind === "relationship" ? "var(--graph-selected)"
    : null;
  const routeLabel = data.routeKind === "recommended" ? "策划学习路线"
    : data.routeKind === "dependency" ? "真实依赖路径"
    : data.routeKind === "relationship" ? "最短关系路径"
    : "";
  const title = `${node.title}${node.enTitle ? ` · ${node.enTitle}` : ""}`;

  const openPreview = (element: HTMLElement, immediate = false) => {
    data.onGraphHover(node.slug);
    data.onPreviewEnter(node.slug, element, immediate);
  };
  const closePreview = () => data.onPreviewLeave(node.slug);

  return <div
    className="group relative h-full w-full select-none"
    onMouseEnter={(event) => openPreview(event.currentTarget)}
    onMouseLeave={closePreview}
    onFocusCapture={(event) => openPreview(event.currentTarget)}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) closePreview(); }}
    onClick={(event) => {
      if (window.matchMedia("(hover: none), (max-width: 767px)").matches) openPreview(event.currentTarget, true);
    }}
    onKeyDown={(event) => {
      if ((event.target as HTMLElement).closest("button")) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        data.onSelectNode(node.slug);
        openPreview(event.currentTarget, true);
      }
      if (event.key === "Escape") closePreview();
    }}
  >
    <Handle type="target" position={data.vertical ? Position.Top : Position.Left} className="!h-2.5 !w-2.5 !border-2 !border-[var(--bg-surface)]" style={{ backgroundColor: color }} />
    <article
      tabIndex={0}
      aria-label={`${node.title}${node.enTitle ? `，${node.enTitle}` : ""}，${node.domainName}，${mastery.label}${node.isCore ? "，核心知识" : ""}${node.hasLab ? "，有实验" : ""}`}
      title={title}
      data-testid={`graph-node-${node.id}`}
      className={`relative flex h-full flex-col overflow-hidden rounded-lg border bg-[var(--bg-elevated)] shadow-sm transition-[border-color,box-shadow] ${selected ? "z-10 shadow-md" : "hover:shadow-md"} ${node.isCore ? "ring-1 ring-[var(--graph-path)]/20" : ""}`}
      style={{
        borderColor: routeColor ?? (selected ? "var(--accent)" : node.isCore ? `color-mix(in srgb, ${color} 52%, var(--border-default))` : "var(--border-default)"),
        borderWidth: selected || routeColor ? 2 : node.isCore ? 1.5 : 1,
        boxShadow: selected ? "0 0 0 3px color-mix(in srgb, var(--accent) 17%, transparent)" : undefined,
      }}
    >
      {routeColor && <span className="absolute -top-0.5 left-2 z-10 rounded border bg-[var(--bg-elevated)] px-1 text-[7px] font-semibold text-[var(--text-primary)]" style={{ borderColor: routeColor }}>{routeLabel}{data.routeStep > 0 ? ` · ${data.routeStep}` : ""}</span>}
      <div className={`flex min-w-0 items-start gap-2 ${data.contentDensity === "overview" ? "px-2.5 py-2" : "px-3 py-2.5"}`}>
        <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[var(--bg-surface)]" style={{ backgroundColor: color }} />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-1.5">
            <span className={`min-w-0 flex-1 font-semibold leading-snug text-[var(--text-primary)] ${data.contentDensity === "overview" ? "line-clamp-2 text-[10px]" : "line-clamp-2 text-[11px]"}`} style={{ overflowWrap: "anywhere" }}>{node.title}</span>
            {node.isCore && <Star aria-label="核心知识点" className="mt-0.5 h-3 w-3 shrink-0 fill-[var(--graph-path)] text-[var(--graph-path)]" />}
            {showRead && node.hasLab && <FlaskConical aria-label="含实验" className="mt-0.5 h-3 w-3 shrink-0 text-[var(--success)]" />}
          </div>
          {showRead && node.enTitle && <p className="mt-1 truncate font-mono text-[8px] text-[var(--text-muted)]">{node.enTitle}</p>}
        </div>
        {data.scope === "explore" && data.canExpand && <button
          type="button"
          aria-label={`${data.expanded ? "收起" : "展开"} ${node.title} 的一跳关系`}
          title={data.expanded ? "收起此节点的一跳关系" : "展开此节点的一跳关系"}
          onClick={(event) => { event.stopPropagation(); data.onToggleExpand(node.slug); }}
          className="nodrag nopan mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
        >{data.expanded ? <Shrink className="h-3 w-3" /> : <Plus className="h-3 w-3" />}</button>}
      </div>

      {showBrowse && <div className="min-h-0 flex-1 px-3 pb-2">
        {summary ? <p title={summary} className={`text-[9px] leading-relaxed text-[var(--text-secondary)] ${showRead ? "line-clamp-3" : "line-clamp-1"}`}>{summary}</p> : <p className="text-[8px] italic text-[var(--text-muted)]">知识库暂未提供核心摘要。</p>}
        {!showRead && <div className="mt-1.5 inline-flex items-center gap-1 text-[8px] text-[var(--text-muted)]"><span className={`h-1.5 w-1.5 rounded-full ${mastery.dot}`} />{mastery.label}</div>}
      </div>}

      {showRead && <footer className="mt-auto border-t border-[var(--border-default)] px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[8px] text-[var(--text-muted)]">
          <span className="max-w-[112px] truncate" title={node.domainName}>{node.domainName}</span>
          <span className={`inline-flex items-center gap-1 ${mastery.color}`}><span className={`h-1.5 w-1.5 rounded-full ${mastery.dot}`} />{mastery.label}</span>
          <span className="inline-flex items-center gap-0.5"><Clock3 className="h-2.5 w-2.5" />{node.estimatedMinutes}m</span>
          {node.hasLab && <span className="inline-flex items-center gap-0.5 text-[var(--success)]"><FlaskConical className="h-2.5 w-2.5" />实验</span>}
          {showFocus && <span className={`rounded border px-1 py-0.5 ${difficulty.bg} ${difficulty.color}`}>{difficulty.label}</span>}
        </div>
        {node.tags.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{node.tags.slice(0, showFocus ? 6 : 3).map((tag) => <span key={tag} className="max-w-full truncate rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[7px] text-[var(--text-muted)]">{tag}</span>)}</div>}
      </footer>}

      {showFocus && <div className="mx-3 mb-2 min-h-0 overflow-y-auto border-t border-[var(--border-default)] pt-2 text-[8px] leading-relaxed text-[var(--text-secondary)]">
        {node.coreConcept && node.coreConcept !== summary && <p><span className="font-semibold text-[var(--text-primary)]">核心概念：</span>{node.coreConcept}</p>}
        {node.problemSolved && <p className="mt-1"><span className="font-semibold text-[var(--text-primary)]">解决问题：</span>{node.problemSolved}</p>}
        {node.engineeringApplications?.filter((application) => application.trim() && !application.startsWith("请补充")).slice(0, 2).map((application) => <p key={application} className="mt-1"><span className="font-semibold text-[var(--text-primary)]">应用：</span>{application}</p>)}
      </div>}
    </article>
    <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} className="!h-2.5 !w-2.5 !border-2 !border-[var(--bg-surface)]" style={{ backgroundColor: color }} />
  </div>;
}

function KnowledgeRelationEdge({ id, source, target, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, markerEnd, style, selected }: EdgeProps<GraphFlowEdge>) {
  const [edgePath, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, curvature: 0.2 });
  const relation = data ?? { relationType: "dependency", description: "", weight: 1, highlight: "none" as const, contentDensity: "reading" as const, semanticLevel: "overview" as const, relatedToSelected: false };
  const relationMeta = RELATION_META[relation.relationType] ?? { label: relation.relationType, color: relationColor(relation.relationType) };
  const highlightColor = relation.highlight === "relationship" ? "var(--graph-selected)"
    : relation.highlight === "dependency" ? "var(--graph-learned)"
    : relation.highlight === "recommended" ? "var(--graph-path)"
    : undefined;
  const stroke = highlightColor ?? relationMeta.color;
  const highlighted = selected || Boolean(highlightColor) || relation.relatedToSelected;
  const strokeWidth = highlighted ? 2.8 : relation.contentDensity === "overview" ? 1.1 : 1.25;
  const opacity = highlighted ? 1 : relation.contentDensity === "overview" ? 0.24 : 0.44;
  const normallyShowLabel = (relation.contentDensity === "detailed" && relation.semanticLevel === "focus")
    || (relation.contentDensity === "reading" && (relation.semanticLevel === "read" || relation.semanticLevel === "focus") && IMPORTANT_GRAPH_RELATION_LABELS.has(relation.relationType))
    || (relation.relatedToSelected && relation.semanticLevel !== "overview");
  const renderHoverLabel = relation.semanticLevel !== "overview" && relation.contentDensity !== "overview";
  return <>
    <BaseEdge id={id} path={edgePath} markerEnd={markerEnd} style={{ ...style, stroke, strokeWidth, opacity, strokeDasharray: (relationMeta as { dashed?: boolean }).dashed ? "6 4" : undefined }} />
    {renderHoverLabel && <EdgeLabelRenderer><div
      className={`nx-graph-edge-label nx-graph-edge-node-${source} nx-graph-edge-node-${target} nodrag nopan pointer-events-none rounded-sm px-1 text-[8px] font-medium text-[var(--text-secondary)]`}
      style={{ position: "absolute", transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`, backgroundColor: "var(--bg-canvas)", border: `1px solid ${stroke}`, opacity: normallyShowLabel ? 0.9 : 0, visibility: normallyShowLabel ? "visible" : "hidden" }}
      title={`${relationMeta.label}${relation.description ? ` · ${relation.description}` : ""}${relation.weight !== 1 ? ` · 权重 ${relation.weight}` : ""}`}
    >{relationMeta.label}</div></EdgeLabelRenderer>}
  </>;
}

function RelationToggle({ type, active, count, onClick }: { type: string; active: boolean; count: number; onClick: () => void }) {
  const meta = RELATION_META[type] ?? { label: type, color: "var(--relation-dependency)" };
  return <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[10px] transition-colors ${active ? "bg-[var(--bg-canvas)] text-[var(--text-primary)]" : "text-[var(--text-muted)] opacity-65 hover:opacity-100"}`}
  >
    <span className="h-[2px] w-4 shrink-0" style={{ backgroundColor: meta.color, borderTop: (meta as { dashed?: boolean }).dashed ? `1px dashed ${meta.color}` : undefined }} />
    <span className="min-w-0 flex-1 truncate">{meta.label}</span>
    <span className="font-mono text-[9px] tabular-nums text-[var(--text-muted)]">{count}</span>
    {active && <Check className="h-3 w-3 shrink-0 text-[var(--accent-text)]" />}
  </button>;
}

function GraphNodeInitializationStatus({ onChange }: { onChange: (initialized: boolean) => void }) {
  const initialized = useNodesInitialized();
  useEffect(() => onChange(initialized), [initialized, onChange]);
  return null;
}

function GraphSemanticZoomTracker({ onZoom }: { onZoom: (zoom: number) => void }) {
  const zoom = useViewportStore((store) => store.transform[2]);
  useEffect(() => onZoom(zoom), [zoom, onZoom]);
  return null;
}

export function KnowledgeGraphWorkbench({
  mode = "full",
  initialFocus = "",
  initialPath = "",
}: {
  mode?: "embedded" | "full";
  initialFocus?: string;
  initialPath?: string;
}) {
  const graphState = useKnowledgeGraphState();
  const { setAssistantContext } = useApp();
  const shellRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const flowRef = useRef<ReactFlowInstance<GraphFlowNode, GraphFlowEdge> | null>(null);
  const loadRequestId = useRef(0);
  const didApplyInitialView = useRef(false);
  const previousSelectedSlug = useRef("");
  const previousVisibleNodeKey = useRef("");
  const previousLayoutState = useRef<{ layout: GraphLayout; direction: GraphLayoutDirection; scope: "all" | "explore"; selectedSlug: string; density: GraphContentDensity; presentation: "network" | "reading" } | null>(null);
  const semanticZoomRef = useRef<GraphSemanticZoomLevel>("overview");
  const previewTimer = useRef<number | null>(null);
  const previewCloseTimer = useRef<number | null>(null);
  const previewSlugRef = useRef("");
  const [domains, setDomains] = useState<GraphDomain[]>([]);
  const [graphNodes, setGraphNodes] = useState<GraphNode[]>([]);
  const [relations, setRelations] = useState<GraphRelation[]>([]);
  const [paths, setPaths] = useState<GraphPath[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [flowReady, setFlowReady] = useState(false);
  const [nodesInitialized, setNodesInitialized] = useState(false);
  const [leftOpen, setLeftOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [miniMapOpen, setMiniMapOpen] = useState(mode === "full");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isUpdatingMastery, setIsUpdatingMastery] = useState(false);
  const [notice, setNotice] = useState("");
  const [masteryError, setMasteryError] = useState("");
  const [semanticZoomLevel, setSemanticZoomLevel] = useState<GraphSemanticZoomLevel>("overview");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [previewSlug, setPreviewSlug] = useState("");
  const [previewAnchor, setPreviewAnchor] = useState<Pick<DOMRect, "top" | "right" | "bottom" | "left" | "width" | "height"> | null>(null);
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<GraphFlowNode>([]);
  const filters = useMemo<GraphFilters>(() => ({
    domainId: graphState.domainId,
    difficulty: graphState.difficulty,
    mastery: graphState.mastery,
    coreOnly: graphState.coreOnly,
    labOnly: graphState.labOnly,
    relationTypes: graphState.relationTypes,
  }), [graphState.domainId, graphState.difficulty, graphState.mastery, graphState.coreOnly, graphState.labOnly, graphState.relationTypes]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(graphState.query.trim().toLocaleLowerCase()), 180);
    return () => window.clearTimeout(timer);
  }, [graphState.query]);

  const loadGraph = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/graph", { cache: "no-store" });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.error || "知识图谱数据暂时无法加载，请稍后重试。");
      if (requestId !== loadRequestId.current) return;
      const data = normalizeKnowledgeGraphResponse(payload);
      setDomains(data.domains);
      setGraphNodes(data.nodes);
      setRelations(data.relations);
      setPaths(data.paths);
      migrateLegacyKnowledgeGraphDomain(data.domains);
      setLoaded(true);
    } catch (reason) {
      if (requestId === loadRequestId.current) setError(reason instanceof Error ? reason.message : "加载图谱失败。");
    } finally {
      if (requestId === loadRequestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setAssistantContext({ type: "graph", title: mode === "full" ? "AI 技术知识关系图谱" : "知识关系探索" });
    const timer = window.setTimeout(() => { void loadGraph(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadGraph, mode, setAssistantContext]);

  useEffect(() => {
    const desktopMedia = window.matchMedia("(min-width: 768px)");
    const syncSidebar = () => setLeftOpen(mode === "full" && desktopMedia.matches);
    syncSidebar();
    desktopMedia.addEventListener("change", syncSidebar);
    return () => desktopMedia.removeEventListener("change", syncSidebar);
  }, [mode]);

  useEffect(() => {
    const handleFullscreen = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () => document.removeEventListener("fullscreenchange", handleFullscreen);
  }, []);

  useEffect(() => () => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current);
    if (previewCloseTimer.current !== null) window.clearTimeout(previewCloseTimer.current);
  }, []);

  const nodeById = useMemo(() => new Map(graphNodes.map((node) => [node.id, node])), [graphNodes]);
  const nodeBySlug = useMemo(() => new Map(graphNodes.map((node) => [node.slug, node])), [graphNodes]);
  const selectedNode = graphState.selectedSlug ? nodeBySlug.get(graphState.selectedSlug) ?? null : null;
  const nodeMetrics = GRAPH_NODE_LAYOUT_METRICS[graphState.contentDensity];
  const effectiveSemanticLevel = effectiveSemanticZoomLevel(semanticZoomLevel, graphState.contentDensity);
  const allDegree = useMemo(() => {
    const degree = new Map<number, number>();
    for (const relation of relations) {
      degree.set(relation.sourceNodeId, (degree.get(relation.sourceNodeId) ?? 0) + 1);
      degree.set(relation.targetNodeId, (degree.get(relation.targetNodeId) ?? 0) + 1);
    }
    return degree;
  }, [relations]);

  useEffect(() => {
    if (!loaded || graphNodes.length === 0) return;
    const state = getKnowledgeGraphState();
    if (!state.selectedSlug || !nodeBySlug.has(state.selectedSlug)) {
      const initial = graphNodes.find((node) => node.slug === initialFocus)
        ?? [...graphNodes].sort((a, b) => (allDegree.get(b.id) ?? 0) - (allDegree.get(a.id) ?? 0) || a.id - b.id)[0];
      if (initial) recordKnowledgeGraphVisit(initial.slug);
    }
    if (initialFocus && nodeBySlug.has(initialFocus) && state.selectedSlug !== initialFocus) {
      updateKnowledgeGraphState({ domainId: null, difficulty: "", mastery: "", coreOnly: false, labOnly: false, routeStartSlug: initialFocus });
      recordKnowledgeGraphVisit(initialFocus);
    }
    if (initialPath && state.recommendedPathSlug !== initialPath) updateKnowledgeGraphState({ recommendedPathSlug: initialPath });
  }, [loaded, graphNodes, nodeBySlug, initialFocus, initialPath, allDegree]);

  const eligibleNodes = useMemo(() => graphNodes.filter((node) => matchesGraphNodeFilters(node, filters)), [graphNodes, filters]);
  const eligibleIdSet = useMemo(() => new Set(eligibleNodes.map((node) => node.id)), [eligibleNodes]);
  const activeRelations = useMemo(() => relations.filter((relation) => graphState.relationTypes.includes(relation.relationType) && eligibleIdSet.has(relation.sourceNodeId) && eligibleIdSet.has(relation.targetNodeId)), [relations, graphState.relationTypes, eligibleIdSet]);
  const visibleNodeDistances = useMemo(() => {
    if (graphState.scope !== "explore") return new Map<string, number>(eligibleNodes.map((node) => [node.slug, 0]));
    if (!eligibleNodes.length) return new Map<string, number>();
    const root = eligibleNodes.find((node) => node.slug === graphState.selectedSlug) ?? eligibleNodes[0];
    return exploredNodeDistances(root.slug, graphState.expandedSlugs, eligibleNodes, activeRelations, 2);
  }, [graphState.scope, graphState.selectedSlug, graphState.expandedSlugs, eligibleNodes, activeRelations]);
  const visibleSlugSet = useMemo(() => new Set(visibleNodeDistances.keys()), [visibleNodeDistances]);
  const activeSearchQuery = graphState.query.trim() ? debouncedQuery : "";
  const visibleNodes = useMemo(() => eligibleNodes.filter((node) => visibleSlugSet.has(node.slug) && (!activeSearchQuery || graphNodeSearchText(node).includes(activeSearchQuery))), [eligibleNodes, visibleSlugSet, activeSearchQuery]);
  const visibleNodeKey = useMemo(() => visibleNodes.map((node) => node.id).join(","), [visibleNodes]);
  const visibleIdSet = useMemo(() => new Set(visibleNodes.map((node) => node.id)), [visibleNodes]);
  const visibleRelations = useMemo(() => activeRelations.filter((relation) => visibleIdSet.has(relation.sourceNodeId) && visibleIdSet.has(relation.targetNodeId)), [activeRelations, visibleIdSet]);
  useEffect(() => {
    if (!loaded) return;
    const state = getKnowledgeGraphState();
    const focusedNode = initialFocus ? nodeBySlug.get(initialFocus) : undefined;
    const currentFilters: GraphFilters = { domainId: state.domainId, difficulty: state.difficulty, mastery: state.mastery, coreOnly: state.coreOnly, labOnly: state.labOnly, relationTypes: state.relationTypes };
    if (focusedNode && state.selectedSlug === initialFocus && matchesGraphNodeFilters(focusedNode, currentFilters)) return;
    const selectedIsEligible = eligibleNodes.some((node) => node.slug === state.selectedSlug);
    if (!selectedIsEligible && eligibleNodes.length > 0) {
      const next = eligibleNodes[0];
      recordKnowledgeGraphVisit(next.slug);
      updateKnowledgeGraphState({ routeStartSlug: next.slug, pathHighlight: null });
    } else if (eligibleNodes.length === 0 && state.selectedSlug) {
      updateKnowledgeGraphState({ selectedSlug: "", routeStartSlug: "", pathHighlight: null });
    }
  }, [loaded, eligibleNodes, initialFocus, nodeBySlug]);

  const routeBySlug = useMemo(() => {
    const bySlug = new Map<string, GraphPath>();
    for (const path of paths) bySlug.set(path.slug, path);
    return bySlug;
  }, [paths]);
  const activeRecommendedPath = graphState.recommendedPathSlug ? routeBySlug.get(graphState.recommendedPathSlug) ?? null : null;
  const recommendedSlugs = useMemo(() => {
    const ids = new Set(activeRecommendedPath?.nodeIds ?? []);
    return new Set(graphNodes.filter((node) => ids.has(node.id)).map((node) => node.slug));
  }, [activeRecommendedPath, graphNodes]);
  const recommendedOrder = useMemo(() => {
    const order = new Map<string, number>();
    for (const [index, id] of (activeRecommendedPath?.nodeIds ?? []).entries()) {
      const slug = nodeById.get(id)?.slug;
      if (slug) order.set(slug, index + 1);
    }
    return order;
  }, [activeRecommendedPath, nodeById]);
  const recommendedEdgeIds = useMemo(() => {
    if (!activeRecommendedPath) return new Set<number>();
    const steps = new Set<string>();
    for (let i = 0; i < activeRecommendedPath.nodeIds.length - 1; i++) {
      const a = activeRecommendedPath.nodeIds[i];
      const b = activeRecommendedPath.nodeIds[i + 1];
      steps.add(`${a}:${b}`); steps.add(`${b}:${a}`);
    }
    return new Set(relations.filter((relation) => steps.has(`${relation.sourceNodeId}:${relation.targetNodeId}`)).map((relation) => relation.id));
  }, [activeRecommendedPath, relations]);

  const filteredSearchNodes = useMemo(() => {
    const query = graphState.query.trim().toLocaleLowerCase();
    if (!query) return [];
    const searchRank = (node: GraphNode) => {
      const title = node.title.toLocaleLowerCase();
      const enTitle = node.enTitle.toLocaleLowerCase();
      const slug = node.slug.toLocaleLowerCase();
      if (title === query) return 0;
      if (title.startsWith(query)) return 1;
      if (title.includes(query)) return 2;
      if (enTitle.includes(query)) return 3;
      if (node.aliases.some((alias) => alias.toLocaleLowerCase().includes(query))) return 4;
      if (slug.includes(query)) return 5;
      if (node.tags.some((tag) => tag.toLocaleLowerCase().includes(query))) return 6;
      return 7;
    };
    return graphNodes.filter((node) => graphNodeSearchText(node).includes(query))
      .sort((a, b) => searchRank(a) - searchRank(b) || a.title.localeCompare(b.title, "zh-CN") || a.id - b.id)
      .slice(0, 8);
  }, [graphNodes, graphState.query]);

  const pathNodeSet = useMemo(() => new Set(graphState.pathHighlight?.nodeSlugs ?? []), [graphState.pathHighlight]);
  const pathEdgeSet = useMemo(() => new Set(graphState.pathHighlight?.relationIds ?? []), [graphState.pathHighlight]);
  const selectedRelatedNodeIds = useMemo(() => {
    const selected = nodeBySlug.get(graphState.selectedSlug);
    if (!selected) return new Set<number>();
    const related = new Set<number>();
    for (const relation of activeRelations) {
      if (relation.sourceNodeId === selected.id) related.add(relation.targetNodeId);
      else if (relation.targetNodeId === selected.id) related.add(relation.sourceNodeId);
    }
    return related;
  }, [nodeBySlug, graphState.selectedSlug, activeRelations]);
  const layoutSelectedSlug = graphState.layout === "local" ? graphState.selectedSlug : "";
  const layoutBasePositions = useMemo(() => computeGraphLayout(
    graphState.layout,
    visibleNodes,
    visibleRelations,
    domains,
    layoutSelectedSlug,
    graphState.layoutDirection,
    nodeMetrics,
  ), [graphState.layout, graphState.layoutDirection, layoutSelectedSlug, visibleNodes, visibleRelations, domains, nodeMetrics]);
  const positions = useMemo(() => {
    const saved = graphState.positionsByLayout[graphState.layout] ?? {};
    const applied = new Map<number, GraphPosition>();
    for (const node of visibleNodes) {
      const identity = graphState.layout === "local" ? `${graphState.selectedSlug}::${node.slug}` : node.slug;
      const savedKey = `${graphState.contentDensity}::${identity}`;
      const savedPosition = saved[savedKey];
      applied.set(node.id, savedPosition ?? layoutBasePositions.get(node.id) ?? { x: 80, y: 80 });
    }
    return applied;
  }, [graphState.layout, graphState.contentDensity, graphState.positionsByLayout, graphState.selectedSlug, visibleNodes, layoutBasePositions]);
  const panoramaSummaries = useMemo(() => graphState.layout === "clusters"
    ? computeDomainPanoramaSummaries(domains, visibleNodes, visibleRelations)
    : [], [graphState.layout, domains, visibleNodes, visibleRelations]);
  const viewportContext = useMemo(() => [
    `geometry-v${GRAPH_LAYOUT_VERSION}`,
    graphState.contentDensity,
    graphState.layout,
    graphState.layoutDirection,
    graphState.scope,
    graphState.domainId,
    graphState.difficulty,
    graphState.mastery,
    graphState.coreOnly ? "core" : "all-core",
    graphState.labOnly ? "lab" : "all-labs",
    [...graphState.relationTypes].sort().join(","),
    graphState.layout === "local" ? graphState.selectedSlug : "",
    visibleNodes.map((node) => node.slug).join(","),
    visibleRelations.map((relation) => relation.id).join(","),
  ].join("|"), [graphState.contentDensity, graphState.layout, graphState.layoutDirection, graphState.scope, graphState.domainId, graphState.difficulty, graphState.mastery, graphState.coreOnly, graphState.labOnly, graphState.relationTypes, graphState.selectedSlug, visibleNodes, visibleRelations]);

  const updateSemanticZoom = useCallback((zoom: number) => {
    const next = getSemanticZoomLevel(zoom, semanticZoomRef.current);
    if (next === semanticZoomRef.current) return;
    semanticZoomRef.current = next;
    setSemanticZoomLevel(next);
  }, []);

  const handleGraphHover = useCallback((slug: string | null) => {
    const root = canvasRef.current;
    if (!root) return;
    root.querySelectorAll(".nx-graph-hover-active, .nx-graph-hover-related, .nx-graph-hover-related-edge").forEach((element) => {
      element.classList.remove("nx-graph-hover-active", "nx-graph-hover-related", "nx-graph-hover-related-edge");
    });
    if (!slug) {
      delete root.dataset.hoveredNode;
      return;
    }
    const node = nodeBySlug.get(slug);
    if (!node) return;
    root.dataset.hoveredNode = String(node.id);
    root.querySelector(`.nx-graph-node-${node.id}`)?.classList.add("nx-graph-hover-active");
    for (const relation of activeRelations) {
      if (relation.sourceNodeId !== node.id && relation.targetNodeId !== node.id) continue;
      const otherId = relation.sourceNodeId === node.id ? relation.targetNodeId : relation.sourceNodeId;
      root.querySelector(`.nx-graph-node-${otherId}`)?.classList.add("nx-graph-hover-related");
      root.querySelectorAll(`.nx-graph-edge-node-${node.id}`).forEach((element) => element.classList.add("nx-graph-hover-related-edge"));
    }
  }, [nodeBySlug, activeRelations]);

  const showNodePreview = useCallback((slug: string, element: HTMLElement, immediate = false) => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current);
    if (previewCloseTimer.current !== null) window.clearTimeout(previewCloseTimer.current);
    const publish = () => {
      const rect = element.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      previewSlugRef.current = slug;
      setPreviewSlug(slug);
      setPreviewAnchor({ top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height });
    };
    if (immediate) publish();
    else previewTimer.current = window.setTimeout(publish, 300);
  }, []);

  const hideNodePreview = useCallback((slug: string) => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current);
    if (previewCloseTimer.current !== null) window.clearTimeout(previewCloseTimer.current);
    previewCloseTimer.current = window.setTimeout(() => {
      if (previewSlugRef.current === slug || previewSlugRef.current === "") {
        previewSlugRef.current = "";
        setPreviewSlug("");
        setPreviewAnchor(null);
        handleGraphHover(null);
      }
      previewCloseTimer.current = null;
    }, 220);
  }, [handleGraphHover]);

  const keepNodePreviewOpen = useCallback(() => {
    if (previewCloseTimer.current !== null) window.clearTimeout(previewCloseTimer.current);
    previewCloseTimer.current = null;
  }, []);

  const dismissNodePreview = useCallback(() => {
    if (previewTimer.current !== null) window.clearTimeout(previewTimer.current);
    if (previewCloseTimer.current !== null) window.clearTimeout(previewCloseTimer.current);
    previewTimer.current = null;
    previewCloseTimer.current = null;
    previewSlugRef.current = "";
    setPreviewSlug("");
    setPreviewAnchor(null);
    handleGraphHover(null);
  }, [handleGraphHover]);

  const toggleExpanded = useCallback((slug: string) => {
    const current = getKnowledgeGraphState();
    const set = new Set(current.expandedSlugs);
    if (set.has(slug)) set.delete(slug); else set.add(slug);
    updateKnowledgeGraphState({ expandedSlugs: [...set] });
  }, []);

  const selectNode = useCallback((slug: string, center = true) => {
    const node = nodeBySlug.get(slug);
    if (!node) return;
    recordKnowledgeGraphVisit(slug);
    const current = getKnowledgeGraphState();
    const isPanorama = current.layout === "clusters" && current.presentationMode === "network";
    const patch: Record<string, unknown> = {};
    if (current.scope === "explore" && !current.expandedSlugs.includes(slug)) patch.expandedSlugs = [...current.expandedSlugs, slug];
    if (!eligibleNodes.some((candidate) => candidate.slug === slug)) {
      patch.domainId = null; patch.difficulty = ""; patch.mastery = ""; patch.coreOnly = false; patch.labOnly = false;
    }
    if (isPanorama) {
      patch.layout = "network";
      patch.scope = "all";
      patch.domainId = null;
      patch.expandedSlugs = [];
      patch.pathHighlight = null;
    }
    if (!current.routeStartSlug || !nodeBySlug.has(current.routeStartSlug)) patch.routeStartSlug = slug;
    if (Object.keys(patch).length) updateKnowledgeGraphState(patch);
    if (center && current.presentationMode === "network" && !isPanorama && flowRef.current) {
      const position = positions.get(node.id);
      if (position) void flowRef.current.setCenter(position.x + nodeMetrics.width / 2, position.y + nodeMetrics.height / 2, { duration: 350, zoom: Math.max(1.08, current.viewport?.zoom ?? 0.85) });
      else void flowRef.current.fitView({ nodes: [{ id: String(node.id) }], padding: "35%", duration: 350, maxZoom: 1.15 });
    }
  }, [nodeBySlug, eligibleNodes, positions, nodeMetrics]);

  const selectNodeFromCard = useCallback((slug: string) => {
    selectNode(slug, false);
    setInspectorOpen(true);
  }, [selectNode]);

  const selectNodeFromDirectory = useCallback((slug: string) => {
    const presentation = getKnowledgeGraphState().presentationMode;
    selectNode(slug, presentation === "network");
    setInspectorOpen(true);
    if (window.matchMedia("(max-width: 767px)").matches) setLeftOpen(false);
  }, [selectNode]);

  const openPanoramaNode = useCallback((node: GraphNode) => {
    selectNode(node.slug);
    setInspectorOpen(true);
  }, [selectNode]);

  const graphNodeModels = useMemo<GraphFlowNode[]>(() => visibleNodes.map((node) => {
    const position = positions.get(node.id) ?? { x: 0, y: 0 };
    const activeRoute = pathNodeSet.has(node.slug) ? graphState.pathHighlight?.kind ?? "relationship" : recommendedSlugs.has(node.slug) ? "recommended" : "none";
    return {
      id: String(node.id),
      type: "knowledgeNode",
      position,
      className: `nx-graph-node-${node.id}${node.slug === graphState.selectedSlug ? " nx-graph-node--selected" : selectedRelatedNodeIds.has(node.id) ? " nx-graph-node--selected-related" : ""}`,
      data: {
        node,
        selectedSlug: graphState.selectedSlug,
        contentDensity: graphState.contentDensity,
        semanticLevel: effectiveSemanticLevel,
        scope: graphState.scope,
        vertical: graphState.layoutDirection === "TB" && (graphState.layout === "hierarchy" || graphState.layout === "local"),
        expanded: graphState.expandedSlugs.includes(node.slug),
        canExpand: (() => {
          const distance = visibleNodeDistances.get(node.slug) ?? 0;
          const expanded = graphState.expandedSlugs.includes(node.slug);
          return distance < 2 && (expanded || activeRelations.some((relation) => {
            if (relation.sourceNodeId === node.id) return !visibleSlugSet.has(nodeById.get(relation.targetNodeId)?.slug ?? "");
            if (relation.targetNodeId === node.id) return !visibleSlugSet.has(nodeById.get(relation.sourceNodeId)?.slug ?? "");
            return false;
          }));
        })(),
        routeKind: activeRoute,
        routeStep: recommendedOrder.get(node.slug) ?? (graphState.pathHighlight?.nodeSlugs.indexOf(node.slug) ?? -1) + 1,
        onToggleExpand: toggleExpanded,
        onSelectNode: selectNodeFromCard,
        onPreviewEnter: showNodePreview,
        onPreviewLeave: hideNodePreview,
        onGraphHover: handleGraphHover,
      },
      style: { width: nodeMetrics.width, height: nodeMetrics.height, zIndex: 2 },
      draggable: true,
      selectable: true,
      focusable: true,
    };
  }), [visibleNodes, positions, pathNodeSet, graphState.selectedSlug, graphState.contentDensity, graphState.layout, graphState.layoutDirection, graphState.scope, graphState.expandedSlugs, graphState.pathHighlight, recommendedSlugs, recommendedOrder, activeRelations, visibleNodeDistances, visibleSlugSet, selectedRelatedNodeIds, nodeById, nodeMetrics, effectiveSemanticLevel, toggleExpanded, selectNodeFromCard, showNodePreview, hideNodePreview, handleGraphHover]);

  const graphEdges = useMemo<GraphFlowEdge[]>(() => visibleRelations.map((relation) => {
    const source = nodeById.get(relation.sourceNodeId);
    const target = nodeById.get(relation.targetNodeId);
    const highlight = pathEdgeSet.has(relation.id) ? graphState.pathHighlight?.kind ?? "relationship" : recommendedEdgeIds.has(relation.id) ? "recommended" : "none";
    const color = highlight === "relationship" ? "var(--graph-selected)" : highlight === "dependency" ? "var(--graph-learned)" : highlight === "recommended" ? "var(--graph-path)" : relationColor(relation.relationType);
    const relatedToSelected = Boolean(selectedNode && (relation.sourceNodeId === selectedNode.id || relation.targetNodeId === selectedNode.id));
    return {
      id: `relation-${relation.id}`,
      source: String(relation.sourceNodeId),
      target: String(relation.targetNodeId),
      type: "knowledgeRelation",
      className: `nx-graph-edge-node-${relation.sourceNodeId} nx-graph-edge-node-${relation.targetNodeId}${relatedToSelected ? " nx-graph-selected-related-edge" : ""}`,
      data: { relationType: relation.relationType, description: relation.description, weight: relation.weight, highlight, contentDensity: graphState.contentDensity, semanticLevel: effectiveSemanticLevel, relatedToSelected },
      markerEnd: relationIsDirected(relation.relationType) ? { type: MarkerType.ArrowClosed, color } : undefined,
      style: { stroke: color, strokeWidth: highlight === "none" ? Math.min(2.5, 1.15 + Math.max(0, Number(relation.weight) || 0) * 0.22) : 2.8 },
      ariaLabel: `${source?.title ?? ""} ${RELATION_META[relation.relationType]?.label ?? relation.relationType} ${target?.title ?? ""}${relation.description ? `：${relation.description}` : ""}`,
      selectable: false,
      focusable: false,
    };
  }), [visibleRelations, nodeById, selectedNode, pathEdgeSet, graphState.pathHighlight, graphState.contentDensity, effectiveSemanticLevel, recommendedEdgeIds]);

  useLayoutEffect(() => { setFlowNodes(graphNodeModels); }, [graphNodeModels, setFlowNodes]);

  useEffect(() => {
    if (!flowReady || !loaded || !nodesInitialized || !flowRef.current || flowNodes.length === 0 || didApplyInitialView.current) return;
    didApplyInitialView.current = true;
    const state = getKnowledgeGraphState();
    const viewport = state.viewportContext === viewportContext ? state.viewport : null;
    if (viewport) void flowRef.current.setViewport(viewport, { duration: 0 });
    else void flowRef.current.fitView({ padding: "14%", duration: 250, maxZoom: 1.05 });
    previousSelectedSlug.current = state.selectedSlug;
    previousVisibleNodeKey.current = visibleNodeKey;
    previousLayoutState.current = { layout: state.layout, direction: state.layoutDirection, scope: state.scope, selectedSlug: state.layout === "local" ? state.selectedSlug : "", density: state.contentDensity, presentation: state.presentationMode };
  }, [flowReady, loaded, nodesInitialized, flowNodes.length, visibleNodeKey, viewportContext]);

  useEffect(() => {
    if (!didApplyInitialView.current || !flowRef.current || !flowNodes.length) return;
    const previous = previousSelectedSlug.current;
    previousSelectedSlug.current = graphState.selectedSlug;
    if (previous && previous !== graphState.selectedSlug && graphState.layout === "local") {
      const node = nodeBySlug.get(graphState.selectedSlug);
      const point = node ? positions.get(node.id) : null;
      if (point) void flowRef.current.setCenter(point.x + nodeMetrics.width / 2, point.y + nodeMetrics.height / 2, { duration: 300 });
    }
  }, [graphState.selectedSlug, graphState.layout, flowNodes.length, nodeBySlug, positions, nodeMetrics]);

  const handleNodeDragStop = useCallback((_event: MouseEvent | TouchEvent, node: GraphFlowNode) => {
    const nodeData = nodeById.get(Number(node.id));
    if (!nodeData) return;
    updateKnowledgeGraphState((current) => {
      const layoutPositions = { ...(current.positionsByLayout[current.layout] ?? {}) };
      const identity = current.layout === "local" ? `${current.selectedSlug}::${nodeData.slug}` : nodeData.slug;
      layoutPositions[`${current.contentDensity}::${identity}`] = node.position;
      return { positionsByLayout: { ...current.positionsByLayout, [current.layout]: layoutPositions } };
    });
  }, [nodeById]);

  const focusVisible = useCallback((slugs?: string[]) => {
    const targets = slugs?.map((slug) => nodeBySlug.get(slug)).filter((node): node is GraphNode => Boolean(node)) ?? [];
    if (targets.length) {
      void flowRef.current?.fitView({ nodes: targets.map((node) => ({ id: String(node.id) })), padding: "28%", duration: 420, maxZoom: 1.18 });
    } else {
      void flowRef.current?.fitView({ padding: "14%", duration: 380, maxZoom: 1.05 });
    }
  }, [nodeBySlug]);

  const handleMoveEnd = useCallback((_event: MouseEvent | TouchEvent | null, viewport: { x: number; y: number; zoom: number }) => {
    updateKnowledgeGraphState({ viewport, viewportContext });
  }, [viewportContext]);

  const enterDomain = useCallback((domainId: number) => {
    const domain = domains.find((item) => item.id === domainId);
    if (!domain) return;
    const entering = getKnowledgeGraphState().domainId !== domainId;
    updateKnowledgeGraphState({
      domainId: entering ? domainId : null,
      difficulty: "",
      mastery: "",
      coreOnly: false,
      labOnly: false,
      layout: "network",
      presentationMode: "network",
      scope: "all",
      expandedSlugs: [],
      pathHighlight: null,
    });
    setInspectorOpen(false);
    setNotice(entering ? `已进入「${domain.name}」领域网络；画布只显示该领域实际存在的节点与内部关系。` : "已返回全部领域集群与真实跨领域关系。");
  }, [domains]);

  useEffect(() => {
    const element = canvasRef.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let previousSize: { width: number; height: number } | null = null;
    let resizeTimer: number | null = null;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const nextSize = { width: rect.width, height: rect.height };
      const changedEnough = previousSize !== null
        && (Math.abs(nextSize.width - previousSize.width) > 32 || Math.abs(nextSize.height - previousSize.height) > 32);
      previousSize = nextSize;
      if (!changedEnough || !didApplyInitialView.current || !visibleNodes.length) return;
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (flowRef.current) void flowRef.current.fitView({ padding: "14%", duration: 260, maxZoom: 1.08 });
      }, 140);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
    };
  }, [visibleNodes.length]);

  useEffect(() => {
    if (graphState.presentationMode === "reading") return;
    const currentLayoutState = { layout: graphState.layout, direction: graphState.layoutDirection, scope: graphState.scope, selectedSlug: layoutSelectedSlug, density: graphState.contentDensity, presentation: graphState.presentationMode };
    const previous = previousLayoutState.current;
    if (!didApplyInitialView.current || !previous) {
      previousLayoutState.current = currentLayoutState;
      previousVisibleNodeKey.current = visibleNodeKey;
      return;
    }
    const layoutChanged = previous.layout !== currentLayoutState.layout;
    const directionChanged = previous.direction !== currentLayoutState.direction;
    const scopeChanged = previous.scope !== currentLayoutState.scope;
    const localRootChanged = currentLayoutState.layout === "local" && previous.selectedSlug !== currentLayoutState.selectedSlug;
    const densityChanged = previous.density !== currentLayoutState.density;
    const presentationChanged = previous.presentation !== currentLayoutState.presentation;
    const visibleSetChanged = previousVisibleNodeKey.current !== visibleNodeKey;
    previousLayoutState.current = currentLayoutState;
    previousVisibleNodeKey.current = visibleNodeKey;
    if (presentationChanged && !layoutChanged && !directionChanged && !scopeChanged && !localRootChanged && !visibleSetChanged) return;
    if ((!densityChanged && !layoutChanged && !directionChanged && !scopeChanged && !localRootChanged && !visibleSetChanged) || visibleNodes.length === 0) return;
    if (graphState.presentationMode !== "network" || graphState.layout === "clusters") return;
    const timer = window.setTimeout(() => { void flowRef.current?.fitView({ padding: "14%", duration: 320, maxZoom: 1.08 }); }, 100);
    return () => window.clearTimeout(timer);
  }, [graphState.layout, graphState.layoutDirection, graphState.scope, layoutSelectedSlug, graphState.contentDensity, graphState.presentationMode, visibleNodeKey, visibleNodes.length]);

  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && filteredSearchNodes[0]) {
      event.preventDefault();
      selectNode(filteredSearchNodes[0].slug);
      setInspectorOpen(true);
      updateKnowledgeGraphState({ query: "" });
    }
    if (event.key === "Escape") updateKnowledgeGraphState({ query: "" });
  };

  const onSelectSearchNode = (node: GraphNode) => {
    selectNode(node.slug);
    setInspectorOpen(true);
    updateKnowledgeGraphState({ query: "" });
  };

  const clearFilters = () => updateKnowledgeGraphState({ domainId: null, difficulty: "", mastery: "", coreOnly: false, labOnly: false, relationTypes: [...DEFAULT_RELATIONS] });

  const onLayoutChange = (layout: GraphLayout) => {
    if (layout === "local") {
      const rootSlug = graphState.selectedSlug || visibleNodes[0]?.slug || "";
      updateKnowledgeGraphState({ layout, presentationMode: "network", scope: "explore", expandedSlugs: rootSlug ? [...new Set([...graphState.expandedSlugs, rootSlug])] : [] });
    } else {
      updateKnowledgeGraphState({ layout, presentationMode: "network", scope: "all" });
    }
  };

  const toggleScope = () => {
    if (graphState.scope === "all") {
      const root = graphState.selectedSlug || visibleNodes[0]?.slug || "";
      updateKnowledgeGraphState({ layout: "local", presentationMode: "network", scope: "explore", expandedSlugs: root ? [...new Set([...graphState.expandedSlugs, root])] : [] });
    } else {
      updateKnowledgeGraphState({ layout: "network", presentationMode: "network", scope: "all" });
    }
  };

  const startRelationshipPath = () => {
    const route = findShortestGraphPath(graphState.routeStartSlug, graphState.routeEndSlug, eligibleNodes, activeRelations, graphState.relationTypes, "relations");
    if (!route) {
      setNotice("未找到符合当前关系筛选和方向规则的路径。图谱不会反转有向关系或推造缺失边。");
      return;
    }
    const highlight: GraphPathHighlight = { kind: "relationship", startSlug: graphState.routeStartSlug, endSlug: graphState.routeEndSlug, ...route };
    updateKnowledgeGraphState({ pathHighlight: highlight, recommendedPathSlug: "", scope: "all" });
    recordKnowledgeGraphVisit(graphState.routeStartSlug);
    setNotice(route.relationIds.length ? `找到 ${route.relationIds.length} 条真实关系构成的最短路径。` : "起点与终点相同，路径长度为 0。");
    focusVisible(route.nodeSlugs);
  };

  const startDependencyPath = () => {
    const start = graphState.selectedSlug;
    const end = graphState.dependencyTargetSlug;
    const dependencyTypes = graphState.relationTypes.filter((type) => ["prerequisite", "dependency", "next"].includes(type));
    const route = findShortestGraphPath(start, end, eligibleNodes, activeRelations, dependencyTypes, "dependencies");
    if (!route) {
      setNotice("未找到只由真实前置、工程依赖或后续进阶关系构成的有向学习路径；未使用无向关系补足。");
      return;
    }
    const highlight: GraphPathHighlight = { kind: "dependency", startSlug: start, endSlug: end, ...route };
    updateKnowledgeGraphState({ pathHighlight: highlight, recommendedPathSlug: "", scope: "all" });
    setNotice(route.relationIds.length ? `找到 ${route.relationIds.length} 条真实依赖关系构成的路径。` : "起点与目标相同，路径长度为 0。");
    focusVisible(route.nodeSlugs);
  };

  const clearPath = () => {
    updateKnowledgeGraphState({ pathHighlight: null });
    setNotice("已清除计算路径高亮。");
  };

  const onMasteryChange = async (level: string) => {
    if (!selectedNode) return;
    setIsUpdatingMastery(true);
    setMasteryError("");
    setNotice("");
    try {
      const response = await fetch("/api/mastery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeSlug: selectedNode.slug, level, action: "read" }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "掌握状态保存失败。");
      const refreshed = await fetch("/api/graph", { cache: "no-store" });
      if (!refreshed.ok) throw new Error("掌握度已保存，但图谱状态刷新失败；请重新载入图谱确认。");
      const refreshedGraph = normalizeKnowledgeGraphResponse(await refreshed.json());
      const updatedNode = refreshedGraph.nodes.find((node) => node.slug === selectedNode.slug);
      if (updatedNode) setGraphNodes((current) => current.map((node) => node.slug === selectedNode.slug ? updatedNode : node));
      setNotice("学习状态已通过掌握度接口保存，并从数据库刷新。");
    } catch (reason) {
      setMasteryError(reason instanceof Error ? reason.message : "无法保存掌握状态。");
    } finally {
      setIsUpdatingMastery(false);
    }
  };

  const onFullscreen = async () => {
    if (!shellRef.current) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current.requestFullscreen();
    } catch {
      setNotice("浏览器未允许图谱进入全屏模式。");
    }
  };

  const matchingRelationCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const relation of relations) counts[relation.relationType] = (counts[relation.relationType] ?? 0) + 1;
    return counts;
  }, [relations]);
  const selectedRelations = useMemo(() => {
    if (!selectedNode) return [];
    return activeRelations.flatMap((relation) => {
      if (relation.sourceNodeId !== selectedNode.id && relation.targetNodeId !== selectedNode.id) return [];
      const outgoing = relation.sourceNodeId === selectedNode.id;
      const other = nodeById.get(outgoing ? relation.targetNodeId : relation.sourceNodeId);
      return other ? [{ relation, other, outgoing }] : [];
    });
  }, [selectedNode, activeRelations, nodeById]);
  const relatedPaths = useMemo(() => selectedNode ? paths.filter((path) => path.nodeIds.includes(selectedNode.id)) : [], [paths, selectedNode]);
  const currentPathInView = graphState.pathHighlight ? graphState.pathHighlight.nodeSlugs.filter((slug) => visibleSlugSet.has(slug)).length : 0;
  const currentPathHidden = graphState.pathHighlight ? graphState.pathHighlight.nodeSlugs.length - currentPathInView : 0;
  const currentLayout = GRAPH_LAYOUTS.find((item) => item.id === graphState.layout) ?? GRAPH_LAYOUTS[0];
  const allLearningLevels = Object.entries(MASTERY_META);
  const savedHistory = graphState.history.map((slug) => nodeBySlug.get(slug)).filter((node): node is GraphNode => Boolean(node));
  const visibleRecommendedCount = activeRecommendedPath ? graphNodes.filter((node) => recommendedSlugs.has(node.slug) && visibleSlugSet.has(node.slug)).length : 0;
  const hasActiveNodeFilters = Boolean(graphState.domainId !== null || graphState.difficulty || graphState.mastery || graphState.coreOnly || graphState.labOnly);
  const revealSelectedRelations = () => {
    if (!selectedNode) return;
    const relatedSlugs = [...new Set(selectedRelations.map(({ other }) => other.slug))];
    const highlightedNodes = [selectedNode.slug, ...relatedSlugs];
    const highlight: GraphPathHighlight | null = selectedRelations.length ? {
      kind: "relationship",
      startSlug: selectedNode.slug,
      endSlug: relatedSlugs[relatedSlugs.length - 1] ?? selectedNode.slug,
      nodeSlugs: highlightedNodes,
      relationIds: selectedRelations.map(({ relation }) => relation.id),
    } : null;
    updateKnowledgeGraphState({ presentationMode: "network", layout: "network", scope: "all", pathHighlight: highlight });
    setInspectorOpen(true);
    setNotice(selectedRelations.length ? `已展开当前节点的 ${selectedRelations.length} 条筛选后真实关联关系。` : "当前关系筛选下没有可展开的直接关联。");
    window.setTimeout(() => {
      window.requestAnimationFrame(() => focusVisible(highlightedNodes));
    }, 80);
  };

  return (
    <section
      ref={shellRef}
      className={`nx-knowledge-graph-workbench relative flex min-h-0 flex-col overflow-hidden border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] ${mode === "full" ? "h-[calc(100dvh-3.5rem)] rounded-none border-x-0 border-b-0" : "h-[min(80vh,860px)] min-h-[620px] rounded-lg shadow-sm"} ${isFullscreen ? "h-screen rounded-none border-0" : ""}`}
      aria-label={mode === "full" ? "完整知识图谱工作台" : "知识库内嵌关系探索工作台"}
    >
      <header className="relative z-20 flex min-h-12 flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1.5 sm:px-3">
        <button type="button" onClick={() => setLeftOpen((open) => !open)} aria-label={leftOpen ? "折叠筛选侧栏" : "展开筛选侧栏"} title={leftOpen ? "折叠筛选" : "筛选与图例"} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
          {leftOpen ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
        </button>
        <div className="relative min-w-[180px] flex-1 sm:max-w-[360px]">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            value={graphState.query}
            onChange={(event) => updateKnowledgeGraphState({ query: event.target.value })}
            onKeyDown={onSearchKeyDown}
            aria-label="搜索并定位知识图谱节点"
            placeholder="搜索标题、英文名、别名…"
            autoComplete="off"
            className="h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] pl-8 pr-8 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring)]/30"
          />
          {graphState.query && <button type="button" aria-label="清除搜索" onClick={() => updateKnowledgeGraphState({ query: "" })} className="absolute right-2 top-2 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-3.5 w-3.5" /></button>}
          {graphState.query.trim() && <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-72 overflow-y-auto rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-xl">
            {filteredSearchNodes.length ? filteredSearchNodes.map((node) => <button key={node.id} type="button" onClick={() => onSelectSearchNode(node)} className="flex w-full items-start gap-2 border-b border-[var(--border-default)] px-3 py-2.5 text-left last:border-b-0 hover:bg-[var(--bg-subtle)]">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: getGraphNodeColor(node) }} />
              <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-medium text-[var(--text-primary)]">{node.title}</span><span className="mt-0.5 block truncate text-[9px] text-[var(--text-muted)]">{node.domainName} · {node.enTitle}{node.aliases.length ? ` · ${node.aliases.slice(0, 2).join(" / ")}` : ""}</span></span>
              <Focus className="mt-0.5 h-3 w-3 shrink-0 text-[var(--accent-text)]" />
            </button>) : <div className="px-3 py-4 text-center text-[10px] text-[var(--text-muted)]">未找到匹配节点；可搜索中英文名、别名或 slug。</div>}
          </div>}
        </div>
        <div role="group" aria-label="图谱展示布局" className="inline-flex h-8 shrink-0 items-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
          <button type="button" aria-pressed={graphState.presentationMode === "network"} onClick={() => updateKnowledgeGraphState({ presentationMode: "network" })} title="保留关系网络与领域聚类" className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[9px] ${graphState.presentationMode === "network" ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"}`}><Network className="h-3 w-3" /><span>网络布局</span></button>
          <button type="button" aria-pressed={graphState.presentationMode === "reading"} onClick={() => updateKnowledgeGraphState({ presentationMode: "reading" })} title="以可滚动卡片阅读当前筛选的知识" className={`inline-flex h-7 items-center gap-1 rounded px-2 text-[9px] ${graphState.presentationMode === "reading" ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"}`}><LayoutGrid className="h-3 w-3" /><span>阅读布局</span></button>
        </div>
        <div role="group" aria-label="节点内容密度" className="inline-flex h-8 shrink-0 items-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5">
          {([["overview", "概览"], ["reading", "阅读"], ["detailed", "详细"]] as Array<[GraphContentDensity, string]>).map(([density, label]) => <button key={density} type="button" aria-pressed={graphState.contentDensity === density} onClick={() => updateKnowledgeGraphState({ contentDensity: density })} className={`h-7 rounded px-1.5 text-[8px] sm:px-2 sm:text-[9px] ${graphState.contentDensity === density ? "bg-[var(--bg-elevated)] font-medium text-[var(--accent-text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"}`}>{label}</button>)}
        </div>
        <label className="flex h-8 shrink-0 items-center gap-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-secondary)]">
          <Layers3 className="h-3 w-3 text-[var(--accent-text)]" />
          <span className="sr-only">图谱布局</span>
          <select value={graphState.layout} onChange={(event) => onLayoutChange(event.target.value as GraphLayout)} aria-label="选择图谱布局" className="max-w-[130px] bg-transparent text-[10px] text-[var(--text-primary)] outline-none">
            {GRAPH_LAYOUTS.map((layout) => <option key={layout.id} value={layout.id}>{layout.label}</option>)}
          </select>
        </label>
        {(graphState.layout === "hierarchy" || graphState.layout === "local") && <label className="flex h-8 shrink-0 items-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5">
          <span className="sr-only">依赖布局方向</span>
          <select aria-label="依赖布局方向" value={graphState.layoutDirection} onChange={(event) => updateKnowledgeGraphState({ layoutDirection: event.target.value as GraphLayoutDirection })} className="max-w-[92px] bg-transparent text-[10px] text-[var(--text-primary)] outline-none">
            <option value="LR">左 → 右</option>
            <option value="TB">上 → 下</option>
          </select>
        </label>}
        {graphState.domainId !== null && <button type="button" onClick={() => graphState.layout === "clusters" ? updateKnowledgeGraphState({ domainId: null }) : enterDomain(graphState.domainId!)} aria-label={graphState.layout === "clusters" ? "清除领域筛选" : "返回全部领域网络"} title={graphState.layout === "clusters" ? "清除领域筛选并保留领域全景" : "返回全部领域网络"} className="hidden h-8 max-w-[150px] shrink-0 items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 text-[9px] text-[var(--accent-text)] sm:inline-flex">
          <span className="truncate">{domains.find((domain) => domain.id === graphState.domainId)?.name ?? `领域 ${graphState.domainId}`}</span><X className="h-3 w-3 shrink-0" />
        </button>}
        <button type="button" aria-pressed={graphState.scope === "explore"} onClick={toggleScope} title={graphState.scope === "explore" ? "返回全局图谱" : "从当前焦点开始逐层探索"} className={`inline-flex h-8 shrink-0 items-center gap-1 rounded border px-2 text-[10px] ${graphState.scope === "explore" ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)]"}`}>
          <Network className="h-3 w-3" /><span className="hidden sm:inline">{graphState.scope === "explore" ? "局部展开" : "局部探索"}</span>
        </button>
        {(graphState.presentationMode === "reading" || graphState.layout !== "clusters") && <button type="button" onClick={() => setInspectorOpen((open) => !open)} aria-label={inspectorOpen ? "关闭节点详情" : "打开节点详情"} title="节点详情与路径操作" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)] xl:hidden">
          {inspectorOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
        </button>}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {graphState.presentationMode === "network" && graphState.layout !== "clusters" && <>
            <button type="button" onClick={() => focusVisible()} aria-label="适配全部可见节点" title="适配画布" className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]"><Focus className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => setMiniMapOpen((open) => !open)} aria-pressed={miniMapOpen} aria-label={miniMapOpen ? "隐藏缩略导航图" : "显示缩略导航图"} title="MiniMap" className={`hidden h-8 w-8 items-center justify-center rounded border border-[var(--border-default)] sm:inline-flex ${miniMapOpen ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--bg-canvas)] text-[var(--text-secondary)]"}`}><Share2 className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => { const viewport = graphState.viewport; if (viewport) void flowRef.current?.zoomTo(Math.min(2.1, viewport.zoom + 0.18), { duration: 180 }); }} aria-label="放大图谱" title="放大" className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]"><ZoomIn className="h-3.5 w-3.5" /></button>
            <button type="button" onClick={() => { const viewport = graphState.viewport; if (viewport) void flowRef.current?.zoomTo(Math.max(0.08, viewport.zoom - 0.18), { duration: 180 }); }} aria-label="缩小图谱" title="缩小" className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]"><ZoomOut className="h-3.5 w-3.5" /></button>
          </>}
          <button type="button" onClick={onFullscreen} aria-label={isFullscreen ? "退出全屏图谱" : "全屏图谱"} title={isFullscreen ? "退出全屏" : "全屏"} className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--accent-text)]">{isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}</button>
          {mode === "full" ? <Link href={`/knowledge?mode=graph${graphState.selectedSlug ? `&focus=${encodeURIComponent(graphState.selectedSlug)}` : ""}`} aria-label="内嵌工作台：返回知识库关系探索" title="保留当前图谱状态并返回内嵌工作台" className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] md:w-auto md:gap-1 md:px-2"><BookOpen className="h-3 w-3" /><span className="hidden md:inline">内嵌工作台</span></Link> : <Link href={`/graph${graphState.selectedSlug ? `?focus=${encodeURIComponent(graphState.selectedSlug)}` : ""}`} aria-label="完整工作台：打开完整图谱工作台" title="打开完整图谱工作台" className="inline-flex h-8 w-8 items-center justify-center rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[10px] font-medium text-[var(--accent-text)] hover:border-[var(--accent)] sm:w-auto sm:gap-1 sm:px-2"><ExternalLink className="h-3 w-3" /><span className="hidden sm:inline">完整工作台</span></Link>}
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {leftOpen && <aside className="absolute inset-y-0 left-0 z-30 flex w-[min(86vw,270px)] shrink-0 flex-col overflow-y-auto border-r border-[var(--border-default)] bg-[var(--bg-surface)] shadow-lg md:relative md:z-10 md:w-[228px] md:shadow-none xl:w-[242px]" aria-label="图谱筛选侧栏">
          <div className="flex items-start justify-between border-b border-[var(--border-default)] px-3 py-3">
            <div><div className="text-[10px] font-semibold tracking-[0.13em] text-[var(--accent-text)]">GRAPH FILTERS</div><h2 className="mt-0.5 text-xs font-semibold text-[var(--text-primary)]">筛选与图例</h2><p className="mt-1 text-[9px] text-[var(--text-muted)]">筛选只影响视图，不改数据库关系。</p></div>
            <button type="button" aria-label="关闭筛选侧栏" onClick={() => setLeftOpen(false)} className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"><X className="h-3.5 w-3.5" /></button>
          </div>
          <div className="space-y-4 px-3 py-3">
            <div className="grid grid-cols-2 gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2">
              <div><div className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">{visibleNodes.length}<span className="ml-1 text-[9px] font-normal text-[var(--text-muted)]">/ {graphNodes.length}</span></div><div className="text-[9px] text-[var(--text-muted)]">可见节点</div></div>
              <div><div className="font-mono text-sm font-semibold tabular-nums text-[var(--text-primary)]">{visibleRelations.length}<span className="ml-1 text-[9px] font-normal text-[var(--text-muted)]">/ {relations.length}</span></div><div className="text-[9px] text-[var(--text-muted)]">真实关系</div></div>
            </div>
            <div className="space-y-2.5">
              <label className="block text-[10px] font-medium text-[var(--text-secondary)]">技术领域
                <select value={graphState.domainId === null ? "" : String(graphState.domainId)} onChange={(event) => updateKnowledgeGraphState({ domainId: normalizeStableId(event.target.value) })} className="mt-1 block h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)]">
                  <option value="">全部领域</option>{domains.map((domain) => <option key={domain.id} value={domain.id}>{domain.name}</option>)}
                </select>
              </label>
              <label className="block text-[10px] font-medium text-[var(--text-secondary)]">难度
                <select value={graphState.difficulty} onChange={(event) => updateKnowledgeGraphState({ difficulty: event.target.value })} className="mt-1 block h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)]">
                  <option value="">全部难度</option>{Object.entries(DIFFICULTY_META).map(([level, meta]) => <option key={level} value={level}>{meta.label}</option>)}
                </select>
              </label>
              <label className="block text-[10px] font-medium text-[var(--text-secondary)]">学习状态
                <select value={graphState.mastery} onChange={(event) => updateKnowledgeGraphState({ mastery: event.target.value })} className="mt-1 block h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)]">
                  <option value="">全部学习状态</option>{allLearningLevels.map(([level, meta]) => <option key={level} value={level}>{meta.label}</option>)}
                </select>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[10px] text-[var(--text-secondary)]">
                <input type="checkbox" checked={graphState.coreOnly} onChange={(event) => updateKnowledgeGraphState({ coreOnly: event.target.checked })} className="accent-[var(--accent)]" />仅核心知识点
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-[10px] text-[var(--text-secondary)]">
                <input type="checkbox" checked={graphState.labOnly} onChange={(event) => updateKnowledgeGraphState({ labOnly: event.target.checked })} className="accent-[var(--accent)]" />仅含实验的节点
              </label>
              {hasActiveNodeFilters && <button type="button" onClick={clearFilters} className="inline-flex items-center gap-1 text-[9px] text-[var(--accent-text)] hover:underline"><RotateCcw className="h-3 w-3" />清除节点筛选</button>}
            </div>
            <KnowledgeGraphDirectory domains={domains} nodes={visibleNodes} selectedSlug={graphState.selectedSlug} query={activeSearchQuery} onSelect={selectNodeFromDirectory} />
            <div className="border-t border-[var(--border-default)] pt-3">
              <div className="mb-1.5 flex items-center justify-between"><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">关系类型</h3><button type="button" onClick={() => updateKnowledgeGraphState({ relationTypes: graphState.relationTypes.length === DEFAULT_RELATIONS.length ? [] : [...DEFAULT_RELATIONS] })} className="text-[9px] text-[var(--accent-text)] hover:underline">{graphState.relationTypes.length === DEFAULT_RELATIONS.length ? "全不选" : "全选"}</button></div>
              <div className="space-y-0.5">{Object.keys(RELATION_META).map((type) => <RelationToggle key={type} type={type} active={graphState.relationTypes.includes(type)} count={matchingRelationCounts[type] ?? 0} onClick={() => {
                const selected = new Set(graphState.relationTypes);
                if (selected.has(type)) selected.delete(type); else selected.add(type);
                updateKnowledgeGraphState({ relationTypes: [...selected] });
              }} />)}</div>
            </div>
            <div className="border-t border-[var(--border-default)] pt-3">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">推荐学习路线</h3><Link href="/paths" className="text-[9px] text-[var(--accent-text)] hover:underline">学习计划</Link></div>
              <select value={graphState.recommendedPathSlug} onChange={(event) => updateKnowledgeGraphState({ recommendedPathSlug: event.target.value, pathHighlight: null })} className="block h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[9px] text-[var(--text-primary)]" aria-label="高亮数据库中的学习路线">
                <option value="">不高亮路线</option>{paths.map((path) => <option key={path.slug} value={path.slug}>{path.title}</option>)}
              </select>
              {activeRecommendedPath && <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2">
                <p className="text-[9px] leading-relaxed text-[var(--text-secondary)]">按学习计划已登记顺序高亮 {activeRecommendedPath.nodeIds.length} 个知识点；只强调其中实际存在的关系边，不补造连线。</p>
                <p className="mt-1 font-mono text-[9px] text-[var(--text-muted)]">当前可见 {visibleRecommendedCount}/{activeRecommendedPath.nodeIds.length} 个</p>
                <Link href={`/paths?slug=${encodeURIComponent(activeRecommendedPath.slug)}`} className="mt-1.5 inline-flex items-center gap-1 text-[9px] text-[var(--accent-text)] hover:underline">打开此学习计划<ArrowRight className="h-3 w-3" /></Link>
              </div>}
            </div>
            <div className="border-t border-[var(--border-default)] pt-3">
              <div className="mb-2 flex items-center gap-1.5"><History className="h-3 w-3 text-[var(--text-muted)]" /><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">探索历史</h3></div>
              {savedHistory.length ? <div className="space-y-0.5">{savedHistory.slice(0, 6).map((node) => <button key={node.slug} type="button" onClick={() => selectNode(node.slug)} className={`flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left text-[9px] hover:bg-[var(--bg-subtle)] ${node.slug === graphState.selectedSlug ? "text-[var(--accent-text)]" : "text-[var(--text-secondary)]"}`}><span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: getGraphNodeColor(node) }} /><span className="min-w-0 flex-1 truncate">{node.title}</span>{node.slug === graphState.selectedSlug && <ChevronRight className="h-3 w-3" />}</button>)}</div> : <p className="text-[9px] text-[var(--text-muted)]">选择节点后在此保留最近浏览。</p>}
            </div>
            <div className="border-t border-[var(--border-default)] pt-3">
              <div className="mb-1.5 flex items-center gap-1.5"><CircleHelp className="h-3 w-3 text-[var(--text-muted)]" /><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">视觉语义</h3></div>
              <div className="space-y-1.5 text-[9px] text-[var(--text-muted)]"><div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-[var(--graph-learned)]" />节点色点表示领域；外圈点表示真实学习掌握等级</div><div className="flex items-center gap-2"><span className="h-[2px] w-5 bg-[var(--graph-selected)]" />实线箭头按记录方向；对比/替代关系不加方向</div><div className="flex items-center gap-2"><span className="h-[2px] w-5 border-t border-dashed border-[var(--graph-path)]" />虚线样式遵循已有关系类型元信息</div></div>
            </div>
          </div>
        </aside>}

        <div className="relative flex min-w-0 flex-1">
          <div ref={canvasRef} data-selected-node={selectedNode && visibleIdSet.has(selectedNode.id) ? selectedNode.id : ""} className="nx-graph-flow relative min-h-0 min-w-0 flex-1 overflow-hidden bg-[var(--bg-canvas)]" aria-label={graphState.presentationMode === "reading" ? "知识阅读卡片画布" : graphState.layout === "clusters" ? "可滚动的数据库领域全景" : "交互式知识关系画布"} aria-busy={loading}>
            {loading && !loaded && <div role="status" aria-live="polite" className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--bg-canvas)]/80 text-xs text-[var(--text-muted)]"><Network className="mr-2 h-4 w-4 animate-pulse text-[var(--accent)]" />读取数据库节点与关系…</div>}
            {loading && loaded && <div role="status" aria-live="polite" className="absolute right-3 top-3 z-20 rounded border border-[var(--border-default)] bg-[var(--bg-elevated)]/90 px-2 py-1 text-[9px] text-[var(--text-muted)] shadow-sm">正在同步最新学习状态…</div>}
            {error && !loaded && <div className="absolute inset-0 z-30 flex items-center justify-center p-5">
              <div className="max-w-md rounded-lg border border-[var(--danger)]/40 bg-[var(--bg-elevated)] p-5 text-center shadow-lg"><div className="text-sm font-semibold text-[var(--text-primary)]">图谱数据加载失败</div><p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{error}</p><button type="button" onClick={() => void loadGraph()} className="mt-4 rounded border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--accent-text)] hover:bg-[var(--accent-soft)]">重试</button></div>
            </div>}
            {error && loaded && <div role="alert" className="absolute right-3 top-3 z-20 max-w-[min(90%,420px)] rounded border border-[var(--danger)]/40 bg-[var(--bg-elevated)] px-2 py-1 text-[9px] text-[var(--danger)] shadow-sm">刷新失败，仍显示上次成功加载的数据：{error}</div>}
            {!loading && !error && (graphState.presentationMode === "reading" || graphState.layout !== "clusters") && visibleNodes.length === 0 && <div className="absolute inset-0 z-10 flex items-center justify-center p-5">
              <div className="max-w-sm rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] p-5 text-center"><Filter className="mx-auto h-5 w-5 text-[var(--text-muted)]" /><div className="mt-2 text-xs font-semibold text-[var(--text-primary)]">当前条件下没有可见节点</div><p className="mt-1 text-[10px] text-[var(--text-secondary)]">可以清除领域、难度、掌握度或关系筛选，或重置当前节点筛选。</p><button type="button" onClick={clearFilters} className="mt-3 rounded border border-[var(--border-default)] px-3 py-1.5 text-[10px] text-[var(--accent-text)] hover:bg-[var(--accent-soft)]">清除筛选</button></div>
            </div>}
            {graphState.presentationMode === "reading" ? <KnowledgeGraphReadingView nodes={visibleNodes} relations={visibleRelations} selectedSlug={graphState.selectedSlug} onSelect={selectNodeFromCard} /> : graphState.layout === "clusters" ? <DomainPanorama summaries={panoramaSummaries} activeDomainId={graphState.domainId} onEnterDomain={enterDomain} onOpenNode={openPanoramaNode} /> : <ReactFlow<GraphFlowNode, GraphFlowEdge>
              nodes={flowNodes}
              edges={graphEdges}
              nodeTypes={NODE_TYPES}
              edgeTypes={EDGE_TYPES}
              onInit={(instance) => { flowRef.current = instance; setFlowReady(true); }}
              onNodesChange={onNodesChange}
              onNodeClick={(_event, node) => { selectNode(node.data.node.slug, false); setInspectorOpen(true); }}
              onNodeDragStop={handleNodeDragStop}
              onMoveEnd={handleMoveEnd}
              onPaneClick={() => { if (inspectorOpen) setInspectorOpen(false); }}
              defaultViewport={graphState.viewport ?? { x: 0, y: 0, zoom: 0.78 }}
              minZoom={0.08}
              maxZoom={2.15}
              nodesDraggable
              nodesConnectable={false}
              elementsSelectable
              panOnDrag
              panOnScroll={false}
              zoomOnScroll
              zoomOnPinch
              selectionOnDrag={false}
              fitView={false}
              onlyRenderVisibleElements
              className="bg-[var(--bg-canvas)]"
            >
              <GraphNodeInitializationStatus onChange={setNodesInitialized} />
              <GraphSemanticZoomTracker onZoom={updateSemanticZoom} />
              <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--border-default)" />
              <Controls position="bottom-left" showInteractive={false} />
              {miniMapOpen && <MiniMap position="bottom-right" pannable zoomable nodeColor={(node) => {
                const data = node.data as GraphFlowNodeData | undefined;
                return data?.node ? getGraphNodeColor(data.node) : "var(--accent)";
              }} maskColor="color-mix(in srgb, var(--bg-canvas) 72%, transparent)" />}
            </ReactFlow>}
            {graphState.presentationMode === "network" && graphState.layout !== "clusters" && graphState.pathHighlight && currentPathHidden > 0 && <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded border border-[var(--warning)]/40 bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[9px] text-[var(--text-secondary)] shadow-sm">当前筛选隐藏了路径中的 {currentPathHidden} 个节点；清除相关筛选可查看完整路径。</div>}
            {notice && <div role="status" className="absolute bottom-3 left-1/2 z-20 flex max-w-[min(92%,680px)] -translate-x-1/2 items-start gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-[10px] leading-relaxed text-[var(--text-secondary)] shadow-lg"><span className="flex-1">{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="关闭提示" className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"><X className="h-3 w-3" /></button></div>}
            {previewSlug && previewAnchor && nodeBySlug.has(previewSlug) && <KnowledgeGraphNodePreview node={nodeBySlug.get(previewSlug)!} anchor={previewAnchor} onPointerEnter={keepNodePreviewOpen} onPointerLeave={() => hideNodePreview(previewSlug)} onDismiss={dismissNodePreview} />}
          </div>

          {selectedNode && (graphState.presentationMode === "reading" || graphState.layout !== "clusters") && <aside className={`absolute inset-y-2 right-2 z-30 flex w-[min(88vw,330px)] flex-col overflow-hidden rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl xl:static xl:inset-auto xl:z-10 xl:w-[290px] xl:shrink-0 xl:rounded-none xl:border-y-0 xl:border-r-0 xl:shadow-none ${inspectorOpen ? "flex" : "hidden xl:flex"}`} aria-label="选中节点详情与路径操作">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--border-default)] px-3.5 py-3">
              <div className="min-w-0"><div className="flex items-center gap-1.5 text-[9px] text-[var(--text-muted)]"><span className="h-2 w-2 rounded-full" style={{ backgroundColor: getGraphNodeColor(selectedNode) }} />{selectedNode.domainName} · 节点 {selectedNode.id}</div><h2 className="mt-1 text-sm font-semibold leading-snug text-[var(--text-primary)]">{selectedNode.title}</h2>{selectedNode.enTitle && <p className="mt-0.5 font-mono text-[9px] text-[var(--text-muted)]">{selectedNode.enTitle}</p>}</div>
              <button type="button" aria-label="收起节点详情面板" onClick={() => setInspectorOpen(false)} className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] xl:hidden"><X className="h-3.5 w-3.5" /></button>
            </div>
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3.5 py-3">
              <div className="flex flex-wrap items-center gap-1.5"><span className={`rounded border px-1.5 py-0.5 text-[9px] ${(DIFFICULTY_META[selectedNode.difficulty] ?? DIFFICULTY_META.intermediate).bg} ${(DIFFICULTY_META[selectedNode.difficulty] ?? DIFFICULTY_META.intermediate).color}`}>{(DIFFICULTY_META[selectedNode.difficulty] ?? DIFFICULTY_META.intermediate).label}</span>{selectedNode.isCore && <span className="rounded border border-[var(--graph-path)]/35 bg-[var(--graph-path)]/10 px-1.5 py-0.5 text-[9px] text-[var(--accent-text)]">核心</span>}{selectedNode.hasLab && <span className="inline-flex items-center gap-1 rounded border border-[var(--success)]/35 bg-[var(--success)]/10 px-1.5 py-0.5 text-[9px] text-[var(--success)]"><FlaskConical className="h-2.5 w-2.5" />含实验</span>}</div>
              <section className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
                <h3 className="text-[9px] font-semibold text-[var(--text-secondary)]">核心概念与原理</h3>
                <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--text-primary)]">{graphNodeCoreSummary(selectedNode) || "知识库暂未提供摘要。"}</p>
                {selectedNode.problemSolved && selectedNode.problemSolved !== selectedNode.summary && <p className="mt-2 border-t border-[var(--border-default)] pt-2 text-[9px] leading-relaxed text-[var(--text-secondary)]"><span className="font-medium text-[var(--text-primary)]">解决的问题：</span>{selectedNode.problemSolved}</p>}
                {selectedNode.principleMechanism && <p className="mt-2 text-[9px] leading-relaxed text-[var(--text-secondary)]"><span className="font-medium text-[var(--text-primary)]">关键机制：</span>{selectedNode.principleMechanism}</p>}
              </section>
              {selectedNode.engineeringApplications?.filter((application) => application.trim() && !application.startsWith("请补充")).length ? <section><h3 className="mb-1 text-[9px] font-semibold text-[var(--text-secondary)]">工程应用</h3><ul className="list-disc space-y-1 pl-4 text-[9px] leading-relaxed text-[var(--text-secondary)]">{selectedNode.engineeringApplications.filter((application) => application.trim() && !application.startsWith("请补充")).slice(0, 5).map((application) => <li key={application}>{application}</li>)}</ul></section> : null}
              {selectedNode.tags.length > 0 && <div className="flex flex-wrap gap-1">{selectedNode.tags.map((tag) => <span key={tag} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[8px] text-[var(--text-muted)]">{tag}</span>)}</div>}
              {selectedNode.aliases.length > 0 && <div className="flex flex-wrap gap-1">{selectedNode.aliases.map((alias) => <span key={alias} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[8px] text-[var(--text-muted)]">别名：{alias}</span>)}</div>}
              <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
                <div className="flex items-center justify-between gap-2"><div><div className="text-[9px] font-medium text-[var(--text-secondary)]">个人学习状态</div><div className="mt-0.5 text-[8px] text-[var(--text-muted)]">来自当前用户掌握记录；保存使用现有 API</div></div><span className="font-mono text-[9px] text-[var(--text-muted)]">{selectedNode.masteryScore}%</span></div>
                <select aria-label="更新当前知识点学习状态" value={selectedNode.masteryLevel} disabled={isUpdatingMastery} onChange={(event) => void onMasteryChange(event.target.value)} className="mt-2 h-8 w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[10px] text-[var(--text-primary)] disabled:opacity-60">
                  {allLearningLevels.map(([level, meta]) => <option key={level} value={level}>{meta.label}</option>)}
                </select>
                <div className="mt-2 flex flex-wrap gap-2 text-[8px] text-[var(--text-muted)]">{selectedNode.quizPassed && <span>测验已通过</span>}{selectedNode.labCompleted && <span>实验已完成</span>}{selectedNode.taskCompleted && <span>任务已完成</span>}{selectedNode.lastStudiedAt && <span>最近学习 {new Date(selectedNode.lastStudiedAt).toLocaleDateString("zh-CN")}</span>}</div>
                {masteryError && <p role="alert" className="mt-2 text-[9px] leading-relaxed text-[var(--danger)]">{masteryError}</p>}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Link href={`/knowledge/${selectedNode.slug}`} className="inline-flex min-h-8 items-center justify-center gap-1 rounded bg-[var(--accent)] px-2 text-[9px] font-medium text-white hover:bg-[var(--accent-hover)]"><BookOpen className="h-3 w-3" />知识详情</Link>
                {selectedNode.labRoute ? <Link href={selectedNode.labRoute} className="inline-flex min-h-8 items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-[9px] text-[var(--text-primary)] hover:border-[var(--accent)]"><FlaskConical className="h-3 w-3 text-[var(--success)]" />打开实验</Link> : <span className="inline-flex min-h-8 items-center justify-center gap-1 rounded border border-[var(--border-default)] px-2 text-[9px] text-[var(--text-muted)]">无关联实验路由</span>}
              </div>
              <div className="border-t border-[var(--border-default)] pt-3">
                <div className="mb-2 flex items-center justify-between"><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">关联知识 · {selectedRelations.length}</h3><button type="button" onClick={() => { updateKnowledgeGraphState({ routeStartSlug: selectedNode.slug, routeEndSlug: "" }); setNotice("已将当前节点设为最短关系路径起点。"); }} className="text-[8px] text-[var(--accent-text)] hover:underline">设为路径起点</button></div>
                <button type="button" disabled={!selectedRelations.length} onClick={revealSelectedRelations} className="mb-2 inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-[9px] text-[var(--accent-text)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"><Network className="h-3 w-3" />在图谱中查看相关知识</button>
                <div className="max-h-52 space-y-1 overflow-y-auto pr-0.5">{selectedRelations.length ? selectedRelations.map(({ relation, other, outgoing }) => <button key={relation.id} type="button" onClick={() => selectNode(other.slug)} className="flex w-full items-start gap-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-left hover:border-[var(--accent)]">
                  {outgoing ? <ArrowDownRight className="mt-0.5 h-3 w-3 shrink-0 text-[var(--accent-text)]" /> : <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0 text-[var(--text-muted)]" />}
                  <span className="min-w-0 flex-1"><span className="block truncate text-[9px] font-medium text-[var(--text-primary)]">{other.title}</span><span className="mt-0.5 block text-[8px] leading-relaxed text-[var(--text-muted)]">{outgoing ? "当前节点指向" : "关系来自"} · {RELATION_META[relation.relationType]?.label ?? relation.relationType}{relation.description ? ` · ${relation.description}` : ""}</span></span>
                </button>) : <p className="rounded border border-dashed border-[var(--border-default)] px-2 py-3 text-center text-[9px] text-[var(--text-muted)]">当前关系筛选下没有可见的直接关系。</p>}</div>
              </div>
              {relatedPaths.length > 0 && <div className="border-t border-[var(--border-default)] pt-3"><h3 className="mb-1.5 text-[10px] font-semibold text-[var(--text-secondary)]">包含此节点的学习计划</h3><div className="space-y-1">{relatedPaths.slice(0, 4).map((path) => <Link key={path.slug} href={`/paths?slug=${encodeURIComponent(path.slug)}`} className="flex items-center justify-between gap-2 rounded px-1.5 py-1.5 text-[9px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-text)]"><span className="truncate">{path.title}</span><ArrowRight className="h-3 w-3 shrink-0" /></Link>)}</div></div>}
              <div className="border-t border-[var(--border-default)] pt-3">
                <div className="mb-2 flex items-center gap-1.5"><GitBranch className="h-3 w-3 text-[var(--accent-text)]" /><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">路径计算（使用真实有向边）</h3></div>
                <label className="block text-[9px] text-[var(--text-muted)]">最短关系路径 · 起点
                  <select value={graphState.routeStartSlug} onChange={(event) => updateKnowledgeGraphState({ routeStartSlug: event.target.value })} className="mt-1 h-7 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 text-[9px] text-[var(--text-primary)]"><option value="">选择起点</option>{eligibleNodes.map((node) => <option key={node.slug} value={node.slug}>{node.title}</option>)}</select>
                </label>
                <label className="mt-2 block text-[9px] text-[var(--text-muted)]">终点
                  <select value={graphState.routeEndSlug} onChange={(event) => updateKnowledgeGraphState({ routeEndSlug: event.target.value })} className="mt-1 h-7 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 text-[9px] text-[var(--text-primary)]"><option value="">选择终点</option>{eligibleNodes.filter((node) => node.slug !== graphState.routeStartSlug).map((node) => <option key={node.slug} value={node.slug}>{node.title}</option>)}</select>
                </label>
                <button type="button" disabled={!graphState.routeStartSlug || !graphState.routeEndSlug} onClick={startRelationshipPath} className="mt-2 inline-flex h-7 w-full items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[9px] text-[var(--text-primary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><ArrowLeftRight className="h-3 w-3" />查找最短关系路径</button>
                <label className="mt-3 block text-[9px] text-[var(--text-muted)]">依赖学习路径 · 从当前节点出发
                  <select value={graphState.dependencyTargetSlug} onChange={(event) => updateKnowledgeGraphState({ dependencyTargetSlug: event.target.value })} className="mt-1 h-7 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 text-[9px] text-[var(--text-primary)]"><option value="">选择目标节点</option>{eligibleNodes.filter((node) => node.slug !== selectedNode.slug).map((node) => <option key={node.slug} value={node.slug}>{node.title}</option>)}</select>
                </label>
                <button type="button" disabled={!graphState.dependencyTargetSlug} onClick={startDependencyPath} className="mt-2 inline-flex h-7 w-full items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[9px] text-[var(--text-primary)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45"><Compass className="h-3 w-3" />查找前置/依赖路径</button>
                {graphState.pathHighlight && <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2">
                  <div className="flex items-center justify-between gap-2"><span className="text-[9px] font-medium text-[var(--text-primary)]">{graphState.pathHighlight.kind === "relationship" ? "最短关系路径" : "依赖学习路径"} · {graphState.pathHighlight.relationIds.length} 条边</span><button type="button" aria-label="清除当前路径" onClick={clearPath} className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)]"><X className="h-3 w-3" /></button></div>
                  <ol className="mt-1.5 space-y-1">{graphState.pathHighlight.nodeSlugs.map((slug, index) => <li key={`${slug}-${index}`} className="flex items-start gap-1.5 text-[8px] leading-relaxed text-[var(--text-secondary)]"><span className="font-mono text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span><button type="button" onClick={() => selectNode(slug)} className="text-left hover:text-[var(--accent-text)]">{nodeBySlug.get(slug)?.title ?? slug}</button></li>)}</ol>
                </div>}
                {notice && <p role="status" className="mt-2 text-[8px] leading-relaxed text-[var(--text-muted)]">{notice}</p>}
              </div>
            </div>
          </aside>}
        </div>
      </div>
      <footer className="flex min-h-7 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[8px] text-[var(--text-muted)] sm:px-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />{graphState.presentationMode === "reading" ? "阅读布局" : currentLayout.label}</span><span>{visibleNodes.length} / {graphNodes.length} 节点</span><span>{visibleRelations.length} / {relations.length} 条记录关系</span><span>密度 · {graphState.contentDensity === "overview" ? "概览" : graphState.contentDensity === "reading" ? "阅读" : "详细"}</span>{graphState.presentationMode === "network" && graphState.layout !== "clusters" && <span>语义 · {SEMANTIC_LEVEL_LABELS[effectiveSemanticLevel]}</span>}{graphState.scope === "explore" && <span>{graphState.expandedSlugs.length} 个展开点</span>}{hasActiveNodeFilters && <span className="text-[var(--accent-text)]">筛选已启用</span>}{graphState.pathHighlight && <span className="text-[var(--graph-selected)]">路径 {currentPathInView}/{graphState.pathHighlight.nodeSlugs.length}</span>}{activeRecommendedPath && <span className="text-[var(--text-secondary)]">计划 {visibleRecommendedCount}/{activeRecommendedPath.nodeIds.length}</span>}</div>
        <div className="flex items-center gap-2"><span className="hidden sm:inline">数据库关系 · 用户掌握记录</span><span className="font-mono tabular-nums">{Math.round((graphState.viewport?.zoom ?? 1) * 100)}%</span><button type="button" onClick={() => void loadGraph()} aria-label="重新加载图谱数据" title="重新读取数据库/API" className="rounded p-0.5 hover:text-[var(--accent-text)]"><RotateCcw className="h-3 w-3" /></button></div>
      </footer>
    </section>
  );
}
