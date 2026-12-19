"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownRight,
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  ChevronDown,
  Clock3,
  Compass,
  Cpu,
  Database,
  ExternalLink,
  FlaskConical,
  FolderKanban,
  GraduationCap,
  Layers3,
  LockKeyhole,
  Network,
  Play,
  Search,
  Sparkles,
  Target,
  Workflow,
  Zap,
  SlidersHorizontal,
  BrainCircuit,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { useApp } from "@/components/providers";
import { LabPreview } from "@/components/home/lab-previews";
import { DIFFICULTY_META, formatRelativeDate, getDomainColor, MASTERY_META, RELATION_META } from "@/lib/utils";

interface DomainSampleNode {
  slug: string;
  title: string;
  tags: string[];
}

interface DomainItem {
  id: number;
  slug: string;
  code: string;
  name: string;
  enName: string;
  description: string;
  color: string;
  nodeCount: number;
  learnedCount: number;
  tags: string[];
  sampleNodes: DomainSampleNode[];
}

interface ExperimentItem {
  slug: string;
  name: string;
  category: string;
  description: string;
}

interface HotTopicItem {
  slug: string;
  title: string;
  enTitle: string;
  summary: string;
  difficulty: string;
  estimatedMinutes: number;
  domainName: string;
  domainSlug: string;
  hasLab: boolean;
  viewCount: number;
  tags: string[];
}

interface DashboardData {
  isDemoPreview: boolean;
  userDisplayName: string | null;
  targetRole: string | null;
  counts: {
    domains: number;
    nodes: number;
    relations: number;
    comparisons: number;
    projects: number;
    codeTemplates: number;
    learningPaths: number;
    experimentRuns: number;
    labs: number;
  };
  progress: {
    learnedTotal: number;
    masteredTotal: number;
    totalNodes: number;
    completionPct: number;
    recentMinutes: number;
  };
  domainPanorama: DomainItem[];
  radar: { subject: string; score: number | null; fullMark: number; assessmentCount: number }[];
  dueReviews: { slug: string; title: string; domainName: string; levelLabel: string; nextReviewAt: string }[];
  recentLearning: { slug: string; title: string; domainName: string; action: string; progressPercent: number; updatedAt: string }[];
  hotTopics: HotTopicItem[];
  experiments: ExperimentItem[];
}

interface GraphNodeItem {
  id: number;
  domainId: number;
  slug: string;
  title: string;
  domainSlug: string;
  domainName: string;
  isCore: boolean;
}

interface GraphDomainItem {
  id: number;
  slug: string;
  name: string;
  sortOrder: number;
}

interface GraphRelationItem {
  id: number;
  sourceNodeId: number;
  targetNodeId: number;
  relationType: string;
  description: string;
  weight: number;
}

interface GraphData {
  domains: GraphDomainItem[];
  nodes: GraphNodeItem[];
  relations: GraphRelationItem[];
}

interface ProjectItem {
  id: number;
  slug: string;
  code: string;
  title: string;
  industry: string;
  difficulty: string;
  estimatedHours: number;
  summary: string;
  stackJson: string[];
}

interface PathNodeItem {
  nodeId: number;
  slug: string;
  title: string;
  enTitle: string;
  difficulty: string;
  estimatedMinutes: number;
  hasLab: boolean;
  labRoute: string | null;
  domainName: string;
  masteryLevel: string;
  quizPassed: boolean;
  labCompleted: boolean;
}

interface PathStageItem {
  stageName: string;
  stageOrder: number;
  nodes: PathNodeItem[];
}

interface LearningPathItem {
  id: number;
  slug: string;
  title: string;
  targetRole: string;
  difficulty: string;
  estimatedHours: number;
  description: string;
  outcomesJson: string[];
  totalNodes: number;
  doneNodes: number;
  progressPct: number;
  stages: PathStageItem[];
}

const HOME_LAB_ORDER = ["transformer", "vector", "rag", "workflow", "finetune", "inference"] as const;
const HOME_LAB_ICONS: Record<string, LucideIcon> = {
  transformer: Cpu,
  vector: Compass,
  rag: Database,
  workflow: Workflow,
  finetune: SlidersHorizontal,
  inference: Zap,
};

const ACTION_LABELS: Record<string, string> = {
  read: "阅读",
  lab: "实验",
  quiz: "测验",
  note: "笔记",
};

function SectionHeading({
  index,
  eyebrow,
  title,
  description,
  actionHref,
  actionLabel,
}: {
  index: string;
  eyebrow: string;
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-3xl">
        <div className="flex items-center gap-2 font-mono text-[10px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">
          <span className="text-[var(--accent-text)]">{index}</span>
          <span aria-hidden="true" className="h-px w-5 bg-[var(--border-strong)]" />
          <span>{eyebrow}</span>
        </div>
        <h2 className="mt-2 text-xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-2xl">{title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">{description}</p>
      </div>
      {actionHref && actionLabel && (
        <Link href={actionHref} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent-soft)]">
          {actionLabel}<ArrowRight className="h-3.5 w-3.5" />
        </Link>
      )}
    </div>
  );
}

function CountCard({ label, value, suffix }: { label: string; value: number | null | undefined; suffix: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]/80 px-3 py-3 sm:px-4">
      <div className="truncate font-mono text-[10px] tracking-wide text-[var(--text-muted)]">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5">
        <span className="font-mono text-xl font-semibold tabular-nums text-[var(--text-primary)] sm:text-2xl">{value === null || value === undefined ? "—" : value.toLocaleString("zh-CN")}</span>
        <span className="text-[10px] text-[var(--text-muted)]">{suffix}</span>
      </div>
    </div>
  );
}

function rankNode(node: GraphNodeItem, degree: Map<number, number>) {
  return (node.isCore ? 100 : 0) + (degree.get(node.id) ?? 0) * 4;
}

