"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { BookOpen, Clock3, FlaskConical, Star, X } from "lucide-react";
import { graphNodeCoreSummary, getGraphNodeColor, type GraphNode } from "@/lib/knowledge-graph";
import { DIFFICULTY_META, MASTERY_META } from "@/lib/utils";

type PreviewAnchor = Pick<DOMRect, "top" | "right" | "bottom" | "left" | "width" | "height">;

export function KnowledgeGraphNodePreview({
  node,
  anchor,
  onPointerEnter,
  onPointerLeave,
  onDismiss,
}: {
  node: GraphNode;
  anchor: PreviewAnchor;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onDismiss: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const mastery = MASTERY_META[node.masteryLevel] ?? MASTERY_META.unlearned;
  const difficulty = DIFFICULTY_META[node.difficulty] ?? DIFFICULTY_META.intermediate;
  const summary = graphNodeCoreSummary(node);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const margin = 12;
    const gap = 14;
    const width = Math.min(card.offsetWidth, window.innerWidth - margin * 2);
    const height = Math.min(card.offsetHeight, window.innerHeight - margin * 2);
    let left: number;
    if (anchor.right + gap + width <= window.innerWidth - margin) left = anchor.right + gap;
    else if (anchor.left - gap - width >= margin) left = anchor.left - gap - width;
    else left = Math.max(margin, Math.min(window.innerWidth - width - margin, anchor.left + (anchor.width - width) / 2));
    let top = anchor.top + (anchor.height - height) / 2;
    if (top + height > window.innerHeight - margin && anchor.bottom + gap + height <= window.innerHeight - margin) top = anchor.bottom + gap;
    top = Math.max(margin, Math.min(window.innerHeight - height - margin, top));
    setPosition({ left, top });
  }, [anchor, node.id]);

  if (typeof document === "undefined") return null;
  return createPortal(<div
    ref={cardRef}
    role="dialog"
    aria-label={`${node.title} 知识预览`}
    tabIndex={-1}
    onMouseEnter={onPointerEnter}
    onMouseLeave={onPointerLeave}
    onFocus={onPointerEnter}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onPointerLeave(); }}
    className="nx-graph-node-preview fixed z-[10000] w-[min(360px,calc(100vw-24px))] max-h-[min(72vh,560px)] overflow-y-auto rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 text-[var(--text-primary)] shadow-2xl"
    style={{ left: position?.left ?? 12, top: position?.top ?? 12, visibility: position ? "visible" : "hidden" }}
  >
    <header className="flex items-start gap-2.5">
      <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-[var(--bg-surface)]" style={{ backgroundColor: getGraphNodeColor(node) }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1.5">
          <h2 className="min-w-0 flex-1 text-sm font-semibold leading-snug">{node.title}</h2>
          {node.isCore && <Star aria-label="核心知识" className="mt-0.5 h-3.5 w-3.5 shrink-0 fill-[var(--graph-path)] text-[var(--graph-path)]" />}
          {node.hasLab && <FlaskConical aria-label="含实验" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />}
        </div>
        {node.enTitle && <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">{node.enTitle}</p>}
      </div>
      <button type="button" aria-label="关闭知识预览" onClick={onDismiss} className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"><X className="h-3.5 w-3.5" /></button>
    </header>

    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[9px]">
      <span className="rounded border border-[var(--border-default)] px-2 py-1 text-[var(--text-secondary)]">{node.domainName}</span>
      <span className={`rounded border px-2 py-1 ${difficulty.bg} ${difficulty.color}`}>{difficulty.label}</span>
      <span className={`inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2 py-1 ${mastery.color}`}><span className={`h-1.5 w-1.5 rounded-full ${mastery.dot}`} />{mastery.label}</span>
      <span className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2 py-1 text-[var(--text-muted)]"><Clock3 className="h-3 w-3" />约 {node.estimatedMinutes} 分钟</span>
      {node.isCore && <span className="rounded border border-[var(--graph-path)]/35 bg-[var(--graph-path)]/10 px-2 py-1 text-[var(--accent-text)]">核心知识</span>}
      {node.hasLab && <span className="inline-flex items-center gap-1 rounded border border-[var(--success)]/35 bg-[var(--success)]/10 px-2 py-1 text-[var(--success)]"><FlaskConical className="h-3 w-3" />含实验</span>}
    </div>

    <section className="mt-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
      <h3 className="text-[9px] font-semibold text-[var(--text-secondary)]">核心原理</h3>
      {summary ? <p className="mt-1.5 whitespace-pre-wrap text-[10px] leading-relaxed text-[var(--text-primary)]">{summary}</p> : <p className="mt-1.5 text-[10px] leading-relaxed text-[var(--text-muted)]">知识库暂未提供核心摘要。</p>}
      {node.coreConcept && node.coreConcept !== summary && <p className="mt-2 border-t border-[var(--border-default)] pt-2 text-[9px] leading-relaxed text-[var(--text-secondary)]">{node.coreConcept}</p>}
    </section>

    {node.tags.length > 0 && <section className="mt-3"><h3 className="mb-1.5 text-[9px] font-semibold text-[var(--text-secondary)]">技术标签</h3><div className="flex flex-wrap gap-1">{node.tags.map((tag) => <span key={tag} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[8px] text-[var(--text-muted)]">{tag}</span>)}</div></section>}
    {node.engineeringApplications?.filter((application) => application.trim() && !application.startsWith("请补充")).length ? <section className="mt-3"><h3 className="mb-1 text-[9px] font-semibold text-[var(--text-secondary)]">适用场景</h3><ul className="list-disc space-y-1 pl-4 text-[9px] leading-relaxed text-[var(--text-secondary)]">{node.engineeringApplications.filter((application) => application.trim() && !application.startsWith("请补充")).slice(0, 3).map((application) => <li key={application}>{application}</li>)}</ul></section> : null}

    <div className="mt-4 grid grid-cols-2 gap-2">
      <Link href={`/knowledge/${node.slug}`} onClick={onDismiss} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded bg-[var(--accent)] px-2 text-[10px] font-medium text-white hover:bg-[var(--accent-hover)]"><BookOpen className="h-3.5 w-3.5" />查看完整知识</Link>
      {node.labRoute ? <Link href={node.labRoute} onClick={onDismiss} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)] hover:border-[var(--accent)]"><FlaskConical className="h-3.5 w-3.5 text-[var(--success)]" />打开原理实验</Link> : <span className="inline-flex min-h-9 items-center justify-center rounded border border-[var(--border-default)] px-2 text-[9px] text-[var(--text-muted)]">暂无关联实验</span>}
    </div>
  </div>, document.body);
}
