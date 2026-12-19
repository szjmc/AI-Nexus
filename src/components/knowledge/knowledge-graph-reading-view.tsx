"use client";

import { useEffect, useRef } from "react";
import { ArrowLeft, ArrowLeftRight, ArrowRight, FlaskConical, GitBranch, Star } from "lucide-react";
import { DIFFICULTY_META, MASTERY_META, RELATION_META } from "@/lib/utils";
import { getGraphNodeColor, graphNodeCoreSummary, relationIsDirected, type GraphNode, type GraphRelation } from "@/lib/knowledge-graph";

export function KnowledgeGraphReadingView({
  nodes,
  relations,
  selectedSlug,
  onSelect,
}: {
  nodes: GraphNode[];
  relations: GraphRelation[];
  selectedSlug: string;
  onSelect: (slug: string) => void;
}) {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const cardRefs = useRef(new Map<number, HTMLElement>());
  const relationsByNode = new Map<number, Array<{ relation: GraphRelation; other: GraphNode }>>();
  for (const relation of relations) {
    const source = nodeById.get(relation.sourceNodeId);
    const target = nodeById.get(relation.targetNodeId);
    if (!source || !target) continue;
    const sourceRelations = relationsByNode.get(source.id) ?? [];
    sourceRelations.push({ relation, other: target });
    relationsByNode.set(source.id, sourceRelations);
    const targetRelations = relationsByNode.get(target.id) ?? [];
    targetRelations.push({ relation, other: source });
    relationsByNode.set(target.id, targetRelations);
  }

  useEffect(() => {
    const node = nodes.find((item) => item.slug === selectedSlug);
    if (!node) return;
    const frame = window.requestAnimationFrame(() => cardRefs.current.get(node.id)?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }));
    return () => window.cancelAnimationFrame(frame);
  }, [nodes, selectedSlug]);

  if (!nodes.length) return <div className="flex min-h-64 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] text-xs text-[var(--text-muted)]">当前筛选条件下没有知识卡片。</div>;

  return <div className="nx-graph-reading-view absolute inset-0 z-10 overflow-y-auto bg-[var(--bg-canvas)] p-3 sm:p-5" data-testid="graph-reading-view" aria-label="知识图谱阅读布局">
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border-default)] pb-3">
      <div><h2 className="text-sm font-semibold text-[var(--text-primary)]">知识阅读 · {nodes.length} 个知识点</h2><p className="mt-1 text-[10px] text-[var(--text-muted)]">使用与网络图相同的节点、关系和学习状态数据。关系只以关联标记展示，不在卡片网格中铺满连线。</p></div>
      <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-[9px] text-[var(--text-secondary)]">{relations.length} 条筛选后真实关系</span>
    </div>
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] items-stretch gap-3 pb-5 lg:gap-4">
      {nodes.map((node) => {
        const isSelected = selectedSlug === node.slug;
        const mastery = MASTERY_META[node.masteryLevel] ?? MASTERY_META.unlearned;
        const difficulty = DIFFICULTY_META[node.difficulty] ?? DIFFICULTY_META.intermediate;
        const summary = graphNodeCoreSummary(node);
        const nodeRelations = relationsByNode.get(node.id) ?? [];
        return <article ref={(element) => { if (element) cardRefs.current.set(node.id, element); else cardRefs.current.delete(node.id); }} key={node.id} data-testid={`graph-reading-card-${node.id}`} className={`flex min-w-0 flex-col rounded-lg border bg-[var(--bg-elevated)] shadow-sm transition-colors ${isSelected ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/15" : "border-[var(--border-default)] hover:border-[var(--border-strong)]"}`}>
          <button type="button" onClick={() => onSelect(node.slug)} aria-pressed={isSelected} className="block w-full rounded-t-lg p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:p-4">
            <div className="flex items-start gap-2.5">
              <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[var(--bg-surface)]" style={{ backgroundColor: getGraphNodeColor(node) }} />
              <span className="min-w-0 flex-1">
                <span className="flex items-start gap-1.5">
                  <span className="min-w-0 flex-1 text-sm font-semibold leading-snug text-[var(--text-primary)]">{node.title}</span>
                  {node.isCore && <Star aria-label="核心知识" className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-[var(--graph-path)] text-[var(--graph-path)]" />}
                  {node.hasLab && <FlaskConical aria-label="含实验" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />}
                </span>
                {node.enTitle && <span className="mt-1 block font-mono text-[10px] text-[var(--text-muted)]">{node.enTitle}</span>}
              </span>
            </div>
            {summary ? <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">{summary}</p> : <p className="mt-3 rounded bg-[var(--bg-canvas)] px-2.5 py-2 text-[10px] text-[var(--text-muted)]">知识库暂未提供核心摘要。</p>}
          </button>
          <div className="mt-auto border-t border-[var(--border-default)] px-3.5 py-3 sm:px-4">
            <div className="flex flex-wrap items-center gap-1.5 text-[9px]">
              <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[var(--text-secondary)]" style={{ borderColor: `color-mix(in srgb, ${getGraphNodeColor(node)} 38%, var(--border-default))` }}>{node.domainName}</span>
              <span className={`rounded border px-1.5 py-0.5 ${difficulty.bg} ${difficulty.color}`}>{difficulty.label}</span>
              <span className={`inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-1.5 py-0.5 ${mastery.color}`}><span className={`h-1.5 w-1.5 rounded-full ${mastery.dot}`} />{mastery.label}</span>
              <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[var(--text-muted)]">约 {node.estimatedMinutes} 分钟</span>
              {node.hasLab && <span className="inline-flex items-center gap-1 rounded border border-[var(--success)]/35 bg-[var(--success)]/10 px-1.5 py-0.5 text-[var(--success)]"><FlaskConical className="h-2.5 w-2.5" />含实验</span>}
            </div>
            {node.tags.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{node.tags.slice(0, 5).map((tag) => <span key={tag} className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[8px] text-[var(--text-muted)]">{tag}</span>)}</div>}
            <div className="mt-3 border-t border-[var(--border-default)] pt-2.5">
              <div className="mb-1.5 flex items-center gap-1 text-[9px] font-medium text-[var(--text-secondary)]"><GitBranch className="h-3 w-3 text-[var(--accent-text)]" />真实关联 · {nodeRelations.length}</div>
              {nodeRelations.length ? <div className="flex flex-wrap gap-1.5">
                {nodeRelations.slice(0, 4).map(({ relation, other }) => {
                  const directed = relationIsDirected(relation.relationType);
                  const RelationArrow = directed ? (relation.sourceNodeId === node.id ? ArrowRight : ArrowLeft) : ArrowLeftRight;
                  return <button key={relation.id} type="button" onClick={() => onSelect(other.slug)} title={`${RELATION_META[relation.relationType]?.label ?? relation.relationType}${directed ? relation.sourceNodeId === node.id ? " · 指向" : " · 来自" : " · 双向"} · ${relation.description || other.title}`} className="inline-flex max-w-full items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-[8px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                    <span className="shrink-0" style={{ color: RELATION_META[relation.relationType]?.color }}>{RELATION_META[relation.relationType]?.label ?? relation.relationType}</span><span className="max-w-[160px] truncate">{other.title}</span><RelationArrow className="h-2.5 w-2.5 shrink-0" />
                  </button>;
                })}
                {nodeRelations.length > 4 && <span className="self-center text-[8px] text-[var(--text-muted)]">+{nodeRelations.length - 4}</span>}
              </div> : <p className="text-[8px] text-[var(--text-muted)]">当前关系筛选下无直接关联</p>}
            </div>
          </div>
        </article>;
      })}
    </div>
  </div>;
}
