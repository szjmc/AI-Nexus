"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { NodeInlineVisualizer } from "@/components/node-inline-visualizer";
import { ArchitecturePreview } from "@/components/compare/architecture-preview";
import { ComparisonMatrix } from "@/components/compare/comparison-matrix";
import { DecisionConfigurator } from "@/components/compare/decision-configurator";
import { TechnologyDecisionLab } from "@/components/compare/technology-decision-lab";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Check,
  Compass,
  ExternalLink,
  GitFork,
  Info,
  Layers3,
  Network,
} from "lucide-react";
import {
  getComparisonDimensionValue,
  getComparisonItemLabel,
  getRelatedKnowledgeNodes,
  getRelatedProjects,
  type ComparisonRecord,
  type KnowledgeEvidenceItem,
  type KnowledgeLinkCandidate,
  type KnowledgeRelationCandidate,
  type KnowledgeVisualizationRecord,
  type ProjectLinkCandidate,
} from "@/lib/compare-data";

interface ComparisonDetailProps {
  comparison: ComparisonRecord;
  comparisons: ComparisonRecord[];
}

interface DecisionAnswer {
  [stepIndex: number]: "yes" | "no";
}

interface RelatedProjectTask {
  id: number;
  phase: string;
  title: string;
  description: string;
  deliverable: string;
  status: string;
}

interface RelatedDataState {
  knowledge: KnowledgeLinkCandidate[];
  projects: ProjectLinkCandidate[];
  relations: KnowledgeRelationCandidate[];
  projectTasks: Record<string, RelatedProjectTask[]>;
  visualizations: KnowledgeVisualizationRecord[];
  evidence: KnowledgeEvidenceItem[];
  loading: boolean;
}

const QUICK_LINKS = [
  { id: "overview", label: "技术卡片" },
  { id: "principle-visualization", label: "A/B 执行实验" },
  { id: "knowledge-visualizations", label: "知识交互图" },
  { id: "matrix", label: "能力矩阵" },
  { id: "architecture-preview", label: "架构组合" },
  { id: "decision-guide", label: "需求配置器" },
  { id: "evidence", label: "知识与项目" },
];