function layoutNetwork(graph: GraphData | null) {
  if (!graph || graph.nodes.length === 0) return { nodes: [] as (GraphNodeItem & { x: number; y: number; degree: number })[], links: [] as GraphRelationItem[] };
  const width = 700;
  const height = 360;
  const degree = new Map<number, number>();
  for (const relation of graph.relations) {
    degree.set(relation.sourceNodeId, (degree.get(relation.sourceNodeId) ?? 0) + 1);
    degree.set(relation.targetNodeId, (degree.get(relation.targetNodeId) ?? 0) + 1);
  }

  const selected = new Map<number, GraphNodeItem>();
  // Seed the overview with at least one real knowledge node from each data domain.
  for (const domain of graph.domains) {
    const representative = graph.nodes
      .filter((node) => node.domainId === domain.id)
      .sort((a, b) => rankNode(b, degree) - rankNode(a, degree))[0];
    if (representative) selected.set(representative.id, representative);
  }
  graph.nodes
    .slice()
    .sort((a, b) => rankNode(b, degree) - rankNode(a, degree))
    .forEach((node) => {
      if (selected.size < 34) selected.set(node.id, node);
    });

  const chosen = Array.from(selected.values()).slice(0, 34);
  const nodeIds = new Set(chosen.map((node) => node.id));
  const links = graph.relations.filter((relation) => nodeIds.has(relation.sourceNodeId) && nodeIds.has(relation.targetNodeId));
  const domainIndex = new Map(graph.domains.slice().sort((a, b) => a.sortOrder - b.sortOrder).map((domain, index) => [domain.id, index]));
  const domainCount = Math.max(1, graph.domains.length);
  const domainCounts = new Map<number, number>();
  const positions = chosen.map((node) => {
    const groupIndex = domainIndex.get(node.domainId) ?? 0;
    const angle = (groupIndex / domainCount) * Math.PI * 2 - Math.PI / 2;
    const centerX = width / 2 + Math.cos(angle) * 206;
    const centerY = height / 2 + Math.sin(angle) * 102;
    const withinDomain = domainCounts.get(node.domainId) ?? 0;
    domainCounts.set(node.domainId, withinDomain + 1);
    const jitterAngle = ((node.id * 137.5) % 360) * (Math.PI / 180);
    const radius = withinDomain === 0 ? 0 : 19 + ((withinDomain - 1) % 3) * 13;
    return {
      node,
      degree: degree.get(node.id) ?? 0,
      anchorX: centerX,
      anchorY: centerY,
      x: centerX + Math.cos(jitterAngle) * radius,
      y: centerY + Math.sin(jitterAngle) * radius,
      vx: 0,
      vy: 0,
    };
  });
  const positionById = new Map(positions.map((position) => [position.node.id, position]));

  // A small deterministic force relaxation separates labels while preserving actual database edges.
  for (let iteration = 0; iteration < 42; iteration++) {
    const fx = new Array(positions.length).fill(0) as number[];
    const fy = new Array(positions.length).fill(0) as number[];
    for (let i = 0; i < positions.length; i++) {
      for (let j = i + 1; j < positions.length; j++) {
        const a = positions[i];
        const b = positions[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        if (distance < 64) {
          const strength = (64 - distance) * 0.018;
          const pushX = (dx / distance) * strength;
          const pushY = (dy / distance) * strength;
          fx[i] -= pushX;
          fy[i] -= pushY;
          fx[j] += pushX;
          fy[j] += pushY;
        }
      }
      const item = positions[i];
      fx[i] += (item.anchorX - item.x) * 0.012;
      fy[i] += (item.anchorY - item.y) * 0.012;
      fx[i] += (width / 2 - item.x) * 0.0015;
      fy[i] += (height / 2 - item.y) * 0.0015;
    }
    for (const relation of links) {
      const a = positionById.get(relation.sourceNodeId);
      const b = positionById.get(relation.targetNodeId);
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const strength = (distance - 73) * 0.0009 * Math.max(0.5, Math.min(2, relation.weight || 1));
      const pullX = (dx / distance) * strength;
      const pullY = (dy / distance) * strength;
      const ai = positions.indexOf(a);
      const bi = positions.indexOf(b);
      fx[ai] += pullX;
      fy[ai] += pullY;
      fx[bi] -= pullX;
      fy[bi] -= pullY;
    }
    positions.forEach((position, index) => {
      position.vx = (position.vx + fx[index]) * 0.78;
      position.vy = (position.vy + fy[index]) * 0.78;
      position.x = Math.max(22, Math.min(width - 22, position.x + position.vx));
      position.y = Math.max(22, Math.min(height - 22, position.y + position.vy));
    });
  }

  return {
    nodes: positions.map(({ node, x, y, degree: nodeDegree }) => ({ ...node, x, y, degree: nodeDegree })),
    links,
  };
}

function KnowledgeNetwork({ graph, isLoading }: { graph: GraphData | null; isLoading: boolean }) {
  const layout = useMemo(() => layoutNetwork(graph), [graph]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout.nodes]);
  const labels = useMemo(
    () => new Set(layout.nodes.slice().sort((a, b) => b.degree - a.degree).slice(0, 12).map((node) => node.id)),
    [layout.nodes]
  );
  const relationTypes = Array.from(new Set(layout.links.map((link) => link.relationType))).slice(0, 4);

  if (isLoading && !graph) {
    return <div className="nx-home-grid flex aspect-[1.9] items-center justify-center rounded-lg border border-[var(--border-default)] text-xs text-[var(--text-muted)]">正在读取知识节点与关系…</div>;
  }
  if (!graph || layout.nodes.length === 0) {
    return <div className="flex aspect-[1.9] items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] px-4 text-center text-xs text-[var(--text-muted)]">知识网络暂不可用，请稍后重试或打开知识图谱。</div>;
  }

  return (
    <div className="nx-home-grid overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]/55">
      <svg viewBox="0 0 700 360" role="img" aria-label={`知识网络预览，展示 ${layout.nodes.length} 个真实知识节点与 ${layout.links.length} 条真实关系`} className="block h-auto w-full">
        {layout.links.map((link) => {
          const source = nodeById.get(link.sourceNodeId);
          const target = nodeById.get(link.targetNodeId);
          if (!source || !target) return null;
          const meta = RELATION_META[link.relationType];
          return (
            <line
              key={link.id}
              x1={source.x}
              y1={source.y}
              x2={target.x}
              y2={target.y}
              stroke={meta?.color ?? "var(--border-strong)"}
              strokeWidth={link.weight > 1 ? 1.45 : 1}
              strokeDasharray={meta?.dashed ? "4 4" : undefined}
              opacity="0.48"
            >
              <title>{`${source.title} → ${target.title} · ${meta?.label ?? link.relationType}${link.description ? `：${link.description}` : ""}`}</title>
            </line>
          );
        })}
        {layout.nodes.map((node) => (
          <a key={node.id} href={`/knowledge/${node.slug}`} aria-label={`打开知识点：${node.title}`}>
            <g className="cursor-pointer">
              <circle cx={node.x} cy={node.y} r={node.isCore ? 7 : 5.2} fill="var(--bg-surface)" stroke={getDomainColor(node.domainSlug)} strokeWidth={node.isCore ? 2.2 : 1.5} />
              <circle cx={node.x} cy={node.y} r={node.isCore ? 2.4 : 1.7} fill={getDomainColor(node.domainSlug)} />
              {labels.has(node.id) && (
                <text x={node.x} y={node.y - 11} textAnchor="middle" className="fill-[var(--text-secondary)]" fontSize="9" fontWeight="550">
                  {node.title.length > 9 ? `${node.title.slice(0, 8)}…` : node.title}
                </text>
              )}
              <title>{`${node.title} · ${node.domainName} · ${node.degree} 条关联`}</title>
            </g>
          </a>
        ))}
      </svg>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[var(--border-default)] bg-[var(--bg-surface)]/70 px-3 py-2">
        {relationTypes.map((type) => (
          <span key={type} className="inline-flex items-center gap-1 text-[9px] text-[var(--text-muted)]">
            <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: RELATION_META[type]?.color ?? "var(--border-strong)" }} />
            {RELATION_META[type]?.label ?? type}
          </span>
        ))}
        <span className="ml-auto text-[9px] text-[var(--text-muted)]">连线均来自已发布知识关系</span>
      </div>
    </div>
  );
}

