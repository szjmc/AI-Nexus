"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Bookmark,
  BookmarkCheck,
  FlaskConical,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  GitBranch,
  History,
  MessageSquarePlus,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  ExternalLink,
  Bot,
  ArrowLeft,
  ArrowRight,
  Clock,
  Eye,
} from "lucide-react";
import type { NodeStructuredContent } from "@/lib/types";
import { DIFFICULTY_META, MASTERY_META, RELATION_META, safeUrl, formatRelativeDate, getDomainColor } from "@/lib/utils";
import { MathBlock, RichMarkdown } from "@/components/math-text";
import { CodeBlock } from "@/components/code-block";
import { NodeInlineVisualizer } from "@/components/node-inline-visualizer";
import { useApp } from "@/components/providers";

interface DetailPayload {
  node: {
    id: number; slug: string; title: string; enTitle: string; aliases: string[];
    summary: string; difficulty: string; estimatedMinutes: number; techVersion: string;
    isCore: boolean; hasLab: boolean; labRoute: string | null; isOutdated: boolean;
    tags: string[]; viewCount: number; currentVersion: number; updatedAt: string;
    contentJson: NodeStructuredContent; markdownBody: string;
  };
  domain: { id: number; slug: string; code: string; name: string; color: string };
  topic: { id: number; slug: string; name: string };
  relations: {
    id: number; direction: string; relationType: string; description: string;
    node: { slug: string; title: string; difficulty: string };
  }[];
  sources: { id: number; title: string; url: string; sourceType: string; publishedDate: string }[];
  versions: { id: number; versionNumber: number; changeSummary: string; createdAt: string; editorName: string | null }[];
  mastery: { level: string; score: number; quizPassed: boolean; labCompleted: boolean; taskCompleted: boolean; nextReviewAt: string | null } | null;
  isBookmarked: boolean;
  notes: { id: number; title: string; content: string; updatedAt: string }[];
  isDemoPreview: boolean;
}

const TOC = [
  { id: "sec-basics", label: "基础认知", num: "01" },
  { id: "sec-principle", label: "底层原理与公式", num: "02" },
  { id: "sec-vis", label: "交互式可视化", num: "03" },
  { id: "sec-code", label: "三层代码实现", num: "04" },
  { id: "sec-practice", label: "工程实践与排障", num: "05" },
  { id: "sec-interview", label: "面试考核与追问", num: "06" },
  { id: "sec-relations", label: "知识关联与来源", num: "07" },
];