export function ComparisonDetail({ comparison, comparisons }: ComparisonDetailProps) {
  const [answers, setAnswers] = useState<DecisionAnswer>({});
  const [relatedData, setRelatedData] = useState<RelatedDataState>({ knowledge: [], projects: [], relations: [], projectTasks: {}, visualizations: [], evidence: [], loading: true });
  const listPosition = comparisons.findIndex((item) => item.slug === comparison.slug);
  const previous = listPosition > 0 ? comparisons[listPosition - 1] : null;
  const next = listPosition >= 0 && listPosition < comparisons.length - 1 ? comparisons[listPosition + 1] : null;

  useEffect(() => {
    if (relatedData.loading || !window.location.hash) return;
    const targetId = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(targetId)?.scrollIntoView({ block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [comparison.slug, relatedData.loading]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    Promise.allSettled([
      fetch("/api/knowledge", { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : Promise.reject(new Error("knowledge"))),
      fetch("/api/projects", { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : Promise.reject(new Error("projects"))),
      fetch("/api/graph", { cache: "no-store", signal: controller.signal }).then((response) => response.ok ? response.json() : Promise.reject(new Error("graph"))),
    ]).then(async ([knowledgeResult, projectResult, graphResult]) => {
      if (!active) return;
      const knowledgePayload = knowledgeResult.status === "fulfilled" ? knowledgeResult.value : null;
      const projectPayload = projectResult.status === "fulfilled" ? projectResult.value : null;
      const graphPayload = graphResult.status === "fulfilled" ? graphResult.value : null;
      const knowledge: KnowledgeLinkCandidate[] = Array.isArray(knowledgePayload?.nodes) ? knowledgePayload.nodes : [];
      const projects: ProjectLinkCandidate[] = Array.isArray(projectPayload?.projects) ? projectPayload.projects : [];
      const relations: KnowledgeRelationCandidate[] = Array.isArray(graphPayload?.relations) ? graphPayload.relations : [];
      const matchedProjects = getRelatedProjects(comparison, projects);
      const projectTasks: Record<string, RelatedProjectTask[]> = {};
      const taskResults = await Promise.allSettled(matchedProjects.map(async ({ project }) => {
        const response = await fetch(`/api/projects/${encodeURIComponent(project.slug)}`, { cache: "no-store", signal: controller.signal });
        if (!response.ok) return null;
        const payload = await response.json();
        const tasks = Array.isArray(payload?.tasks) ? payload.tasks as RelatedProjectTask[] : [];
        return { slug: project.slug, tasks };
      }));
      for (const taskResult of taskResults) {
        if (taskResult.status === "fulfilled" && taskResult.value) projectTasks[taskResult.value.slug] = taskResult.value.tasks;
      }

      let visualizations: KnowledgeVisualizationRecord[] = [];
      let evidence: KnowledgeEvidenceItem[] = [];
      const visualizationCandidates = getRelatedKnowledgeNodes(comparison, knowledge);
      const slugBatches = chunkValues(visualizationCandidates.map(({ node }) => node.slug), 50);

      if (slugBatches.length > 0) {
        const queryStrings = slugBatches.map((slugs) => {
          const query = new URLSearchParams();
          slugs.forEach((slug) => query.append("slug", slug));
          return query.toString();
        });
        const [visualizationResults, evidenceResults] = await Promise.all([
          Promise.allSettled(queryStrings.map((query) =>
            fetch(`/api/knowledge/visualizations?${query}`, { cache: "no-store", signal: controller.signal })
              .then((response) => response.ok ? response.json() : Promise.reject(new Error("visualizations"))),
          )),
          Promise.allSettled(queryStrings.map((query) =>
            fetch(`/api/knowledge/evidence?${query}`, { cache: "no-store", signal: controller.signal })
              .then((response) => response.ok ? response.json() : Promise.reject(new Error("evidence"))),
          )),
        ]);

        for (const result of visualizationResults) {
          if (result.status === "fulfilled" && Array.isArray(result.value.visualizations)) {
            visualizations.push(...result.value.visualizations);
          }
        }
        for (const result of evidenceResults) {
          if (result.status === "fulfilled" && Array.isArray(result.value.evidence)) {
            evidence.push(...result.value.evidence);
          }
        }
      }

      if (!active) return;
      setRelatedData({ knowledge, projects, relations, projectTasks, visualizations, evidence, loading: false });
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [comparison]);

  const relatedKnowledge = useMemo(
    () => getRelatedKnowledgeNodes(comparison, relatedData.knowledge),
    [comparison, relatedData.knowledge],
  );
  const relatedProjects = useMemo(
    () => getRelatedProjects(comparison, relatedData.projects),
    [comparison, relatedData.projects],
  );
  const completedSteps = Object.entries(answers).filter(([, answer]) => answer).length;
  const validDecisionSteps = comparison.decisionTreeJson.filter((step) => typeof step.question === "string" && typeof step.yes === "string" && typeof step.no === "string");

  return (
    <div className="mx-auto max-w-[1600px] px-4 pb-12 pt-5 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/compare" className="inline-flex min-h-9 items-center gap-2 rounded-md px-2 text-xs text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
          <ArrowLeft className="h-3.5 w-3.5" /> 返回专题目录
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/knowledge" className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"><BookOpen className="h-3.5 w-3.5" />知识库</Link>
          <Link href="/graph" className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"><Network className="h-3.5 w-3.5" />知识图谱</Link>
        </div>
      </div>

      <header className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="h-1 bg-[var(--accent)]" />
        <div className="grid gap-7 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_220px] lg:items-end lg:p-8">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--text-muted)]">
              <span className="text-[var(--accent-text)]">{comparison.category}</span>
              <span aria-hidden="true">·</span>
              <span>Technology Decision Studio</span>
            </div>
            <h1 className="max-w-5xl break-words text-2xl font-bold leading-tight text-[var(--text-primary)] sm:text-3xl">{comparison.title}</h1>
            <p className="mt-3 max-w-4xl text-sm leading-7 text-[var(--text-secondary)]">{comparison.summary}</p>
            {comparison.officialNotes && (
              <div className="mt-5 flex max-w-4xl items-start gap-2.5 rounded-md border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-3 text-xs leading-6 text-[var(--text-primary)]">
                <Info className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                <div><span className="mr-1 font-semibold text-[var(--accent-text)]">专题边界 / 参考备注</span>{comparison.officialNotes}</div>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 border-t border-[var(--border-default)] pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <Metric value={comparison.itemsJson.length} label="方案条目" />
            <Metric value={comparison.dimensionsJson.length} label="对照维度" />
            <Metric value={validDecisionSteps.length} label="现有决策提示" />
            <Metric value={relatedData.loading ? null : relatedKnowledge.length + relatedProjects.length} label="已发现联动项" />
          </div>
        </div>
      </header>

      <nav aria-label="专题页面分区" className="sticky top-14 z-20 -mx-1 mt-4 overflow-x-auto rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)]/95 px-2 py-2 backdrop-blur">
        <div className="flex min-w-max items-center gap-1">
          {QUICK_LINKS.map((item) => <a key={item.id} href={`#${item.id}`} className="rounded px-3 py-2 text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--accent-text)]">{item.label}</a>)}
        </div>
      </nav>

      <section id="overview" className="mt-8 scroll-mt-28" aria-labelledby="overview-heading">
        <SectionHeading id="overview-heading" eyebrow="01 / UNDERSTAND" title="候选技术逐项完整展示" description="逐一列出专题中的全部候选技术及其每个数据维度；并列展示用于理解差异，不预设相互依赖或互斥。" icon={<Compass className="h-4 w-4" />} />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {comparison.itemsJson.map((item, index) => (
            <SolutionOverviewCard key={`${comparison.slug}-${getComparisonItemLabel(item, index)}`} item={item} index={index} comparison={comparison} />
          ))}
        </div>
      </section>

      <TechnologyDecisionLab key={comparison.slug} comparison={comparison} />

      <section id="knowledge-visualizations" className="mt-6 scroll-mt-28" aria-labelledby="knowledge-visualizations-heading">
        <details className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <summary className="cursor-pointer list-none"><SectionHeading id="knowledge-visualizations-heading" eyebrow="01C / REUSED KNOWLEDGE VISUALS" title="保留的知识节点交互原理视图" description="继续复用专题匹配到的知识库交互模块；它们属于知识条目教学组件，不等同于上方双方案执行图。" icon={<Compass className="h-4 w-4" />} /></summary>
          {relatedData.loading ? <InlineLoading label="正在匹配可复用的知识可视化…" /> : relatedData.visualizations.length > 0 ? (
            <div className="mt-3 grid gap-4 2xl:grid-cols-2">
              {relatedData.visualizations.map((entry) => (
                <div key={entry.slug} className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><div><div className="text-[10px] font-semibold text-[var(--text-primary)]">{entry.title}</div><div className="mt-0.5 text-[9px] text-[var(--text-muted)]">知识条目内已有的交互模块</div></div><Link href={`/knowledge/${encodeURIComponent(entry.slug)}#sec-vis`} className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-text)] hover:underline">打开完整知识条目 <ArrowUpRight className="h-3 w-3" /></Link></div>
                  <NodeInlineVisualizer vis={entry.visualization} />
                </div>
              ))}
            </div>
          ) : <EmptyRelated label="没有匹配到带交互可视化的知识条目。此处不绘制臆造的静态原理图；可从下方知识条目搜索/图谱链接继续查看现有资料。" />}
        </details>
      </section>

      <ComparisonMatrix key={comparison.slug} comparison={comparison} knowledge={relatedData.knowledge} relations={relatedData.relations} />
      <ArchitecturePreview comparison={comparison} />

      <DecisionConfigurator comparison={comparison} />
      <section id="legacy-decision-guide" className="mt-5 scroll-mt-28" aria-labelledby="decision-heading">
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] px-4 py-4 sm:px-5">
            <SectionHeading id="decision-heading" eyebrow="03B / PRESERVED EDITORIAL GUIDE" title="保留原始 Yes / No 专题提示" description="原有编辑提示和路径记录继续保留，供对照专题原文；主要业务推荐请使用上方按专题参数计算的需求配置器。" icon={<GitFork className="h-4 w-4" />} />
            {validDecisionSteps.length > 0 && <span className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 font-mono text-[10px] text-[var(--text-muted)]">已回答 {completedSteps} / {validDecisionSteps.length}</span>}
          </div>
          {validDecisionSteps.length > 0 ? (
            <div className="space-y-3 p-4 sm:p-5">
              {validDecisionSteps.map((step, index) => {
                const answer = answers[index];
                const answerText = answer ? String(step[answer]) : "";
                return (
                  <article key={`${comparison.slug}-decision-${index}`} className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 sm:p-4">
                    <div className="flex items-start gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] font-mono text-[10px] font-semibold text-[var(--accent-text)]">{index + 1}</span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-xs font-semibold leading-6 text-[var(--text-primary)]">{String(step.question)}</h3>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <DecisionButton active={answer === "yes"} onClick={() => setAnswers((current) => ({ ...current, [index]: "yes" }))} label="符合 / 是" value="yes" />
                          <DecisionButton active={answer === "no"} onClick={() => setAnswers((current) => ({ ...current, [index]: "no" }))} label="不符合 / 否" value="no" />
                          {answer && <button type="button" onClick={() => setAnswers((current) => { const updated = { ...current }; delete updated[index]; return updated; })} className="rounded px-2.5 py-2 text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">清除此题</button>}
                        </div>
                        {answer && (
                          <div className="mt-3 flex items-start gap-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs leading-6 text-[var(--text-secondary)]">
                            <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                            <p><span className="font-semibold text-[var(--text-primary)]">专题提示：</span>{answerText}</p>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
              {completedSteps > 0 && (
                <div className="rounded-md border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-3 text-[11px] leading-6 text-[var(--accent-text)]">
                  已记录路径：{validDecisionSteps.map((step, index) => answers[index] ? `第 ${index + 1} 题${answers[index] === "yes" ? "是" : "否"}` : null).filter(Boolean).join(" → ") || "尚无已回答步骤"}。此路径只汇总你对原有问题的回答，不会据此计算方案分数。
                </div>
              )}
            </div>
          ) : (
            <div className="px-5 py-10 text-center text-xs text-[var(--text-muted)]">该专题数据未提供决策树条目。可先用上方完整矩阵核对适用场景与限制。</div>
          )}
        </div>
      </section>

      <section id="evidence" className="mt-9 scroll-mt-28" aria-labelledby="evidence-heading">
        <SectionHeading id="evidence-heading" eyebrow="04 / TRACE CONTEXT" title="知识、图谱与项目联动" description="候选链接按专题中的技术名称与现有知识条目、项目技术栈/技术选择文本匹配；它们是导航线索，不表示技术依赖或替代关系。" icon={<Layers3 className="h-4 w-4" />} />
        <div className="mt-3 grid gap-4 xl:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"><BookOpen className="h-4 w-4 text-[var(--accent-text)]" />知识条目</h3>
              <Link href={`/knowledge?q=${encodeURIComponent(comparison.title)}`} className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-text)] hover:underline">搜索该专题 <ArrowUpRight className="h-3 w-3" /></Link>
            </div>
            {relatedData.loading ? <InlineLoading label="正在读取知识条目…" /> : relatedKnowledge.length > 0 ? (
              <div className="mt-2 divide-y divide-[var(--border-default)]">
                {relatedKnowledge.map(({ node, matchedTerms }) => {
                  const sources = getNodeEvidence(relatedData.evidence, node.slug);
                  const graphLinks = getNodeGraphRelations(node, relatedData.knowledge, relatedData.relations);
                  return (
                    <article key={node.slug} className="py-3 first:pt-2 last:pb-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/knowledge/${encodeURIComponent(node.slug)}`} className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]">{node.title}</Link>
                        {node.techVersion && <span className="rounded border border-[var(--border-default)] px-1.5 py-0.5 font-mono text-[9px] text-[var(--text-muted)]">{node.techVersion}</span>}
                        {node.domainName && <span className="text-[9px] text-[var(--text-muted)]">{node.domainName}</span>}
                      </div>
                      {node.summary && <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-[var(--text-secondary)]">{node.summary}</p>}
                      <div className="mt-1.5 flex flex-wrap gap-2 text-[9px] text-[var(--text-muted)]"><span>难度：{node.difficulty ?? "未标注"}</span>{typeof node.estimatedMinutes === "number" && <span>预计 {node.estimatedMinutes} 分钟</span>}{node.masteryLevel && <span>学习状态：{node.masteryLevel} · {node.masteryScore ?? 0} 分</span>}{node.isOutdated && <span className="text-[var(--warning)]">资料待更新</span>}</div>
                      {node.architecturePreview && <div className="mt-2 rounded border-l-2 border-[var(--accent)]/50 bg-[var(--bg-subtle)] px-2.5 py-2 text-[10px] leading-5 text-[var(--text-secondary)]"><span className="mr-1 font-semibold text-[var(--text-primary)]">结构摘要：</span>{node.architecturePreview}</div>}
                      {graphLinks.length > 0 && <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">知识图谱已有的前置 / 关联路径</div><div className="mt-1.5 space-y-1">{graphLinks.slice(0, 5).map(({ relation, otherNode, direction }) => <div key={relation.id} className="flex items-start gap-1.5 text-[9px] leading-4"><span className="shrink-0 text-[var(--accent-text)]">{relationLabel(relation.relationType)} {direction}</span><Link href={`/knowledge/${encodeURIComponent(otherNode.slug)}`} className="text-[var(--text-primary)] hover:text-[var(--accent-text)] hover:underline">{otherNode.title}</Link>{relation.description && <span className="text-[var(--text-muted)]">· {relation.description}</span>}</div>)}</div></div>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <span className="text-[9px] text-[var(--text-muted)]">名称命中：{matchedTerms.join("、")}</span>
                        <Link href={`/graph?focus=${encodeURIComponent(node.slug)}`} className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-text)] hover:underline"><Network className="h-3 w-3" />在图谱中聚焦</Link>
                        {node.visualizationType && <Link href={`/knowledge/${encodeURIComponent(node.slug)}#sec-vis`} className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-text)] hover:underline">查看交互原理图 <ExternalLink className="h-3 w-3" /></Link>}
                        {node.labRoute && node.labRoute !== "/compare" && <Link href={node.labRoute} className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-text)] hover:underline">打开关联实验 <ExternalLink className="h-3 w-3" /></Link>}
                      </div>
                      <div className="mt-2 space-y-1.5">
                        {sources.length > 0 ? sources.map(({ source, url }) => (
                          <div key={`${node.slug}-${source.url}-${source.title}`} className="rounded bg-[var(--bg-subtle)] px-2.5 py-2">
                            <a href={url} target="_blank" rel="noreferrer" className="text-[10px] font-medium leading-5 text-[var(--accent-text)] hover:underline">{source.title} <ExternalLink className="ml-0.5 inline h-2.5 w-2.5" /></a>
                            <div className="mt-0.5 flex flex-wrap gap-x-2 text-[9px] text-[var(--text-muted)]"><span>{source.sourceType}</span>{source.publishedDate && <span>来源日期：{source.publishedDate}</span>}</div>
                            {source.notes && <p className="mt-1 text-[9px] leading-4 text-[var(--text-secondary)]">{source.notes}</p>}
                          </div>
                        )) : <p className="text-[9px] text-[var(--text-muted)]">该知识条目当前没有独立的结构化来源记录。</p>}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyRelated label="当前数据没有可验证的名称/别名匹配。可在知识库中搜索专题标题；不要将相同分类视为关系证据。" />
            )}
          </div>

          <div className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"><Layers3 className="h-4 w-4 text-[var(--accent-text)]" />项目实战</h3>
              <Link href="/projects" className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-text)] hover:underline">全部项目 <ArrowUpRight className="h-3 w-3" /></Link>
            </div>
            {relatedData.loading ? <InlineLoading label="正在读取项目技术选型…" /> : relatedProjects.length > 0 ? (
              <div className="mt-2 divide-y divide-[var(--border-default)]">
                {relatedProjects.map(({ project, matchedTerms, evidence }) => {
                  const spec = project.specJson ?? {};
                  const layers = Array.isArray(spec.archLayers) ? spec.archLayers as { layer?: string; components?: string[]; note?: string }[] : [];
                  const goals = Array.isArray(spec.prdGoals) ? spec.prdGoals.filter((goal): goal is string => typeof goal === "string") : [];
                  const tasks = relatedData.projectTasks[project.slug] ?? [];
                  const stack = Array.isArray(project.stackJson) ? project.stackJson : [];
                  return (
                    <article key={project.slug} className="py-3 first:pt-2 last:pb-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link href={`/projects/${encodeURIComponent(project.slug)}`} className="text-xs font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]">{project.title}</Link>
                        <span className="font-mono text-[9px] text-[var(--text-muted)]">{project.code}</span>
                        <Link href={`/projects/${encodeURIComponent(project.slug)}`} className="ml-auto inline-flex items-center gap-1 text-[9px] text-[var(--accent-text)] hover:underline">项目架构 / 任务 <ArrowUpRight className="h-3 w-3" /></Link>
                      </div>
                      <p className="mt-1 text-[10px] text-[var(--text-muted)]">{project.industry} · 技术名称/选型记录命中：{matchedTerms.join("、")}</p>
                      {stack.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{stack.slice(0, 9).map((entry, index) => <span key={`${project.slug}-stack-${index}`} className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[8px] text-[var(--text-secondary)]">{entry}</span>)}</div>}
                      {goals.length > 0 && <div className="mt-2 rounded border-l-2 border-[var(--accent)]/50 bg-[var(--bg-subtle)] px-2.5 py-2"><div className="text-[8px] font-semibold text-[var(--text-primary)]">项目业务诉求（PRD）</div><ul className="mt-1 space-y-1">{goals.slice(0, 2).map((goal, index) => <li key={`${project.slug}-goal-${index}`} className="text-[9px] leading-4 text-[var(--text-secondary)]">· {goal}</li>)}</ul></div>}
                      {layers.length > 0 && <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"><div className="text-[8px] font-semibold text-[var(--text-primary)]">架构模块</div><div className="mt-1.5 space-y-1.5">{layers.slice(0, 2).map((layer, index) => <div key={`${project.slug}-layer-${index}`} className="text-[9px] leading-4 text-[var(--text-secondary)]"><span className="font-semibold text-[var(--accent-text)]">{layer.layer ?? "架构层"}：</span>{(layer.components ?? []).join(" · ")}{layer.note ? ` — ${layer.note}` : ""}</div>)}</div></div>}
                      <ul className="mt-2 space-y-1.5">{evidence.map((line, index) => <li key={`${project.slug}-evidence-${index}`} className="border-l-2 border-[var(--border-strong)] pl-2.5 text-[9px] leading-4 text-[var(--text-secondary)]">选型证据：{line}</li>)}</ul>
                      {tasks.length > 0 && <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">项目实施任务 / 当前学习进度</div><div className="mt-1.5 space-y-1.5">{tasks.slice(0, 3).map((task) => <div key={task.id} className="flex items-start gap-2 text-[9px] leading-4"><span className={`mt-0.5 rounded border px-1 py-0.5 text-[7px] ${task.status === "done" ? "border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]" : "border-[var(--border-default)] text-[var(--text-muted)]"}`}>{task.status === "done" ? "已完成" : task.status === "in_progress" ? "进行中" : "待开始"}</span><span className="min-w-0 text-[var(--text-secondary)]"><span className="font-medium text-[var(--text-primary)]">{task.phase} / {task.title}</span>{task.deliverable ? <span className="block text-[8px] text-[var(--text-muted)]">交付：{task.deliverable}</span> : null}</span></div>)}</div></div>}
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyRelated label="当前项目数据没有直接提及本专题技术名称。可浏览全部项目，不据此推断其采用了该技术。" />
            )}
          </div>
        </div>

        {comparison.officialNotes && (
          <div className="mt-4 flex items-start gap-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-3 text-[11px] leading-6 text-[var(--text-secondary)]">
            <Info className="mt-1 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <p><span className="font-semibold text-[var(--text-primary)]">版本与参考依据：</span>{comparison.officialNotes} 具体来源和更新时间以关联知识条目为准；当前对比记录没有独立的结构化引文字段。</p>
          </div>
        )}
      </section>

      <div className="mt-10 grid gap-3 border-t border-[var(--border-default)] pt-5 sm:grid-cols-2">
        {previous ? <TopicPager direction="previous" comparison={previous} /> : <div />}
        {next ? <TopicPager direction="next" comparison={next} /> : <div />}
      </div>
    </div>
  );
}

function Metric({ value, label }: { value: number | null; label: string }) {
  return <div className="min-w-0"><div className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)]">{value ?? "—"}</div><div className="mt-1 text-[10px] text-[var(--text-muted)]">{label}</div></div>;
}

function SectionHeading({ id, eyebrow, title, description, icon }: { id?: string; eyebrow: string; title: string; description: string; icon: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--text-muted)]"><span className="text-[var(--accent-text)]">{eyebrow}</span></div>
      <h2 id={id} className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">{icon}<span>{title}</span></h2>
      <p className="mt-1 max-w-4xl text-[11px] leading-5 text-[var(--text-secondary)]">{description}</p>
    </div>
  );
}

function SolutionOverviewCard({ item, index, comparison }: { item: ComparisonRecord["itemsJson"][number]; index: number; comparison: ComparisonRecord }) {
  const name = getComparisonItemLabel(item, index);
  const identity = getTechnologyIdentity(comparison, name, index);
  const positioning = typeof item.positioning === "string" ? item.positioning : "专题记录未提供独立定位字段。";
  const advantage = typeof item.performance === "string" ? item.performance : typeof item.scalability === "string" ? item.scalability : "专题未提供独立优势字段，不补造统计。";
  const limitation = typeof item.unsuitable === "string" ? item.unsuitable : "专题未提供单独限制字段。";
  const scenarios = typeof item.suitable === "string" ? item.suitable : "专题未提供独立场景字段。";
  return (
    <article className="min-w-0 overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-sm">
      <div className="h-0.5" style={{ backgroundColor: identity.color }} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <TechnologyIdentityMark identity={identity} />
            <div className="min-w-0"><div className="text-[8px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">{identity.brand} · 本地品牌字标</div><h3 className="mt-0.5 break-words text-sm font-semibold leading-5 text-[var(--text-primary)]">{name}</h3></div>
          </div>
          {typeof item.badge === "string" && item.badge && <span className="max-w-[45%] shrink-0 rounded border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2 py-1 text-[9px] leading-4 text-[var(--accent-text)]">{item.badge}</span>}
        </div>

        <ArchitectureThumbnail comparison={comparison} itemName={name} identity={identity} />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <CardFact label="技术定位" text={positioning} />
          <CardFact label="优势 / 能力" text={advantage} />
          <CardFact label="适用场景" text={scenarios} />
          <CardFact label="限制 / 风险" text={limitation} warning />
        </div>

        {comparison.dimensionsJson.length > 0 ? (
          <details className="group mt-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-2 text-[9px] font-semibold text-[var(--text-secondary)]"><span>查看全部专题维度</span><span className="font-mono text-[8px] text-[var(--text-muted)]">{comparison.dimensionsJson.length} fields</span></summary>
            <dl className="divide-y divide-[var(--border-default)] border-t border-[var(--border-default)]">
              {comparison.dimensionsJson.map((dimension) => (
                <div key={`${dimension.key}-${name}`} className="grid gap-x-3 gap-y-1 py-2.5 sm:grid-cols-[minmax(90px,0.28fr)_minmax(0,1fr)]">
                  <dt className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{dimension.label}</dt>
                  <dd className="break-words text-[10px] leading-5 text-[var(--text-secondary)]">{getComparisonDimensionValue(item, dimension) || <span className="text-[var(--text-muted)]">该字段未提供</span>}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : <p className="mt-4 text-xs text-[var(--text-muted)]">该方案暂无可展示的矩阵维度。</p>}
      </div>
    </article>
  );
}

interface TechnologyIdentity {
  monogram: string;
  brand: string;
  color: string;
  shape: "circle" | "square" | "diamond" | "layers";
}

function getTechnologyIdentity(comparison: ComparisonRecord, name: string, index: number): TechnologyIdentity {
  const lower = name.toLocaleLowerCase();
  if (comparison.slug === "langchain-vs-langgraph-vs-dify") {
    if (lower.includes("langgraph")) return { monogram: "LG", brand: "LangGraph", color: "#18a999", shape: "diamond" };
    if (lower.includes("dify")) return { monogram: "D", brand: "Dify", color: "#6e5bff", shape: "layers" };
    return { monogram: "LC", brand: "LangChain", color: "#1c7c78", shape: "circle" };
  }
  if (lower.includes("postgres") || lower.includes("pgvector")) return { monogram: "PG", brand: "PostgreSQL", color: "#4269a8", shape: "circle" };
  if (lower.includes("qdrant")) return { monogram: "Q", brand: "Qdrant", color: "#dc4057", shape: "diamond" };
  if (lower.includes("milvus")) return { monogram: "M", brand: "Milvus", color: "#5067d9", shape: "layers" };
  if (lower.includes("vllm")) return { monogram: "vL", brand: "vLLM", color: "#5d62d7", shape: "square" };
  if (lower.includes("sglang")) return { monogram: "SG", brand: "SGLang", color: "#3886c6", shape: "diamond" };
  if (lower.includes("ollama")) return { monogram: "O", brand: "Ollama", color: "#555b65", shape: "circle" };
  const words = name.match(/[A-Za-z0-9]+|[\u4e00-\u9fff]+/g) ?? [];
  const monogram = words.slice(0, 2).map((word) => word.slice(0, 1)).join("").toUpperCase() || String(index + 1).padStart(2, "0");
  const colors = ["#397db7", "#6b65c5", "#2e8f78", "#b77c3d", "#bf5b70"];
  return { monogram, brand: name, color: colors[index % colors.length], shape: (["circle", "square", "diamond", "layers"] as const)[index % 4] };
}

function TechnologyIdentityMark({ identity }: { identity: TechnologyIdentity }) {
  return <span aria-label={`${identity.brand} local identity mark`} className={`flex h-10 w-10 shrink-0 items-center justify-center border font-mono text-[11px] font-bold text-white shadow-sm ${identity.shape === "circle" ? "rounded-full" : identity.shape === "diamond" ? "rounded-md rotate-45" : "rounded-lg"}`} style={{ backgroundColor: identity.color, borderColor: `${identity.color}88` }}><span className={identity.shape === "diamond" ? "-rotate-45" : ""}>{identity.monogram}</span></span>;
}

function ArchitectureThumbnail({ comparison, itemName, identity }: { comparison: ComparisonRecord; itemName: string; identity: TechnologyIdentity }) {
  const kind = comparison.slug === "langchain-vs-langgraph-vs-dify" ? itemName.toLocaleLowerCase().includes("langgraph") ? "graph" : itemName.toLocaleLowerCase().includes("dify") ? "canvas" : "chain" : "generic";
  return <div className="mt-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2.5">
    <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[8px] font-semibold uppercase tracking-[0.12em] text-[var(--text-muted)]">Architecture thumbnail</span><span className="text-[8px] text-[var(--text-muted)]">{kind === "chain" ? "组件组合" : kind === "graph" ? "有状态图" : kind === "canvas" ? "可视化编排" : "结构摘要"}</span></div>
    {kind === "chain" ? <div className="flex items-center justify-center gap-1.5"><MiniNode label="Prompt" /><MiniConnector color={identity.color} /><MiniNode label="Model" /><MiniConnector color={identity.color} /><MiniNode label="Parser" /></div>
      : kind === "graph" ? <svg viewBox="0 0 320 80" role="img" aria-label="LangGraph 有状态分支和循环图示" className="h-[76px] w-full"><defs><marker id="graph-arrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0,0 L7,3.5 L0,7 Z" fill={identity.color}/></marker></defs><path d="M43 39 H108 M143 39 H185 M218 39 H268 M208 49 C206 74 115 74 125 51" fill="none" stroke={identity.color} strokeWidth="2" markerEnd="url(#graph-arrow)"/><rect x="9" y="23" width="50" height="30" rx="7" fill="var(--bg-surface)" stroke="var(--border-strong)"/><rect x="101" y="23" width="58" height="30" rx="7" fill="var(--accent-soft)" stroke={identity.color}/><rect x="181" y="23" width="57" height="30" rx="7" fill="var(--bg-surface)" stroke="var(--border-strong)"/><rect x="265" y="23" width="47" height="30" rx="7" fill="var(--bg-surface)" stroke="var(--border-strong)"/><text x="34" y="42" textAnchor="middle" fill="var(--text-secondary)" fontSize="8">Input</text><text x="130" y="37" textAnchor="middle" fill="var(--text-primary)" fontSize="8">State</text><text x="130" y="47" textAnchor="middle" fill="var(--text-secondary)" fontSize="7">Router</text><text x="209" y="42" textAnchor="middle" fill="var(--text-secondary)" fontSize="8">Node</text><text x="288" y="42" textAnchor="middle" fill="var(--text-secondary)" fontSize="8">Output</text><text x="162" y="76" textAnchor="middle" fill="var(--text-muted)" fontSize="7">conditional edge + bounded loop</text></svg>
      : kind === "canvas" ? <div className="mx-auto max-w-[230px] rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] p-2"><div className="grid grid-cols-[1fr_12px_1fr] items-center gap-1.5"><MiniNode label="Start" /><MiniConnector color={identity.color} /><MiniNode label="Knowledge" /><span/><span className="mx-auto h-2 w-px" style={{ backgroundColor: identity.color }}/><span/><MiniNode label="LLM" /><MiniConnector color={identity.color} /><MiniNode label="Answer" /></div></div>
      : <div className="flex items-center justify-center gap-1.5"><MiniNode label="Input" /><MiniConnector color={identity.color} /><MiniNode label="{itemName.length > 13 ? `${itemName.slice(0, 12)}…` : itemName}" accent={identity.color} /><MiniConnector color={identity.color} /><MiniNode label="Output" /></div>}
  </div>;
}

function MiniNode({ label, accent }: { label: string; accent?: string }) {
  return <span className="max-w-[90px] truncate rounded border px-2 py-1.5 text-[8px] text-[var(--text-secondary)]" style={{ borderColor: accent ? `${accent}88` : "var(--border-default)", backgroundColor: accent ? `color-mix(in srgb, ${accent} 12%, var(--bg-surface))` : "var(--bg-surface)" }}>{label}</span>;
}

function MiniConnector({ color }: { color: string }) {
  return <span className="h-px w-4 shrink-0" style={{ backgroundColor: color }} aria-hidden="true" />;
}

function CardFact({ label, text, warning = false }: { label: string; text: string; warning?: boolean }) {
  return <div className={`min-w-0 rounded border px-2.5 py-2 ${warning ? "border-[var(--warning)]/20 bg-[var(--warning-soft)]" : "border-[var(--border-default)] bg-[var(--bg-canvas)]"}`}><div className={`text-[8px] font-semibold uppercase tracking-wide ${warning ? "text-[var(--warning)]" : "text-[var(--text-muted)]"}`}>{label}</div><p className="mt-1 text-[9px] leading-4 text-[var(--text-secondary)]">{text}</p></div>;
}

function DecisionButton({ active, onClick, label, value }: { active: boolean; onClick: () => void; label: string; value: "yes" | "no" }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`inline-flex min-h-9 items-center gap-1.5 rounded border px-3 text-[11px] font-medium transition-colors ${active ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]" : "border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"}`}>
      {active && <Check className="h-3 w-3" />}{label}<span className="font-mono text-[9px] opacity-70">{value === "yes" ? "Y" : "N"}</span>
    </button>
  );
}

function InlineLoading({ label }: { label: string }) {
  return <div className="flex items-center gap-2 py-7 text-[11px] text-[var(--text-muted)]"><span className="h-3 w-3 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />{label}</div>;
}

function EmptyRelated({ label }: { label: string }) {
  return <div className="mt-3 rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-5 text-[11px] leading-6 text-[var(--text-muted)]">{label}</div>;
}

function TopicPager({ direction, comparison }: { direction: "previous" | "next"; comparison: ComparisonRecord }) {
  const previous = direction === "previous";
  return (
    <Link href={`/compare/${encodeURIComponent(comparison.slug)}`} className={`group flex min-w-0 items-center gap-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 transition-colors hover:border-[var(--accent)] ${previous ? "justify-start" : "justify-end text-right"}`}>
      {previous && <ArrowLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent-text)]" />}
      <div className="min-w-0"><div className="text-[9px] text-[var(--text-muted)]">{previous ? "上一个专题" : "下一个专题"}</div><div className="mt-1 truncate text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{comparison.title}</div></div>
      {!previous && <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent-text)]" />}
    </Link>
  );
}

function chunkValues<T>(values: readonly T[], maxSize: number): T[][] {
  const batches: T[][] = [];
  let currentBatch: T[] = [];
  for (const value of values) {
    if (currentBatch.length === maxSize) {
      batches.push(currentBatch);
      currentBatch = [];
    }
    currentBatch.push(value);
  }
  if (currentBatch.length > 0) batches.push(currentBatch);
  return batches;
}

function relationLabel(type: string): string {
  const labels: Record<string, string> = {
    prerequisite: "前置知识",
    next: "后续学习",
    component: "组成模块",
    evolution: "技术演进",
    alternative: "替代方案",
    comparison: "对照关系",
    framework: "框架实现",
    application: "应用场景",
    dependency: "知识图谱依赖记录",
  };
  return labels[type] ?? type;
}

function getNodeGraphRelations(
  node: KnowledgeLinkCandidate,
  knowledge: KnowledgeLinkCandidate[],
  relations: KnowledgeRelationCandidate[],
): { relation: KnowledgeRelationCandidate; otherNode: KnowledgeLinkCandidate; direction: "→" | "←" }[] {
  if (typeof node.id !== "number") return [];
  return relations.flatMap((relation) => {
    const isSource = relation.sourceNodeId === node.id;
    const isTarget = relation.targetNodeId === node.id;
    if (!isSource && !isTarget) return [];
    const otherId = isSource ? relation.targetNodeId : relation.sourceNodeId;
    const otherNode = knowledge.find((candidate) => candidate.id === otherId);
    return otherNode ? [{ relation, otherNode, direction: isSource ? "→" as const : "←" as const }] : [];
  }).sort((a, b) => a.relation.relationType.localeCompare(b.relation.relationType));
}

function getNodeEvidence(
  evidence: KnowledgeEvidenceItem[],
  nodeSlug: string,
): { source: KnowledgeEvidenceItem; url: string }[] {
  return evidence
    .filter((source) => source.nodeSlug === nodeSlug)
    .flatMap((source) => {
      try {
        const url = new URL(source.url);
        return url.protocol === "https:" || url.protocol === "http:" ? [{ source, url: url.toString() }] : [];
      } catch {
        return [];
      }
    });
}
