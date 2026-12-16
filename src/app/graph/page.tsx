"use client";

import React, { useEffect, useState, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, ZoomIn, ZoomOut, RotateCcw, ExternalLink, FlaskConical, Compass } from "lucide-react";
import { RELATION_META, MASTERY_META, DIFFICULTY_META } from "@/lib/utils";
import { useApp } from "@/components/providers";

const MUTED_DOMAIN_COLORS: Record<string, string> = {
  math: "#7A8CA6",
  ml: "#5E8A67",
  dl: "#8B7BB4",
  llm: "#5A7EA8",
  training: "#7B8F9E",
  prompt: "#5E8B7E",
  rag: "#C27F4D",
  agent: "#C06C5E",
  mcp: "#5E92A8",
  nl2sql: "#7B8AA6",
  multimodal: "#B5747A",
  inference: "#A88B5E",
  llmops: "#6F94A8",
};

interface GNode {
  id: number; slug: string; title: string; enTitle: string; summary: string;
  difficulty: string; estimatedMinutes: number; isCore: boolean; hasLab: boolean; labRoute: string | null;
  domainSlug: string; domainName: string; domainColor: string; domainOrder: number; masteryLevel: string;
}
interface GRel { id: number; sourceNodeId: number; targetNodeId: number; relationType: string; description: string; }
interface GDomain { slug: string; name: string; color: string; sortOrder: number; }