export default function KnowledgeDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, setAuthOpen, setAssistantContext, askAssistant, toast } = useApp();

  const [data, setData] = useState<DetailPayload | null>(null);
  const [siblings, setSiblings] = useState<{ slug: string; title: string; domainSlug: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ slug: string; message: string } | null>(null);
  const [codeTab, setCodeTab] = useState<"scratch" | "framework" | "enterprise">("scratch");
  const [openIv, setOpenIv] = useState<number | null>(0);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteContent, setNoteContent] = useState("");
  const [savingMastery, setSavingMastery] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/knowledge/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) {
          const e = await r.json().catch(() => ({}));
          throw new Error(e.error || "加载失败");
        }
        return r.json();
      })
      .then((d: DetailPayload) => {
        if (!active) return;
        setData(d);
        setError(null);
        setAssistantContext({
          type: "knowledge",
          slug: d.node.slug,
          title: d.node.title,
          snippet: `${d.node.summary}\n复杂度: ${d.node.contentJson.principle.complexity.time}`,
        });
        fetch(`/api/knowledge?domain=${encodeURIComponent(d.domain.slug)}`)
          .then((r) => r.json())
          .then((list) => { if (active) setSiblings(list.nodes || []); })
          .catch(() => {});
      })
      .catch((e: Error) => { if (active) setError({ slug, message: e.message }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [slug, user?.id, setAssistantContext]);

  const handleBookmark = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (!data) return;
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "toggle_bookmark",
        targetType: "node",
        targetId: data.node.slug,
        title: data.node.title,
        route: `/knowledge/${data.node.slug}`,
      }),
    });
    if (res.ok) {
      const r = await res.json();
      setData({ ...data, isBookmarked: r.bookmarked });
      toast(r.bookmarked ? "已加入收藏夹" : "已取消收藏", "success");
    }
  };

  const handleMastery = async (level: string) => {
    if (!user) { setAuthOpen(true); toast("请先登录后记录个人掌握度", "info"); return; }
    if (!data) return;
    setSavingMastery(true);
    try {
      const res = await fetch("/api/mastery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeSlug: data.node.slug, level, action: "review" }),
      });
      if (res.ok) {
        const r = await res.json();
        setData({ ...data, mastery: r.mastery });
        toast(`掌握度已更新为「${MASTERY_META[level]?.label}」`, "success");
      }
    } finally {
      setSavingMastery(false);
    }
  };

  const handleSaveNote = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (!data || !noteContent.trim()) return;
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_note",
        nodeSlug: data.node.slug,
        title: `${data.node.title} 笔记`,
        content: noteContent.trim(),
      }),
    });
    if (res.ok) {
      const r = await res.json();
      setData({ ...data, notes: [r.note, ...data.notes] });
      setNoteContent("");
      setNoteOpen(false);
      toast("学习笔记已保存", "success");
    }
  };

  const currentData = data?.node.slug === slug ? data : null;
  const currentError = error?.slug === slug ? error.message : "";
  if (loading || (!currentData && !currentError)) {
    return (
      <div className="mx-auto max-w-6xl p-8 space-y-4">
        <div className="h-3 w-40 rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="h-9 w-2/3 rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="h-4 w-3/5 rounded bg-[var(--bg-subtle)] animate-pulse" />
        <div className="h-72 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] animate-pulse" />
      </div>
    );
  }

  if (currentError || !currentData) {
    return (
      <div className="mx-auto max-w-xl py-24 text-center space-y-4">
        <p className="text-sm font-medium text-[var(--error)]">{currentError || "知识点未找到"}</p>
        <Link href="/knowledge" className="inline-block rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white">返回知识库</Link>
      </div>
    );
  }

  const { node, domain, topic, relations, sources, versions, mastery } = currentData;
  const c = node.contentJson;
  const dm = DIFFICULTY_META[node.difficulty] ?? DIFFICULTY_META.intermediate;
  const curLevel = mastery?.level ?? "unlearned";

  const sibs = siblings.map((s) => ({ ...s }));
  const currentIdx = sibs.findIndex((s) => s.slug === node.slug);
  const prev = currentIdx > 0 ? sibs[currentIdx - 1] : null;
  const next = currentIdx >= 0 && currentIdx < sibs.length - 1 ? sibs[currentIdx + 1] : null;

  const prereq = relations.filter((r) => r.relationType === "prerequisite");
  const related = relations.filter((r) => r.relationType !== "prerequisite");

  return (
    <div className="mx-auto flex max-w-[1500px] min-h-[calc(100vh-4rem)]">
      {/* LEFT: domain article tree */}
      <aside className="hidden xl:block w-[250px] shrink-0 border-r border-[var(--border-default)] bg-[var(--bg-surface)] sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
        <div className="p-4 border-b border-[var(--border-default)]">
          <Link href={`/knowledge/domain/${domain.slug}`} className="group flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]">
            <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: getDomainColor(domain.slug) }} />
            <span className="truncate">{domain.code} {domain.name}</span>
          </Link>
          <span className="mt-1 block text-[11px] text-[var(--text-muted)] truncate">{topic.name}</span>
        </div>
        <nav className="p-2">
          {siblings.map((s) => (
            <Link
              key={s.slug}
              href={`/knowledge/${s.slug}`}
              className={`mb-0.5 block truncate rounded-md px-2.5 py-1.5 text-[12px] transition-colors ${
                s.slug === node.slug
                  ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              }`}
            >
              {s.title}
            </Link>
          ))}
        </nav>
      </aside>

      {/* CENTER: article */}
      <article className="flex-1 min-w-0">
        <div className="mx-auto max-w-3xl px-4 py-7 sm:px-8 lg:px-10">
          {/* breadcrumb + action bar */}
          <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
            <nav className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]" aria-label="面包屑">
              <Link href="/knowledge" className="hover:text-[var(--accent-text)]">知识库</Link>
              <ChevronRight className="h-3 w-3" />
              <Link href={`/knowledge/domain/${domain.slug}`} className="hover:text-[var(--accent-text)]">{domain.name}</Link>
              <ChevronRight className="h-3 w-3" />
              <span className="text-[var(--text-secondary)]">{topic.name}</span>
            </nav>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleBookmark}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11.5px] text-[var(--text-secondary)] hover:border-[var(--accent)]"
              >
                {currentData.isBookmarked ? <BookmarkCheck className="h-3.5 w-3.5 text-[var(--accent)]" /> : <Bookmark className="h-3.5 w-3.5" />}
                {currentData.isBookmarked ? "已收藏" : "收藏"}
              </button>
              {node.labRoute && (
                <Link href={node.labRoute} className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1.5 text-[11.5px] font-medium text-white hover:bg-[var(--accent-hover)]">
                  <FlaskConical className="h-3.5 w-3.5" /> 进入交互实验
                </Link>
              )}
            </div>
          </div>

          {node.isOutdated && (
            <div className="mb-5 flex items-start gap-2 rounded-md border border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] px-3 py-2.5 text-xs text-[var(--warning)]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              该条目已标记为待版本复核，请结合下方官方参考资料核对最新参数。
            </div>
          )}

          {/* article header */}
          <header className="border-b border-[var(--border-default)] pb-6">
            <h1 className="nx-prose-h1">{node.title}</h1>
            {node.enTitle && <p className="mt-1.5 font-mono text-xs text-[var(--text-muted)]">{node.enTitle}</p>}
            <p className="mt-4 text-[15.5px] leading-relaxed text-[var(--text-secondary)]">{node.summary}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11.5px]">
              <span className={`nx-meta-chip ${dm.bg} ${dm.color}`}>{dm.label}</span>
              {node.aliases.slice(0, 3).map((a) => (
                <span key={a} className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-muted)]">{a}</span>
              ))}
              <span className="nx-meta-chip"><Clock className="h-3 w-3" /> 约 {node.estimatedMinutes} 分钟</span>
              <span className="nx-meta-chip"><Eye className="h-3 w-3" /> {node.viewCount} 浏览</span>
              <span className="nx-meta-chip">版本 · {node.techVersion}</span>
              <span className="nx-meta-chip">更新于 {formatRelativeDate(node.updatedAt)}</span>
              <span className="nx-meta-chip font-mono">v{node.currentVersion}</span>
            </div>
          </header>

          {/* 01 Basics */}
          <section id="sec-basics" className="scroll-mt-20 border-b border-[var(--border-default)] py-7">
            <SectionHeader num="01" title="基础认知" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                { label: "技术是什么", text: c.basics.what },
                { label: "为什么会出现", text: c.basics.whyCreated },
                { label: "解决了什么核心问题", text: c.basics.problemSolved },
                { label: "没有这项技术时如何解决", text: c.basics.beforeAlternative },
              ].map((b) => (
                <div key={b.label} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                  <h3 className="text-xs font-semibold text-[var(--accent-text)] mb-1.5">{b.label}</h3>
                  <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{b.text}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <h3 className="text-xs font-semibold text-[var(--text-primary)] mb-1.5">与其他技术体系的关系</h3>
              <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">{c.basics.relationsSummary}</p>
            </div>
          </section>

          {/* 02 Principle */}
          <section id="sec-principle" className="scroll-mt-20 border-b border-[var(--border-default)] py-7">
            <SectionHeader num="02" title="底层原理与数学公式" />
            <div className="nx-article mt-4 space-y-3">
              <p><strong>核心架构：</strong>{c.principle.architecture}</p>
              <RichMarkdown content={`**内部运行机制：**\n${c.principle.mechanism}`} />
            </div>

            <div className="mt-4 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <div className="mb-2 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">数据流转链路</div>
              <div className="flex flex-wrap items-center gap-1.5">
                {c.principle.dataFlow.map((df, i) => (
                  <React.Fragment key={i}>
                    <span className="rounded border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[11.5px] text-[var(--text-primary)]">{df}</span>
                    {i < c.principle.dataFlow.length - 1 && <ChevronRight className="h-3.5 w-3.5 text-[var(--accent)]" />}
                  </React.Fragment>
                ))}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
                <div className="rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] px-2.5 py-2">
                  <span className="font-semibold text-[var(--text-primary)]">输入：</span>
                  <span className="text-[var(--text-secondary)]">{c.principle.inputOutput.input}</span>
                </div>
                <div className="rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] px-2.5 py-2">
                  <span className="font-semibold text-[var(--text-primary)]">输出：</span>
                  <span className="text-[var(--text-secondary)]">{c.principle.inputOutput.output}</span>
                </div>
              </div>
            </div>

            {c.principle.formulas.map((f, idx) => (
              <div key={idx} className="mt-4 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)]">公式 {idx + 1} · {f.label}</h3>
                  <button
                    type="button"
                    onClick={() => askAssistant(`请逐步推导「${node.title}」中的公式：${f.label}`, "formula")}
                    className="text-[11px] text-[var(--accent-text)] hover:underline"
                  >
                    让 AI 助手推导 →
                  </button>
                </div>
                <MathBlock latex={f.latex} display />
                {f.symbols.length > 0 && (
                  <div className="grid gap-1.5 sm:grid-cols-2 text-xs">
                    {f.symbols.map((s, si) => (
                      <div key={si} className="flex items-baseline gap-2 rounded bg-[var(--bg-subtle)] px-2.5 py-1.5 border border-[var(--border-default)]">
                        <MathBlock latex={s.symbol} display={false} className="font-semibold text-[var(--text-primary)] shrink-0" />
                        <span className="text-[var(--text-secondary)]">{s.meaning}</span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-2.5 text-xs text-[var(--text-secondary)]"><strong className="text-[var(--text-primary)]">计算实例：</strong>{f.example}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]"><strong className="text-[var(--text-primary)]">实际用途：</strong>{f.usage}</p>
              </div>
            ))}

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                <h3 className="text-xs font-semibold text-[var(--text-primary)] mb-2">算法执行步骤</h3>
                <ol className="list-decimal ml-4 space-y-1.5 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  {c.principle.steps.map((st, i) => <li key={i}>{st}</li>)}
                </ol>
              </div>
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-2.5 text-xs">
                <h3 className="font-semibold text-[var(--text-primary)]">时间与空间复杂度</h3>
                <div className="rounded bg-[var(--bg-subtle)] p-2.5 font-mono text-[11.5px] border border-[var(--border-default)]">
                  <div><span className="text-[var(--text-muted)]">Time :</span> <span className="text-[var(--text-primary)]">{c.principle.complexity.time}</span></div>
                  <div className="mt-1"><span className="text-[var(--text-muted)]">Space:</span> <span className="text-[var(--text-primary)]">{c.principle.complexity.space}</span></div>
                </div>
                <p className="leading-relaxed text-[var(--text-secondary)]">{c.principle.complexity.note}</p>
              </div>
            </div>
          </section>

          {/* 03 Visualization */}
          <section id="sec-vis" className="scroll-mt-20 border-b border-[var(--border-default)] py-7">
            <SectionHeader num="03" title="交互式可视化" />
            <div className="mt-3">
              <NodeInlineVisualizer vis={c.visualization} />
            </div>
          </section>

          {/* 04 Codes */}
          <section id="sec-code" className="scroll-mt-20 border-b border-[var(--border-default)] py-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <SectionHeader num="04" title="三层代码实现" />
              <div className="inline-flex rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5 text-[11.5px]">
                {([
                  { id: "scratch", label: "① 原理手写" },
                  { id: "framework", label: "② 框架实现" },
                  { id: "enterprise", label: "③ 企业级工程" },
                ] as const).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setCodeTab(t.id)}
                    className={`rounded px-2.5 py-1.5 transition-colors ${codeTab === t.id ? "bg-[var(--bg-subtle)] font-semibold text-[var(--text-primary)] shadow-card" : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            {(() => {
              const activeCode = c.code[codeTab];
              return (
                <div className="mt-3 space-y-2">
                  <CodeBlock code={activeCode.code} language={activeCode.language} title={activeCode.title} env={activeCode.env} />
                  <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)] space-y-1">
                    <div><strong className="text-[var(--text-primary)]">输入/输出：</strong>{activeCode.io}</div>
                    <div><strong className="text-[var(--text-primary)]">代码说明：</strong>{activeCode.explanation}</div>
                  </div>
                </div>
              );
            })()}
          </section>

          {/* 05 Practice */}
          <section id="sec-practice" className="scroll-mt-20 border-b border-[var(--border-default)] py-7">
            <SectionHeader num="05" title="工程实践与故障排查" />
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-md border border-[color-mix(in_srgb,var(--success)_30%,transparent)] bg-[var(--success-soft)] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--success)] mb-2">
                  <CheckCircle2 className="h-4 w-4" /> 适用场景
                </h3>
                <ul className="list-disc ml-4 space-y-1.5 text-[13px] text-[var(--text-secondary)]">
                  {c.practice.suitable.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
              <div className="rounded-md border border-[color-mix(in_srgb,var(--error)_30%,transparent)] bg-[var(--error-soft)] p-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--error)] mb-2">
                  <XCircle className="h-4 w-4" /> 不适用场景
                </h3>
                <ul className="list-disc ml-4 space-y-1.5 text-[13px] text-[var(--text-secondary)]">
                  {c.practice.unsuitable.map((s, i) => <li key={i}>{s}</li>)}
                </ul>
              </div>
            </div>

            <div className="mt-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-[13px] space-y-2">
              <p><strong className="text-[var(--text-primary)]">技术选型依据：</strong><span className="text-[var(--text-secondary)]">{c.practice.selectionCriteria}</span></p>
              <p><strong className="text-[var(--text-primary)]">常见替代技术：</strong><span className="text-[var(--text-secondary)]">{c.practice.alternatives.join(" · ") || "—"}</span></p>
              <p><strong className="text-[var(--text-primary)]">主要性能瓶颈：</strong><span className="text-[var(--text-secondary)]">{c.practice.bottlenecks.join("；")}</span></p>
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-2 text-[13px]">
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                <h3 className="font-semibold text-[var(--text-primary)] mb-2">优点 / 缺点</h3>
                <p className="text-[var(--success)]">+ {c.practice.pros.join("；")}</p>
                <p className="mt-2 text-[var(--warning)]">- {c.practice.cons.join("；")}</p>
              </div>
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                <h3 className="font-semibold text-[var(--text-primary)] mb-2">生产环境最佳实践</h3>
                <ul className="list-disc ml-4 space-y-1.5 text-[var(--text-secondary)]">
                  {c.practice.bestPractices.map((bp, i) => <li key={i}>{bp}</li>)}
                </ul>
              </div>
            </div>

            {c.practice.troubleshooting.length > 0 && (
              <div className="mt-3 overflow-x-auto rounded-md border border-[var(--border-default)]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)] text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">
                    <tr><th className="px-3 py-2">典型故障现象</th><th className="px-3 py-2">根因</th><th className="px-3 py-2">修复</th></tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-default)] bg-[var(--bg-surface)]">
                    {c.practice.troubleshooting.map((ts, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2.5 font-medium text-[var(--text-primary)]">{ts.symptom}</td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">{ts.cause}</td>
                        <td className="px-3 py-2.5 text-[var(--text-secondary)]">{ts.fix}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 06 Interview */}
          <section id="sec-interview" className="scroll-mt-20 border-b border-[var(--border-default)] py-7">
            <div className="flex items-center justify-between gap-2">
              <SectionHeader num="06" title="面试考核与递进追问" />
              <Link href="/interview" className="text-xs font-medium text-[var(--accent-text)] hover:underline">前往模拟面试训练 →</Link>
            </div>
            <div className="mt-3 space-y-2">
              {c.interview.map((iv, idx) => {
                const isOpen = openIv === idx;
                return (
                  <div key={idx} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setOpenIv(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-subtle)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="shrink-0 rounded border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--accent-text)]">
                          {iv.dimensionLabel}
                        </span>
                        <span className="text-[13.5px] font-medium text-[var(--text-primary)]">{iv.question}</span>
                      </div>
                      {isOpen ? <ChevronUp className="h-4 w-4 shrink-0 text-[var(--text-muted)]" /> : <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />}
                    </button>
                    {isOpen && (
                      <div className="border-t border-[var(--border-default)] px-4 py-4 text-[13px] space-y-3 bg-[var(--bg-canvas)]">
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">标准回答：</span>
                          <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{iv.standardAnswer}</p>
                        </div>
                        <div>
                          <span className="font-semibold text-[var(--text-primary)]">项目回答示例：</span>
                          <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{iv.projectExample}</p>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 text-xs">
                          <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                            <span className="font-semibold text-[var(--error)]">常见失分错误</span>
                            <ul className="mt-1.5 list-disc ml-4 space-y-0.5 text-[var(--text-secondary)]">{iv.commonMistakes.map((m, mi) => <li key={mi}>{m}</li>)}</ul>
                          </div>
                          <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                            <span className="font-semibold text-[var(--success)]">评分依据</span>
                            <ul className="mt-1.5 list-disc ml-4 space-y-0.5 text-[var(--text-secondary)]">{iv.scoringRubric.map((r, ri) => <li key={ri}>{r}</li>)}</ul>
                          </div>
                        </div>
                        {iv.followUps.length > 0 && (
                          <div className="space-y-2">
                            <span className="font-semibold text-[var(--text-primary)]">递进式追问（3 轮）</span>
                            {iv.followUps.map((fu, fi) => (
                              <div key={fi} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                                <p className="font-medium text-[var(--accent-text)]">追问 {fi + 1}：{fu.q}</p>
                                <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{fu.a}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 07 Relations / sources / versions */}
          <section id="sec-relations" className="scroll-mt-20 py-7 space-y-4">
            <SectionHeader num="07" title="知识关联与官方来源" />
            {relations.length > 0 && (
              <div>
                {prereq.length > 0 && (
                  <div className="mb-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">前置知识</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {prereq.map((r) => <RelationChip key={r.id} r={r} />)}
                    </div>
                  </div>
                )}
                {related.length > 0 && (
                  <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-2">
                    <h3 className="text-xs font-semibold text-[var(--text-primary)]">后续与相关知识</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {related.map((r) => <RelationChip key={r.id} r={r} />)}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <h3 className="text-xs font-semibold text-[var(--text-primary)] mb-2">权威官方参考资料</h3>
              <ul className="divide-y divide-[var(--divider)]">
                {sources.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                    <a href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[var(--accent-text)] hover:underline truncate min-w-0">
                      <ExternalLink className="h-3 w-3 shrink-0" /> <span className="truncate">{s.title}</span>
                    </a>
                    <span className="font-mono text-[10.5px] text-[var(--text-muted)] shrink-0">{s.sourceType} · {s.publishedDate}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-[var(--text-muted)]">{c.meta.verifiedNote}</p>
            </div>

            {versions.length > 0 && (
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-semibold text-[var(--text-primary)] mb-2">
                  <History className="h-3.5 w-3.5 text-[var(--text-muted)]" /> 修订历史（共 {versions.length} 版）
                </h3>
                <div className="space-y-1">
                  {versions.slice(0, 5).map((v) => (
                    <div key={v.id} className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)] py-1 border-b border-[var(--divider)] last:border-0">
                      <span className="truncate"><strong className="font-mono text-[var(--text-primary)]">v{v.versionNumber}</strong> · {v.changeSummary}</span>
                      <span className="text-[var(--text-muted)] shrink-0">{v.editorName || "系统"} · {formatRelativeDate(v.createdAt)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Prev / Next navigation */}
          <div className="border-t border-[var(--border-default)] py-6 grid gap-3 sm:grid-cols-2">
            {prev ? (
              <Link href={`/knowledge/${prev.slug}`} className="group rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent)] transition-colors">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--text-muted)]"><ArrowLeft className="h-3 w-3" /> 上一章</span>
                <span className="mt-1.5 block font-semibold text-[13.5px] text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{prev.title}</span>
              </Link>
            ) : <div />}
            {next ? (
              <Link href={`/knowledge/${next.slug}`} className="group rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-right hover:border-[var(--accent)] transition-colors">
                <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[var(--text-muted)]">下一篇 <ArrowRight className="h-3 w-3" /></span>
                <span className="mt-1.5 block font-semibold text-[13.5px] text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{next.title}</span>
              </Link>
            ) : <div />}
          </div>
        </div>
      </article>

      {/* RIGHT: sticky TOC & context rail */}
      <aside className="hidden lg:block w-[280px] shrink-0 border-l border-[var(--border-default)] bg-[var(--bg-surface)] sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto">
        <div className="px-5 py-4 border-b border-[var(--border-default)]">
          <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">本章目录</h3>
          <nav className="space-y-0.5">
            {TOC.map((item) => (
              <a key={item.id} href={`#${item.id}`} className="flex items-baseline gap-2 rounded px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:bg-[var(--accent-soft)] transition-colors">
                <span className="font-mono text-[10px] text-[var(--text-muted)]">{item.num}</span>
                <span>{item.label}</span>
              </a>
            ))}
          </nav>
        </div>

        <div className="border-b border-[var(--border-default)] px-5 py-4 space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">掌握度状态</h3>
          <div className="grid grid-cols-2 gap-1.5">
            {Object.entries(MASTERY_META).map(([key, meta]) => (
              <button
                key={key}
                type="button"
                disabled={savingMastery}
                onClick={() => handleMastery(key)}
                className={`rounded border px-2 py-1.5 text-[11px] font-medium transition-colors text-left ${
                  curLevel === key
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
                }`}
              >
                <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                {meta.label}
              </button>
            ))}
          </div>
          {mastery && (
            <div className="flex items-center gap-2 text-[10.5px] text-[var(--text-muted)]">
              <span>{mastery.quizPassed ? "✓ 测验" : "○ 测验"}</span>
              <span>{mastery.labCompleted ? "✓ 实验" : "○ 实验"}</span>
              <span className="ml-auto font-mono">{mastery.score}分</span>
            </div>
          )}
        </div>

        {node.labRoute && (
          <div className="border-b border-[var(--border-default)] px-5 py-4 space-y-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">关联实验</h3>
            <Link href={node.labRoute} className="flex items-center justify-between rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--success)] transition-colors">
              <span className="flex items-center gap-2"><FlaskConical className="h-3.5 w-3.5 text-[var(--success)]" /> 启动对应实验室</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            </Link>
          </div>
        )}

        {sources.length > 0 && (
          <div className="border-b border-[var(--border-default)] px-5 py-4">
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">官方文档</h3>
            <ul className="space-y-1.5 text-[11.5px]">
              {sources.slice(0, 3).map((s) => (
                <li key={s.id}>
                  <a href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer" className="flex items-start gap-1.5 text-[var(--accent-text)] hover:underline">
                    <ExternalLink className="h-3 w-3 shrink-0 mt-0.5" />
                    <span className="truncate">{s.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="border-b border-[var(--border-default)] px-5 py-4">
          <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">关联知识</h3>
          <div className="space-y-1">
            {related.slice(0, 5).map((r) => (
              <Link key={r.id} href={`/knowledge/${r.node.slug}`} className="block rounded px-2 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] transition-colors">
                {r.node.title}
              </Link>
            ))}
          </div>
        </div>

        <div className="px-5 py-4 space-y-2">
          <button
            type="button"
            onClick={() => askAssistant(`请用苏格拉底式提问检验我对「${node.title}」的理解`, "socratic")}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent)] hover:text-white transition-colors"
          >
            <Bot className="h-3.5 w-3.5" /> 苏格拉底提问检验
          </button>
          <button
            type="button"
            onClick={() => askAssistant(`解释「${node.title}」的核心原理`, "explain")}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] transition-colors"
          >
            <Bot className="h-3.5 w-3.5 text-[var(--accent)]" /> 问 AI 助手
          </button>
          <Link href={`/graph?focus=${node.slug}`} className="block text-center text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-text)]">
            <GitBranch className="inline h-3 w-3 mr-1" /> 在图谱中定位
          </Link>
        </div>

        <div className="px-5 py-4 border-t border-[var(--border-default)]">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">学习笔记 ({currentData.notes.length})</h3>
            <button type="button" onClick={() => setNoteOpen((v) => !v)} className="inline-flex items-center gap-1 text-[11px] text-[var(--accent-text)] hover:underline">
              <MessageSquarePlus className="h-3 w-3" /> 新增
            </button>
          </div>
          {noteOpen && (
            <div className="mb-2 space-y-1.5">
              <textarea
                rows={3}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder="记录推导要点、公式速记或踩坑复盘…"
                className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 text-xs focus:border-[var(--accent)] focus:outline-none"
              />
              <button type="button" onClick={handleSaveNote} className="w-full rounded bg-[var(--accent)] py-1.5 text-xs font-medium text-white">保存笔记</button>
            </div>
          )}
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {currentData.notes.map((nt) => (
              <div key={nt.id} className="rounded bg-[var(--bg-subtle)] border border-[var(--border-default)] p-2 text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap">{nt.content}</div>
            ))}
            {currentData.notes.length === 0 && !noteOpen && <p className="text-[11px] text-[var(--text-muted)]">暂无笔记</p>}
          </div>
        </div>
      </aside>
    </div>
  );
}

function SectionHeader({ num, title }: { num: string; title: string }) {
  return (
    <div className="flex items-baseline gap-2.5">
      <span className="font-mono text-[12px] font-semibold tabular-nums text-[var(--text-muted)]">{num}</span>
      <h2 className="nx-prose-h2">{title}</h2>
      <span className="h-px flex-1 bg-[var(--divider)]" />
    </div>
  );
}

function RelationChip({ r }: { r: { direction: string; relationType: string; node: { slug: string; title: string } } }) {
  const rm = RELATION_META[r.relationType] ?? { label: r.relationType, color: "var(--relation-dependency)" };
  return (
    <Link
      href={`/knowledge/${r.node.slug}`}
      className="inline-flex items-center gap-1.5 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs hover:border-[var(--accent)] transition-colors"
    >
      <span className="h-1.5 w-1.5 rounded-full shrink-0" style={{ backgroundColor: rm.color }} />
      <span className="text-[10.5px] text-[var(--text-muted)]">{r.direction === "incoming" ? `← ${rm.label}` : `${rm.label} →`}</span>
      <span className="font-medium text-[var(--text-primary)]">{r.node.title}</span>
    </Link>
  );
}