function HomePage() {
  const { setSearchOpen, setAuthOpen, setAssistantContext, user, authLoading } = useApp();
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [paths, setPaths] = useState<LearningPathItem[]>([]);
  const [loadedUserKey, setLoadedUserKey] = useState("pending");
  const [selectedPathSlug, setSelectedPathSlug] = useState("");
  const [expandedStages, setExpandedStages] = useState<Record<string, boolean>>({});
  const currentUserKey = user ? `user:${user.id}` : "guest";
  const contentLoading = authLoading || loadedUserKey !== currentUserKey;
  const homeData = loadedUserKey === currentUserKey ? dashboard : null;

  useEffect(() => {
    setAssistantContext({ type: "global", title: "AI Nexus · AI 技术知识与工程实践" });
  }, [setAssistantContext]);

  useEffect(() => {
    if (authLoading) return;
    const controller = new AbortController();

    const loadJson = async <T,>(url: string): Promise<T | null> => {
      try {
        const response = await fetch(url, { cache: "no-store", signal: controller.signal });
        return response.ok ? (await response.json() as T) : null;
      } catch {
        return null;
      }
    };

    void Promise.all([
      loadJson<DashboardData>("/api/dashboard?personalOnly=1"),
      loadJson<GraphData>("/api/graph"),
      loadJson<{ projects?: ProjectItem[] }>("/api/projects"),
      loadJson<{ paths?: LearningPathItem[] }>("/api/paths"),
    ]).then(([dashboardResponse, graphResponse, projectsResponse, pathsResponse]) => {
      if (controller.signal.aborted) return;
      setDashboard(dashboardResponse);
      setGraph(graphResponse);
      setProjects(Array.isArray(projectsResponse?.projects) ? projectsResponse.projects : []);
      setPaths(Array.isArray(pathsResponse?.paths) ? pathsResponse.paths : []);
      setLoadedUserKey(user ? `user:${user.id}` : "guest");
    });

    return () => controller.abort();
  }, [authLoading, user]);

  const homeLabs = useMemo(() => {
    const activeExperiments = homeData?.experiments ?? [];
    return HOME_LAB_ORDER
      .map((slug) => activeExperiments.find((experiment) => experiment.slug === slug))
      .filter((experiment): experiment is ExperimentItem => Boolean(experiment));
  }, [homeData?.experiments]);
  const roleMatch = user && homeData?.targetRole
    ? paths.find((path) => path.targetRole === homeData.targetRole)
    : undefined;
  const activePath = paths.find((path) => path.slug === selectedPathSlug) ?? roleMatch ?? paths[0] ?? null;
  const totalAssessmentCount = homeData?.radar.reduce((sum, item) => sum + item.assessmentCount, 0) ?? 0;
  const continueLearning = homeData?.recentLearning[0] ?? null;

  return (
    <div className="nx-home min-w-0 overflow-x-clip bg-[var(--bg-region)]">
      {/* 00 · Brand, discovery, and real knowledge graph */}
      <section id="home-hero" className="nx-home-hero border-b border-[var(--border-default)]">
        <div className="mx-auto grid max-w-[1480px] items-center gap-8 px-4 py-9 sm:px-6 sm:py-12 lg:grid-cols-12 lg:gap-9 lg:px-8 lg:py-14">
          <div className="min-w-0 lg:col-span-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)]/75 px-3 py-1.5 font-mono text-[10px] font-semibold tracking-[0.13em] text-[var(--text-secondary)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />AI NEXUS <span className="text-[var(--text-muted)]">/ KNOWLEDGE WORKSPACE</span>
            </div>
            <h1 className="mt-6 max-w-[650px] text-[clamp(2.55rem,5vw,4.55rem)] font-semibold leading-[1.08] tracking-[-0.045em] text-[var(--text-primary)]">
              把 AI 技术，<br />
              <span className="text-[var(--accent-text)]">学成系统能力。</span>
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-7 text-[var(--text-secondary)] sm:text-base">
              从底层原理、知识关系到交互实验与企业项目，把每个概念放回真实工程上下文。
            </p>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="打开全局知识搜索"
              className="group mt-7 flex w-full max-w-[650px] min-w-0 items-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-3.5 text-left shadow-[var(--shadow-card-value)] transition-colors hover:border-[var(--accent)]"
            >
              <Search className="h-4 w-4 shrink-0 text-[var(--accent)]" />
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-muted)]">搜索知识点、技术缩写、专题或项目…</span>
              <kbd className="hidden shrink-0 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 font-mono text-[10px] text-[var(--text-muted)] sm:inline">⌘ K</kbd>
              <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-text)]" />
            </button>

            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link href="/knowledge" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-text)] hover:underline">
                浏览知识库<ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link href="/paths" className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]">
                <Compass className="h-3.5 w-3.5" />选择职业路线
              </Link>
              <button type="button" onClick={() => setSearchOpen(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--accent-text)]">
                <Bot className="h-3.5 w-3.5" />用搜索发现答案
              </button>
            </div>

            <div className="mt-8 grid max-w-[650px] grid-cols-3 gap-2 sm:gap-3">
              <CountCard label="KNOWLEDGE AREAS" value={homeData?.counts.domains} suffix="个领域" />
              <CountCard label="PUBLISHED NODES" value={homeData?.counts.nodes} suffix="个知识点" />
              <CountCard label="REAL RELATIONS" value={graph?.relations.length ?? homeData?.counts.relations} suffix="条关系" />
            </div>
          </div>

          <div className="min-w-0 lg:col-span-7">
            <div className="nx-home-card overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
              <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-3 pt-4 sm:px-5 sm:pt-5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono text-[9px] font-semibold tracking-[0.16em] text-[var(--text-muted)]">
                    <Network className="h-3.5 w-3.5 text-[var(--accent)]" /> KNOWLEDGE NETWORK
                  </div>
                  <h2 className="mt-1.5 text-sm font-semibold text-[var(--text-primary)] sm:text-base">概念之间，真实相连</h2>
                </div>
                <Link href="/graph" className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
                  打开知识图谱<ExternalLink className="h-3 w-3" />
                </Link>
              </div>
              <div className="px-3 pb-3 sm:px-4">
                <KnowledgeNetwork graph={graph} isLoading={contentLoading} />
              </div>
              <div className="grid grid-cols-3 divide-x divide-[var(--border-default)] border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/55">
                <div className="px-3 py-3 text-center sm:py-3.5">
                  <div className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">{graph?.nodes.length ?? "—"}</div>
                  <div className="mt-0.5 text-[9px] text-[var(--text-muted)]">已发布节点</div>
                </div>
                <div className="px-3 py-3 text-center sm:py-3.5">
                  <div className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">{graph?.relations.length ?? "—"}</div>
                  <div className="mt-0.5 text-[9px] text-[var(--text-muted)]">节点关系</div>
                </div>
                <div className="px-3 py-3 text-center sm:py-3.5">
                  <div className="font-mono text-base font-semibold tabular-nums text-[var(--text-primary)]">{graph?.domains.length ?? "—"}</div>
                  <div className="mt-0.5 text-[9px] text-[var(--text-muted)]">技术领域</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 01 · Personal learning overview */}
      <section id="learning-overview" className="nx-home-section border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="01"
            eyebrow="YOUR LEARNING DESK"
            title="学习进度，回到你自己的账户"
            description="已登录时读取你的学习记录、掌握状态与复习提醒；访客不会看到演示账户或他人的个人数据。"
            actionHref={user ? "/profile" : undefined}
            actionLabel={user ? "个人学习中心" : undefined}
          />

          {authLoading || contentLoading ? (
            <div className="grid gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-5 sm:grid-cols-3">
              {Array.from({ length: 3 }, (_, index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-[var(--bg-subtle)]" />)}
            </div>
          ) : !user ? (
            <div className="grid gap-6 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-5 sm:p-7 lg:grid-cols-[minmax(0,1.1fr)_minmax(280px,.9fr)] lg:items-center">
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[10px] font-medium text-[var(--text-muted)]">
                  <LockKeyhole className="h-3 w-3" />访客空状态
                </span>
                <h3 className="mt-3 text-lg font-semibold tracking-tight text-[var(--text-primary)]">你的学习轨迹尚未建立</h3>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
                  登录后，系统才会为你保存阅读进度、实验记录、复习提醒与路线掌握情况。当前首页只呈现公开知识内容，不会填入演示学习者的记录。
                </p>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  <button type="button" onClick={() => setAuthOpen(true)} className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]">
                    登录并保存进度<ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <Link href="/paths" className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]">
                    先浏览学习路线<Compass className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
              <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-1">
                {[
                  { icon: BookOpen, label: "学习记录", detail: "从上次阅读处继续" },
                  { icon: Clock3, label: "复习提醒", detail: "按掌握状态安排复习" },
                  { icon: Target, label: "路线进度", detail: "追踪目标岗位的阶段节点" },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.label} className="flex items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]"><Icon className="h-4 w-4" /></span>
                      <span className="min-w-0"><span className="block text-xs font-semibold text-[var(--text-primary)]">{item.label}</span><span className="mt-0.5 block text-[10px] text-[var(--text-muted)]">{item.detail}</span></span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(330px,.85fr)]">
              <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] font-mono font-semibold tracking-[0.14em] text-[var(--text-muted)]">WELCOME BACK</div>
                    <h3 className="mt-1.5 text-lg font-semibold text-[var(--text-primary)]">{homeData?.userDisplayName ?? user.displayName}</h3>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{homeData?.targetRole ?? user.targetRole ?? "学习者"}</p>
                  </div>
                  {continueLearning && (
                    <Link href={`/knowledge/${continueLearning.slug}`} className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[var(--accent-hover)]">
                      <Play className="h-3.5 w-3.5" />继续学习
                    </Link>
                  )}
                </div>
                <div className="mt-5 border-t border-[var(--border-default)] pt-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-[var(--text-primary)]">最近学习</h4>
                    <Link href="/profile" className="text-[10px] font-medium text-[var(--accent-text)] hover:underline">查看全部</Link>
                  </div>
                  {continueLearning ? (
                    <div className="space-y-2">
                      {homeData?.recentLearning.slice(0, 3).map((record, index) => (
                        <Link key={record.slug} href={`/knowledge/${record.slug}`} className="group flex min-w-0 items-center gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 transition-colors hover:border-[var(--border-strong)]">
                          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md font-mono text-[10px] ${index === 0 ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "bg-[var(--bg-subtle)] text-[var(--text-muted)]"}`}>{String(index + 1).padStart(2, "0")}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{record.title}</span>
                            <span className="mt-0.5 block truncate text-[10px] text-[var(--text-muted)]">{record.domainName} · {ACTION_LABELS[record.action] ?? record.action} · {formatRelativeDate(record.updatedAt)}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">{record.progressPercent}%</span>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-5 text-center">
                      <p className="text-xs font-medium text-[var(--text-primary)]">还没有学习记录</p>
                      <p className="mt-1 text-[10px] text-[var(--text-muted)]">打开一个知识点开始学习，进度会自动记录到你的账户。</p>
                      <Link href="/knowledge" className="mt-3 inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-text)] hover:underline">开始第一篇阅读<ArrowRight className="h-3 w-3" /></Link>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <CountCard label="已建立掌握记录" value={homeData?.progress.learnedTotal} suffix="个知识点" />
                <CountCard label="达到可实现层级" value={homeData?.progress.masteredTotal} suffix="个知识点" />
                <CountCard label="累计学习时长" value={homeData?.progress.recentMinutes} suffix="分钟" />
                <CountCard label="待复习" value={homeData?.dueReviews.length ?? 0} suffix="个知识点" />
                <div className="col-span-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="text-[var(--text-muted)]">已建立掌握记录 / 已发布知识点</span>
                    <span className="font-mono tabular-nums text-[var(--text-secondary)]">{homeData?.progress.learnedTotal ?? 0} / {homeData?.progress.totalNodes ?? 0}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]" role="progressbar" aria-label="已建立掌握记录占比" aria-valuemin={0} aria-valuemax={100} aria-valuenow={homeData?.progress.completionPct ?? 0}>
                    <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${homeData?.progress.completionPct ?? 0}%` }} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 02 · Thirteen live knowledge domains */}
      <section id="knowledge-system" className="nx-home-section border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="02"
            eyebrow="THE KNOWLEDGE SYSTEM"
            title="从基础原理，到生产级 AI 工程"
            description={`技术领域与节点直接来自当前知识库。${homeData ? `现有 ${homeData.counts.domains} 个领域、${homeData.counts.nodes} 个已发布知识点。` : "读取真实发布内容中…"}`}
            actionHref="/knowledge"
            actionLabel="浏览全部知识点"
          />

          {contentLoading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({ length: 8 }, (_, index) => <div key={index} className="h-56 animate-pulse rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]" />)}</div>
          ) : !homeData?.domainPanorama.length ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">知识领域数据暂不可用，请稍后刷新或前往知识库查看。</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {homeData.domainPanorama.map((domain) => {
                const domainColor = getDomainColor(domain.slug);
                return (
                  <article key={domain.id} className="nx-home-card group flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: domainColor }} />
                          <span className="truncate font-mono text-[9px] font-semibold tracking-[0.13em] text-[var(--text-muted)]">{domain.code || domain.slug}</span>
                        </div>
                        <h3 className="mt-2 line-clamp-2 text-sm font-semibold leading-5 text-[var(--text-primary)]">{domain.name}</h3>
                        <p className="mt-1 truncate font-mono text-[9px] uppercase tracking-wide text-[var(--text-muted)]">{domain.enName}</p>
                      </div>
                      <span className="shrink-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs font-semibold tabular-nums text-[var(--text-primary)]">{domain.nodeCount}</span>
                    </div>
                    <p className="mt-3 line-clamp-2 min-h-9 text-[11px] leading-[1.65] text-[var(--text-secondary)]">{domain.description || "该领域的原理、方法与工程实践。"}</p>
                    {domain.tags.length > 0 && (
                      <div className="mt-3 flex min-h-6 flex-wrap gap-1.5">
                        {domain.tags.slice(0, 3).map((tag) => <span key={tag} className="max-w-full truncate rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-1.5 py-1 text-[9px] text-[var(--text-secondary)]">{tag}</span>)}
                      </div>
                    )}
                    <div className="mt-3 space-y-1.5 border-t border-[var(--border-default)] pt-3">
                      {domain.sampleNodes.slice(0, 2).map((node) => (
                        <Link key={node.slug} href={`/knowledge/${node.slug}`} className="group/node flex min-w-0 items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)] hover:text-[var(--accent-text)]">
                          <span className="truncate">{node.title}</span><ArrowRight className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover/node:opacity-100" />
                        </Link>
                      ))}
                      {domain.nodeCount === 0 && <span className="text-[10px] text-[var(--text-muted)]">暂无已发布知识点</span>}
                    </div>
                    {user && (
                      <div className="mt-auto border-t border-[var(--border-default)] pt-3">
                        <div className="flex items-center justify-between gap-2 text-[9px]">
                          <span className="text-[var(--text-muted)]">已建立掌握记录</span>
                          <span className="font-mono tabular-nums text-[var(--text-secondary)]">{domain.learnedCount} / {domain.nodeCount}</span>
                        </div>
                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div className="h-full rounded-full" style={{ width: `${domain.nodeCount ? (domain.learnedCount / domain.nodeCount) * 100 : 0}%`, backgroundColor: domainColor }} />
                        </div>
                      </div>
                    )}
                    <Link href={`/knowledge?domain=${encodeURIComponent(domain.slug)}`} className="mt-3 inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-text)] hover:underline">探索该领域<ArrowRight className="h-3 w-3" /></Link>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 03 · Hot topics from published knowledge */}
      <section id="hot-topics" className="nx-home-section border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="03"
            eyebrow="POPULAR TOPICS"
            title="近期值得深入的技术专题"
            description="根据已发布知识内容的核心标记与实际访问记录排序；卡片标题、摘要、标签及知识链接均来自数据库。"
            actionHref="/interview"
            actionLabel="配套测验与面试训练"
          />
          {contentLoading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-48 animate-pulse rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]" />)}</div>
          ) : !homeData?.hotTopics.length ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--text-muted)]">暂无可展示的已发布专题。</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {homeData.hotTopics.map((topic, index) => {
                const difficulty = DIFFICULTY_META[topic.difficulty] ?? DIFFICULTY_META.intermediate;
                return (
                  <Link key={topic.slug} href={`/knowledge/${topic.slug}`} className="nx-home-card group flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 transition-colors hover:border-[var(--accent)] sm:p-5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[9px] font-semibold tracking-[0.14em] text-[var(--text-muted)]">TOPIC / {String(index + 1).padStart(2, "0")}</span>
                      <span className={`shrink-0 rounded-md px-2 py-1 text-[9px] ${difficulty.bg} ${difficulty.color}`}>{difficulty.label}</span>
                    </div>
                    <div className="mt-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{topic.title}</h3>
                        {topic.enTitle && <p className="mt-1 line-clamp-1 font-mono text-[9px] text-[var(--text-muted)]">{topic.enTitle}</p>}
                      </div>
                      <ArrowUpRightIcon />
                    </div>
                    <p className="mt-3 line-clamp-2 min-h-10 text-[11px] leading-[1.7] text-[var(--text-secondary)]">{topic.summary}</p>
                    <div className="mt-3 flex min-h-5 flex-wrap gap-1.5">
                      {topic.tags.slice(0, 3).map((tag) => <span key={tag} className="max-w-full truncate rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[9px] text-[var(--text-muted)]">{tag}</span>)}
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-[9px] text-[var(--text-muted)]">
                      <span className="truncate">{topic.domainName}</span>
                      <span className="inline-flex shrink-0 items-center gap-2 font-mono tabular-nums"><span>{topic.estimatedMinutes} min</span><span>{topic.viewCount.toLocaleString("zh-CN")} views</span></span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 04 · Six lab cards with calculations from the production educational engines */}
      <section id="interactive-labs" className="nx-home-section border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="04"
            eyebrow="INTERACTIVE LABS"
            title="从公式，到可观察的计算过程"
            description="六个首页实验预览直接调用各实验室共用的计算引擎；进入实验室可继续调整参数、运行与保存自己的记录。"
            actionHref="/labs"
            actionLabel="进入实验室中心"
          />
          {contentLoading ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-[340px] animate-pulse rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]" />)}</div>
          ) : homeLabs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-muted)]">当前没有已启用的首页实验室数据。</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {homeLabs.map((lab, index) => {
                const Icon = HOME_LAB_ICONS[lab.slug] ?? FlaskConical;
                return (
                  <Link key={lab.slug} href={`/labs/${lab.slug}`} className="nx-home-card group flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--accent)] sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--accent)]"><Icon className="h-[18px] w-[18px]" /></span>
                        <div className="min-w-0">
                          <span className="font-mono text-[9px] font-semibold tracking-[0.13em] text-[var(--text-muted)]">LAB / {String(index + 1).padStart(2, "0")} · {lab.category}</span>
                          <h3 className="mt-1 line-clamp-2 text-[13px] font-semibold leading-5 text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{lab.name}</h3>
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-text)]" />
                    </div>
                    <p className="mt-3 line-clamp-2 min-h-9 text-[10px] leading-[1.65] text-[var(--text-secondary)]">{lab.description}</p>
                    <div className="mt-3"><LabPreview slug={lab.slug} /></div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-[10px]">
                      <span className="inline-flex items-center gap-1 text-[var(--text-muted)]"><Sparkles className="h-3 w-3 text-[var(--chart-3)]" />本地教学计算</span>
                      <span className="font-semibold text-[var(--accent-text)]">启动实验室<ArrowRight className="ml-1 inline h-3 w-3" /></span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 05 · Enterprise projects from the projects API */}
      <section id="project-cases" className="nx-home-section border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="05"
            eyebrow="ENTERPRISE PROJECTS"
            title="把技术放进真实业务约束里"
            description="项目卡片直接读取项目库中的行业、方案摘要、技术栈和工作量；打开项目查看规格、任务与验收标准。"
            actionHref="/projects"
            actionLabel="查看全部项目"
          />
          {contentLoading ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-64 animate-pulse rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]" />)}</div>
          ) : projects.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--text-muted)]">项目案例数据暂不可用，打开项目中心查看。</div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {projects.map((project, index) => {
                const difficulty = DIFFICULTY_META[project.difficulty] ?? DIFFICULTY_META.intermediate;
                return (
                  <Link key={project.slug} href={`/projects/${project.slug}`} className="nx-home-card group flex min-w-0 flex-col rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 transition-colors hover:border-[var(--accent)] sm:p-5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex min-w-0 items-center gap-2 font-mono text-[9px] font-semibold tracking-[0.1em] text-[var(--text-muted)]"><FolderKanban className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" /><span className="truncate">{project.code || `CASE ${String(index + 1).padStart(2, "0")}`}</span></span>
                      <span className={`shrink-0 rounded-md px-2 py-1 text-[9px] ${difficulty.bg} ${difficulty.color}`}>{difficulty.label}</span>
                    </div>
                    <h3 className="mt-3 line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">{project.title}</h3>
                    <div className="mt-1 flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]"><span className="h-1 w-1 rounded-full bg-[var(--accent)]" />{project.industry}</div>
                    <p className="mt-3 line-clamp-3 min-h-[54px] text-[11px] leading-[1.7] text-[var(--text-secondary)]">{project.summary}</p>
                    {project.stackJson.length > 0 && (
                      <div className="mt-3 flex min-h-6 flex-wrap gap-1.5">
                        {project.stackJson.slice(0, 4).map((stackItem) => <span key={stackItem} className="max-w-full truncate rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-[9px] text-[var(--text-secondary)]">{stackItem}</span>)}
                        {project.stackJson.length > 4 && <span className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-1 font-mono text-[9px] text-[var(--text-muted)]">+{project.stackJson.length - 4}</span>}
                      </div>
                    )}
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-[10px] text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1"><Clock3 className="h-3 w-3" />約 {project.estimatedHours} 小時</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-[var(--accent-text)]">查看方案<ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" /></span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 06 · Evidence-based capability profile */}
      <section id="learning-profile" className="nx-home-section border-b border-[var(--border-default)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="06"
            eyebrow="CAPABILITY PROFILE"
            title="技术能力画像，以测评证据为准"
            description="雷达维度只聚合账户中已提交的测验与开放题分数；未评估的技术方向保持空白，不用学习完成率代替能力分数。"
            actionHref="/interview"
            actionLabel="开始一次测评"
          />
          <div className="grid gap-4 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(300px,.9fr)] lg:items-center">
            {!user || totalAssessmentCount === 0 ? (
              <div className="flex min-h-[280px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-5 py-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--accent)]">
                  {!user ? <LockKeyhole className="h-5 w-5" /> : <BrainCircuit className="h-5 w-5" />}
                </span>
                <h3 className="mt-4 text-sm font-semibold text-[var(--text-primary)]">{!user ? "访客模式下不展示个人能力数据" : "还没有可用于画像的测评记录"}</h3>
                <p className="mt-1.5 max-w-md text-xs leading-5 text-[var(--text-muted)]">
                  {!user ? "登录并完成测评后，能力图表才会关联到你的账户。" : "完成测验或开放题评估后，系统按真实作答分数更新画像；未测维度仍会标记为未评估。"}
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {!user && <button type="button" onClick={() => setAuthOpen(true)} className="rounded-lg bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]">登录后保存</button>}
                  <Link href="/interview" className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">前往测评训练</Link>
                </div>
              </div>
            ) : (
              <div className="min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 sm:p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">测评得分分布</div>
                  <div className="font-mono text-[10px] text-[var(--text-muted)]">{totalAssessmentCount} 条已提交记录</div>
                </div>
                <div className="h-[285px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={homeData?.radar ?? []} outerRadius="68%">
                      <PolarGrid stroke="var(--chart-grid)" />
                      <PolarAngleAxis dataKey="subject" tick={{ fill: "var(--text-secondary)", fontSize: 10 }} />
                      <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                      <Radar name="测评均分" dataKey="score" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.17} strokeWidth={2} dot={{ r: 3, fill: "var(--accent)" }} />
                      <Tooltip contentStyle={{ backgroundColor: "var(--bg-elevated)", borderColor: "var(--border-strong)", borderRadius: "var(--radius-md)", color: "var(--text-primary)", fontSize: 11 }} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
            <div className="min-w-0">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent-text)]"><Target className="h-4 w-4" /></span>
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">六个能力维度</h3>
                    <p className="mt-1 text-[10px] leading-5 text-[var(--text-muted)]">均值来自测评回答。未覆盖的方向不补零，也不从学习完成率推算。</p>
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {(homeData?.radar ?? []).map((dimension) => (
                    <div key={dimension.subject} className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5">
                      <span className="min-w-0 truncate text-[11px] text-[var(--text-secondary)]">{dimension.subject}</span>
                      <span className="shrink-0 text-right">
                        <span className="block font-mono text-[11px] font-semibold tabular-nums text-[var(--text-primary)]">{dimension.score === null ? "未评估" : `${dimension.score} / 100`}</span>
                        <span className="mt-0.5 block text-[9px] text-[var(--text-muted)]">{dimension.assessmentCount} 条回答</span>
                      </span>
                    </div>
                  ))}
                  {!homeData?.radar.length && <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-4 text-center text-xs text-[var(--text-muted)]">评估维度数据暂不可用。</div>}
                </div>
                <div className="mt-4 flex items-start gap-2 border-t border-[var(--border-default)] pt-3 text-[9px] leading-relaxed text-[var(--text-muted)]">
                  <Check className="mt-0.5 h-3 w-3 shrink-0 text-[var(--success)]" />维度按真实测评作答汇总；每次测评结束后会更新，当前页面不会推断未评估领域。
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 07 · Data-backed, expandable career route */}
      <section id="career-paths" className="nx-home-section border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1480px] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
          <SectionHeading
            index="07"
            eyebrow="CAREER LEARNING ROUTES"
            title="按阶段前进，每一步都能回到知识节点"
            description="路线与阶段取自学习路径数据；展开阶段可阅读实际节点、进入关联实验，并查看你账户内的掌握状态。"
            actionHref="/paths"
            actionLabel="打开完整路线中心"
          />

          {contentLoading ? (
            <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]"><div className="h-[440px] animate-pulse rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]" /><div className="h-[440px] animate-pulse rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]" /></div>
          ) : paths.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] p-8 text-center text-sm text-[var(--text-muted)]">当前没有可展示的职业学习路线。</div>
          ) : (
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(280px,.38fr)_minmax(0,.62fr)]">
              <aside className="min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 sm:p-4">
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <div>
                    <div className="font-mono text-[9px] font-semibold tracking-[0.13em] text-[var(--text-muted)]">PATH LIBRARY</div>
                    <h3 className="mt-1 text-xs font-semibold text-[var(--text-primary)]">选择目标岗位</h3>
                  </div>
                  <span className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 font-mono text-[10px] tabular-nums text-[var(--text-muted)]">{paths.length}</span>
                </div>
                <div className="max-h-[520px] space-y-1.5 overflow-y-auto pr-1">
                  {paths.map((path, index) => {
                    const selected = activePath?.slug === path.slug;
                    return (
                      <button
                        key={path.slug}
                        type="button"
                        onClick={() => setSelectedPathSlug(path.slug)}
                        aria-pressed={selected}
                        className={`w-full rounded-lg border p-3 text-left transition-colors ${selected ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-transparent bg-[var(--bg-surface)] hover:border-[var(--border-default)] hover:bg-[var(--bg-hover)]"}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className={`min-w-0 truncate text-xs font-semibold ${selected ? "text-[var(--accent-text)]" : "text-[var(--text-primary)]"}`}>{path.title}</span>
                          <span className="shrink-0 font-mono text-[9px] text-[var(--text-muted)]">{String(index + 1).padStart(2, "0")}</span>
                        </div>
                        <p className="mt-1 truncate text-[10px] text-[var(--text-muted)]">{path.targetRole}</p>
                        <div className="mt-2 flex items-center justify-between gap-2 text-[9px] text-[var(--text-muted)]">
                          <span>{path.stages.length} 个阶段 · {path.totalNodes} 个节点</span>
                          <span className="font-mono">约 {path.estimatedHours}h</span>
                        </div>
                        {user && (
                          <div className="mt-2 h-1 overflow-hidden rounded-full bg-[var(--bg-canvas)]">
                            <div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${path.progressPct}%` }} />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                {!user && <p className="mt-3 border-t border-[var(--border-default)] pt-3 text-[9px] leading-relaxed text-[var(--text-muted)]">访客可浏览公开路线；登录后才会显示个人掌握状态与进度。</p>}
              </aside>

              {activePath && (
                <div className="min-w-0 space-y-3">
                  <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className={`inline-flex rounded-md px-2 py-1 text-[9px] ${((DIFFICULTY_META[activePath.difficulty] ?? DIFFICULTY_META.intermediate).bg)} ${((DIFFICULTY_META[activePath.difficulty] ?? DIFFICULTY_META.intermediate).color)}`}>{(DIFFICULTY_META[activePath.difficulty] ?? DIFFICULTY_META.intermediate).label}</span>
                        <h3 className="mt-2 text-base font-semibold text-[var(--text-primary)]">{activePath.title}</h3>
                        <p className="mt-1 text-[10px] text-[var(--text-muted)]">{activePath.targetRole} · 约 {activePath.estimatedHours} 小时</p>
                      </div>
                      <Link href={`/paths?slug=${encodeURIComponent(activePath.slug)}`} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]">完整路线<ExternalLink className="h-3 w-3" /></Link>
                    </div>
                    <p className="mt-3 max-w-4xl text-xs leading-6 text-[var(--text-secondary)]">{activePath.description}</p>
                    {activePath.outcomesJson.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {activePath.outcomesJson.slice(0, 3).map((outcome) => <span key={outcome} className="inline-flex max-w-full items-start gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1.5 text-[9px] leading-relaxed text-[var(--text-secondary)]"><Check className="mt-0.5 h-2.5 w-2.5 shrink-0 text-[var(--success)]" />{outcome}</span>)}
                      </div>
                    )}
                    {user ? (
                      <div className="mt-4 flex items-center gap-3 border-t border-[var(--border-default)] pt-3">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-subtle)]"><div className="h-full rounded-full bg-[var(--accent)]" style={{ width: `${activePath.progressPct}%` }} /></div>
                        <span className="shrink-0 font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">{activePath.doneNodes} / {activePath.totalNodes} · {activePath.progressPct}%</span>
                      </div>
                    ) : (
                      <p className="mt-4 border-t border-[var(--border-default)] pt-3 text-[10px] text-[var(--text-muted)]">公开路线节点已显示；登录后可追踪自己的掌握进度。</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    {activePath.stages.map((stage, stageIndex) => {
                      const key = `${activePath.slug}:${stage.stageOrder}`;
                      const expanded = expandedStages[key] ?? stageIndex === 0;
                      return (
                        <section key={key} className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                          <button
                            type="button"
                            onClick={() => setExpandedStages((current) => ({ ...current, [key]: !expanded }))}
                            aria-expanded={expanded}
                            aria-controls={`route-stage-${activePath.slug}-${stage.stageOrder}`}
                            className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[var(--bg-surface)] sm:px-5"
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono text-[9px] text-[var(--accent-text)]">{String(stageIndex + 1).padStart(2, "0")}</span>
                              <span className="min-w-0"><span className="block truncate text-xs font-semibold text-[var(--text-primary)]">{stage.stageName}</span><span className="mt-0.5 block text-[9px] text-[var(--text-muted)]">{stage.nodes.length} 个真实知识节点</span></span>
                            </span>
                            <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform ${expanded ? "rotate-180" : ""}`} />
                          </button>
                          {expanded && (
                            <div id={`route-stage-${activePath.slug}-${stage.stageOrder}`} className="border-t border-[var(--border-default)] px-3 pb-3 sm:px-4">
                              {stage.nodes.map((node, nodeIndex) => {
                                const mastery = MASTERY_META[node.masteryLevel] ?? MASTERY_META.unlearned;
                                const isDone = mastery.rank >= 2;
                                return (
                                  <div key={node.nodeId} className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--border-default)] py-3 last:border-b-0">
                                    <Link href={`/knowledge/${node.slug}`} className="flex min-w-0 flex-1 items-center gap-2.5">
                                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[9px] ${user && isDone ? "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]" : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]"}`}>{user && isDone ? <Check className="h-3 w-3" /> : String(nodeIndex + 1).padStart(2, "0")}</span>
                                      <span className="min-w-0"><span className="block truncate text-[11px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-text)]">{node.title}</span><span className="mt-0.5 block truncate text-[9px] text-[var(--text-muted)]">{node.domainName} · {node.estimatedMinutes} 分钟</span></span>
                                    </Link>
                                    <div className="flex shrink-0 items-center gap-2">
                                      {user && <span className={`rounded px-1.5 py-1 text-[9px] ${mastery.bg} ${mastery.color}`}>{mastery.label}</span>}
                                      {node.hasLab && node.labRoute && <Link href={node.labRoute} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-[9px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"><FlaskConical className="h-3 w-3" />实验</Link>}
                                    </div>
                                  </div>
                                );
                              })}
                              {stage.nodes.length === 0 && <p className="py-4 text-center text-[10px] text-[var(--text-muted)]">此阶段暂未关联知识节点。</p>}
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <footer className="bg-[var(--bg-surface)] py-6">
        <div className="mx-auto flex max-w-[1480px] flex-col gap-3 px-4 text-[10px] text-[var(--text-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <span className="font-medium text-[var(--text-secondary)]">AI Nexus · 人工智能技术知识与工程实践</span>
          <span>实验结果用于原理教学与参数估算，不代表真实模型服务或 GPU 实测性能。</span>
        </div>
      </footer>
    </div>
  );
}

function ArrowUpRightIcon() {
  return <ArrowDownRight className="h-4 w-4 shrink-0 -rotate-45 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-text)]" />;
}

export default HomePage;
