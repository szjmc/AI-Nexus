"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { getGraphNodeColor, type GraphDomain, type GraphNode } from "@/lib/knowledge-graph";
import { MASTERY_META } from "@/lib/utils";

export function KnowledgeGraphDirectory({
  domains,
  nodes,
  selectedSlug,
  query,
  onSelect,
}: {
  domains: GraphDomain[];
  nodes: GraphNode[];
  selectedSlug: string;
  query: string;
  onSelect: (slug: string) => void;
}) {
  const [expandedDomainIds, setExpandedDomainIds] = useState<Set<number>>(() => new Set());
  const [collapsedForSelection, setCollapsedForSelection] = useState<{ domainId: number; slug: string } | null>(null);
  const itemRefs = useRef(new Map<number, HTMLButtonElement>());
  const nodesByDomain = useMemo(() => {
    const groups = new Map<number, GraphNode[]>();
    for (const node of nodes) groups.set(node.domainId, [...(groups.get(node.domainId) ?? []), node]);
    return groups;
  }, [nodes]);

  const selectedNode = nodes.find((node) => node.slug === selectedSlug);

  useEffect(() => {
    if (!selectedSlug) return;
    const selected = nodes.find((node) => node.slug === selectedSlug);
    if (!selected) return;
    const frame = window.requestAnimationFrame(() => itemRefs.current.get(selected.id)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
    return () => window.cancelAnimationFrame(frame);
  }, [nodes, selectedSlug, expandedDomainIds]);

  return <section className="border-t border-[var(--border-default)] pt-3" aria-label="知识目录" data-testid="graph-knowledge-directory">
    <div className="mb-2 flex items-center justify-between gap-2">
      <div><h3 className="text-[10px] font-semibold text-[var(--text-secondary)]">知识目录</h3><p className="mt-0.5 text-[8px] text-[var(--text-muted)]">与画布共享当前筛选后的知识节点</p></div>
      <span className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[8px] text-[var(--text-muted)]">{nodes.length}</span>
    </div>
    {query && <div className="mb-2 flex items-center gap-1.5 rounded border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2 py-1.5 text-[8px] text-[var(--accent-text)]"><Search className="h-3 w-3 shrink-0" /><span className="truncate">同步搜索：{query}</span></div>}
    <div className="space-y-1">
      {domains.map((domain) => {
        const group = nodesByDomain.get(domain.id) ?? [];
        if (query && group.length === 0) return null;
        const selectedAutoOpen = selectedNode?.domainId === domain.id && collapsedForSelection?.slug !== selectedSlug;
        const open = query ? true : expandedDomainIds.has(domain.id) || selectedAutoOpen;
        return <div key={domain.id} className="overflow-hidden rounded border border-[var(--border-default)] bg-[var(--bg-canvas)]">
          <button type="button" aria-expanded={open} onClick={() => {
            setExpandedDomainIds((current) => {
              const next = new Set(current);
              if (open) next.delete(domain.id); else next.add(domain.id);
              return next;
            });
            if (selectedAutoOpen && open) setCollapsedForSelection({ domainId: domain.id, slug: selectedSlug });
            else if (!open) setCollapsedForSelection(null);
          }} className="flex min-h-8 w-full items-center gap-1.5 px-2 text-left hover:bg-[var(--bg-subtle)]">
            {open ? <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" /> : <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />}
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: domain.color }} />
            <span className="min-w-0 flex-1 truncate text-[9px] font-medium text-[var(--text-secondary)]">{domain.name}</span>
            <span className="font-mono text-[8px] text-[var(--text-muted)]">{group.length}</span>
          </button>
          {open && <ul className="border-t border-[var(--border-default)] py-1">
            {group.length ? group.map((node) => {
              const mastery = MASTERY_META[node.masteryLevel] ?? MASTERY_META.unlearned;
              const active = selectedSlug === node.slug;
              return <li key={node.id}>
                <button ref={(element) => { if (element) itemRefs.current.set(node.id, element); else itemRefs.current.delete(node.id); }} id={`graph-directory-node-${node.id}`} data-testid={`graph-directory-node-${node.id}`} data-node-id={node.id} type="button" aria-current={active ? "true" : undefined} onClick={() => onSelect(node.slug)} title={`${node.title}${node.enTitle ? ` · ${node.enTitle}` : ""}`} className={`flex min-h-7 w-full min-w-0 items-center gap-1.5 px-2.5 py-1 text-left text-[9px] transition-colors ${active ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"}`}>
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: getGraphNodeColor(node) }} />
                  <span className="min-w-0 flex-1 truncate">{node.title}</span>
                  {node.isCore && <span aria-label="核心知识" className="shrink-0 text-[var(--graph-path)]">★</span>}
                  <span title={mastery.label} className={`h-1.5 w-1.5 shrink-0 rounded-full ${mastery.dot}`} />
                </button>
              </li>;
            }) : <li className="px-2.5 py-2 text-[8px] text-[var(--text-muted)]">当前筛选下没有此领域的节点。</li>}
          </ul>}
        </div>;
      })}
      {!nodes.length && <p className="rounded border border-dashed border-[var(--border-default)] px-2 py-3 text-center text-[8px] text-[var(--text-muted)]">当前筛选下没有匹配节点。</p>}
    </div>
  </section>;
}