function KnowledgeGraphInner() {
  const params = useSearchParams();
  const focusSlug = params.get("focus") || "";
  const initialPath = params.get("path") || "";
  const { setAssistantContext } = useApp();

  const [domains, setDomains] = useState<GDomain[]>([]);
  const [nodes, setNodes] = useState<GNode[]>([]);
  const [relations, setRelations] = useState<GRel[]>([]);
  const [paths, setPaths] = useState<{ slug: string; title: string }[]>([]);
  const [pathNodeMap, setPathNodeMap] = useState<Record<string, number[]>>({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [domainFilter, setDomainFilter] = useState("");
  const [activeRels, setActiveRels] = useState<Set<string>>(new Set(Object.keys(RELATION_META)));
  const [highlightPath, setHighlightPath] = useState(initialPath);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [onlyNeighborhood, setOnlyNeighborhood] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ sx: number; sy: number; px: number; py: number } | null>(null);

  useEffect(() => {
    setAssistantContext({ type: "graph", title: "AI 技术知识关系图谱" });
    fetch("/api/graph", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setDomains(d.domains || []);
        setNodes(d.nodes || []);
        setRelations(d.relations || []);
        setPaths(d.paths || []);
        setPathNodeMap(d.pathNodeMap || {});
        if (focusSlug) {
          const found = (d.nodes || []).find((n: GNode) => n.slug === focusSlug);
          if (found) setSelectedId(found.id);
        } else {
          const tf = (d.nodes || []).find((n: GNode) => n.slug === "transformer");
          if (tf) setSelectedId(tf.id);
        }
      })
      .finally(() => setLoading(false));
  }, [focusSlug, setAssistantContext]);

  // Deterministic stratified architectural layout across 4 horizontal bands + domain columns
  const positions = useMemo(() => {
    const pos = new Map<number, { x: number; y: number }>();
    const width = 1480;
    const height = 880;
    const cx = width / 2;
    const cy = height / 2;

    const groups = new Map<string, GNode[]>();
    for (const n of nodes) {
      if (!groups.has(n.domainSlug)) groups.set(n.domainSlug, []);
      groups.get(n.domainSlug)!.push(n);
    }

    const domainOrderList = domains.map((d) => d.slug);
    domainOrderList.forEach((dSlug, dIdx) => {
      const list = groups.get(dSlug) || [];
      if (list.length === 0) return;
      const angle = (dIdx / Math.max(1, domainOrderList.length)) * Math.PI * 2 - Math.PI / 2;
      const rx = 500;
      const ry = 290;
      const gcx = cx + Math.cos(angle) * rx;
      const gcy = cy + Math.sin(angle) * ry;

      list.forEach((node, i) => {
        if (list.length === 1) {
          pos.set(node.id, { x: gcx, y: gcy });
        } else {
          const ring = Math.floor(i / 6);
          const idxInRing = i % 6;
          const totalInRing = Math.min(6, list.length - ring * 6);
          const a = (idxInRing / totalInRing) * Math.PI * 2 + angle * 0.5;
          const rad = (ring === 0 ? 68 : 122) + (node.isCore ? -10 : 8);
          pos.set(node.id, {
            x: Math.round(Math.max(85, Math.min(width - 85, gcx + Math.cos(a) * rad * 1.25))),
            y: Math.round(Math.max(60, Math.min(height - 60, gcy + Math.sin(a) * rad * 0.92))),
          });
        }
      });
    });

    return pos;
  }, [nodes, domains]);

  const selectedNode = nodes.find((n) => n.id === selectedId) || null;
  const pathSet = useMemo(() => new Set(highlightPath ? pathNodeMap[highlightPath] || [] : []), [highlightPath, pathNodeMap]);

  const neighborIds = useMemo(() => {
    const s = new Set<number>();
    if (!selectedId) return s;
    s.add(selectedId);
    for (const r of relations) {
      if (!activeRels.has(r.relationType)) continue;
      if (r.sourceNodeId === selectedId) s.add(r.targetNodeId);
      if (r.targetNodeId === selectedId) s.add(r.sourceNodeId);
    }
    return s;
  }, [selectedId, relations, activeRels]);

  const visibleNodes = useMemo(() => {
    return nodes.filter((n) => {
      if (domainFilter && n.domainSlug !== domainFilter) return false;
      if (onlyNeighborhood && selectedId && !neighborIds.has(n.id)) return false;
      return true;
    });
  }, [nodes, domainFilter, onlyNeighborhood, selectedId, neighborIds]);

  const visibleIdSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const visibleRels = useMemo(() => {
    return relations.filter(
      (r) => activeRels.has(r.relationType) && visibleIdSet.has(r.sourceNodeId) && visibleIdSet.has(r.targetNodeId)
    );
  }, [relations, activeRels, visibleIdSet]);

  const searchLower = search.trim().toLowerCase();

  const toggleRel = (rt: string) => {
    setActiveRels((prev) => {
      const next = new Set(prev);
      if (next.has(rt)) next.delete(rt);
      else next.add(rt);
      return next;
    });
  };

  const selectedRels = useMemo(() => {
    if (!selectedId) return [];
    const nMap = new Map(nodes.map((n) => [n.id, n]));
    return relations
      .filter((r) => r.sourceNodeId === selectedId || r.targetNodeId === selectedId)
      .map((r) => {
        const out = r.sourceNodeId === selectedId;
        return { ...r, out, other: nMap.get(out ? r.targetNodeId : r.sourceNodeId) };
      })
      .filter((x) => x.other);
  }, [selectedId, relations, nodes]);

  return (
    <div className="flex flex-col lg:flex-row h-[calc(100vh-3.5rem)] overflow-hidden bg-[var(--bg-canvas)]">
      {/* Left Control Panel */}
      <aside className="w-full lg:w-[270px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 overflow-y-auto space-y-3.5">
        <div>
          <h1 className="text-sm font-bold text-[var(--text-primary)]">技术知识关系图谱</h1>
          <p className="text-[11px] text-[var(--text-muted)]">
            {nodes.length} 节点 · {relations.length} 条关系 · 拖拽画布平移，点击节点查看关联
          </p>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <input
            value={search}
            onChange={(e) => {
              const v = e.target.value;
              setSearch(v);
              if (v.trim().length >= 2) {
                const hit = nodes.find((n) => `${n.title} ${n.enTitle} ${n.slug}`.toLowerCase().includes(v.trim().toLowerCase()));
                if (hit) setSelectedId(hit.id);
              }
            }}
            placeholder="定位节点（如 Transformer / MCP）"
            className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] pl-8 pr-2.5 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-[var(--text-secondary)]">按领域筛选</label>
          <select
            value={domainFilter}
            onChange={(e) => setDomainFilter(e.target.value)}
            className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            <option value="">全部 13 大领域</option>
            {domains.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
          </select>
        </div>

        <div>
          <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Compass className="h-3 w-3 text-[var(--accent)]" /> 高亮职业学习路径
          </label>
          <select
            value={highlightPath}
            onChange={(e) => setHighlightPath(e.target.value)}
            className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs"
          >
            <option value="">不高亮路径</option>
            {paths.map((p) => <option key={p.slug} value={p.slug}>{p.title}</option>)}
          </select>
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={onlyNeighborhood}
            onChange={(e) => setOnlyNeighborhood(e.target.checked)}
            className="accent-[var(--accent)]"
          />
          仅显示选中节点的 1 跳邻域
        </label>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">关系类型筛选（9 类）</div>
          <div className="flex flex-wrap gap-1">
            {Object.entries(RELATION_META).map(([key, meta]) => {
              const on = activeRels.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleRel(key)}
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px] transition-opacity ${
                    on ? "border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)]" : "border-transparent bg-transparent text-[var(--text-muted)] opacity-45"
                  }`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Center Interactive SVG Canvas */}
      <div className="relative flex-1 min-w-0 bg-[var(--bg-surface)] bg-tech-dots overflow-hidden select-none">
        <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1 shadow-sm">
          <button type="button" onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(2))))} className="rounded p-1 hover:bg-[var(--bg-subtle)]" title="放大"><ZoomIn className="h-3.5 w-3.5" /></button>
          <span className="px-1 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.2).toFixed(2))))} className="rounded p-1 hover:bg-[var(--bg-subtle)]" title="缩小"><ZoomOut className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="rounded p-1 hover:bg-[var(--bg-subtle)]" title="重置视图"><RotateCcw className="h-3.5 w-3.5" /></button>
        </div>

        <div className="absolute left-3 bottom-3 z-10 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)]/95 px-2.5 py-1.5 text-[10.5px] text-[var(--text-muted)] flex items-center gap-3">
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-2 border-[#25865a]" /> 已掌握/理解</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border-2 border-[#d9772d]" /> 高亮路径</span>
          <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]" /> 选中节点</span>
        </div>

        {loading ? (
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-muted)]">正在构建知识图谱拓扑...</div>
        ) : (
          <svg
            viewBox="0 0 1480 880"
            className="h-full w-full cursor-grab active:cursor-grabbing"
            onMouseDown={(e) => setDragging({ sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y })}
            onMouseMove={(e) => {
              if (!dragging) return;
              setPan({ x: dragging.px + (e.clientX - dragging.sx) / zoom, y: dragging.py + (e.clientY - dragging.sy) / zoom });
            }}
            onMouseUp={() => setDragging(null)}
            onMouseLeave={() => setDragging(null)}
            onWheel={(e) => {
              e.preventDefault();
              setZoom((z) => Math.max(0.45, Math.min(2.2, z + (e.deltaY < 0 ? 0.1 : -0.1))));
            }}
          >
            <g transform={`translate(${740 + pan.x * zoom}, ${440 + pan.y * zoom}) scale(${zoom}) translate(-740, -440)`}>
              {/* Edges */}
              {visibleRels.map((r) => {
                const a = positions.get(r.sourceNodeId);
                const b = positions.get(r.targetNodeId);
                if (!a || !b) return null;
                const rm = RELATION_META[r.relationType] ?? { color: "#94a3b8" };
                const isConnected = selectedId && (r.sourceNodeId === selectedId || r.targetNodeId === selectedId);
                const inPath = pathSet.size > 0 && pathSet.has(r.sourceNodeId) && pathSet.has(r.targetNodeId);
                const opacity = isConnected || inPath ? 0.85 : selectedId || pathSet.size > 0 ? 0.12 : 0.3;
                return (
                  <line
                    key={r.id}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={inPath ? "#d9772d" : rm.color}
                    strokeWidth={isConnected || inPath ? 1.9 : 0.9}
                    strokeDasharray={rm.dashed ? "5,4" : undefined}
                    opacity={opacity}
                  />
                );
              })}

              {/* Nodes */}
              {visibleNodes.map((n) => {
                const p = positions.get(n.id);
                if (!p) return null;
                const isSel = n.id === selectedId;
                const isNb = neighborIds.has(n.id);
                const isPath = pathSet.has(n.id);
                const isMatch = searchLower.length >= 2 && `${n.title} ${n.enTitle} ${n.slug}`.toLowerCase().includes(searchLower);
                const learned = (MASTERY_META[n.masteryLevel]?.rank ?? 0) >= 2;
                const faded = (selectedId && !isNb && !isPath) || (pathSet.size > 0 && !isPath && !isSel);
                const r = isSel ? 11.5 : n.isCore ? 9 : 6.5;
                const shortLabel = n.title.replace(/（.*?）|\(.*?\)/g, "").slice(0, 10);

                return (
                  <g
                    key={n.id}
                    transform={`translate(${p.x}, ${p.y})`}
                    onClick={(e) => { e.stopPropagation(); setSelectedId(n.id); }}
                    className="cursor-pointer"
                    opacity={faded ? 0.25 : 1}
                  >
                    {(learned || isPath || isSel || isMatch) && (
                      <circle
                        r={r + 4.5}
                        fill="none"
                        stroke={isSel || isMatch ? "#315eab" : isPath ? "#d9772d" : "#25865a"}
                        strokeWidth={isSel ? 2.5 : 1.8}
                      />
                    )}
                    <circle r={r} fill={MUTED_DOMAIN_COLORS[n.domainSlug] ?? n.domainColor} stroke="var(--bg-canvas)" strokeWidth={1.6} />
                    <text
                      y={r + 13}
                      textAnchor="middle"
                      fontSize={isSel || n.isCore ? 11 : 9.5}
                      fontWeight={isSel ? 700 : n.isCore ? 600 : 400}
                      fill="var(--text-primary)"
                    >
                      {shortLabel}
                    </text>
                  </g>
                );
              })}
            </g>
          </svg>
        )}
      </div>

      {/* Right Node Inspector */}
      <aside className="w-full lg:w-[310px] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border-default)] bg-[var(--bg-surface)] p-4 overflow-y-auto">
        {selectedNode ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[11px]">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: selectedNode.domainColor }} />
              <span className="font-medium text-[var(--text-secondary)]">{selectedNode.domainName}</span>
              <span className={`ml-auto rounded border px-1.5 py-0 ${(DIFFICULTY_META[selectedNode.difficulty] ?? DIFFICULTY_META.intermediate).bg} ${(DIFFICULTY_META[selectedNode.difficulty] ?? DIFFICULTY_META.intermediate).color}`}>
                {(DIFFICULTY_META[selectedNode.difficulty] ?? DIFFICULTY_META.intermediate).label}
              </span>
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">{selectedNode.title}</h2>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">{selectedNode.enTitle}</p>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{selectedNode.summary}</p>
            <div className="flex items-center justify-between rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] px-2.5 py-1.5 text-[11px]">
              <span className="text-[var(--text-muted)]">掌握状态</span>
              <span className="font-medium text-[var(--text-primary)]">{(MASTERY_META[selectedNode.masteryLevel] ?? MASTERY_META.unlearned).label}</span>
            </div>
            <div className="flex gap-2">
              <Link href={`/knowledge/${selectedNode.slug}`} className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-[var(--accent)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)]">
                阅读详情 <ExternalLink className="h-3 w-3" />
              </Link>
              {selectedNode.labRoute && (
                <Link href={selectedNode.labRoute} className="inline-flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs hover:border-[var(--accent)]">
                  <FlaskConical className="h-3 w-3 text-emerald-600" /> 实验
                </Link>
              )}
            </div>

            <div className="border-t border-[var(--border-default)] pt-3">
              <h3 className="mb-2 text-[11px] font-semibold text-[var(--text-muted)]">直接关联关系（{selectedRels.length}）</h3>
              <div className="space-y-1.5">
                {selectedRels.map((r) => {
                  const rm = RELATION_META[r.relationType] ?? { label: r.relationType, color: "#64748b" };
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => r.other && setSelectedId(r.other.id)}
                      className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 text-left text-xs hover:border-[var(--accent)]"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: rm.color }} />
                        <span className="text-[10px] font-medium text-[var(--text-muted)]">{r.out ? `${rm.label} →` : `← ${rm.label}`}</span>
                        <span className="truncate font-medium text-[var(--text-primary)]">{r.other?.title}</span>
                      </div>
                      {r.description && <p className="mt-0.5 text-[10.5px] text-[var(--text-muted)]">{r.description}</p>}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <p className="py-12 text-center text-xs text-[var(--text-muted)]">点击画布中的任意知识节点查看关联与详情。</p>
        )}
      </aside>
    </div>
  );
}

export default function GraphPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[var(--text-muted)]">正在加载知识图谱...</div>}>
      <KnowledgeGraphInner />
    </Suspense>
  );
}
