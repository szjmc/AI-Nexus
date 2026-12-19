import { RELATION_META } from "@/lib/utils";

export const GRAPH_LAYOUT_VERSION = 3;

export type GraphLayout = "network" | "hierarchy" | "clusters" | "evolution" | "local";
export type GraphScope = "all" | "explore";
export type GraphLayoutDirection = "LR" | "TB";
export type GraphContentDensity = "overview" | "reading" | "detailed";
export type GraphPresentationMode = "network" | "reading";
export type GraphSemanticZoomLevel = "overview" | "browse" | "read" | "focus";

export const GRAPH_NODE_LAYOUT_SIZE = { width: 224, height: 112 } as const;
export interface GraphNodeLayoutMetrics {
  width: number;
  height: number;
  gapX: number;
  gapY: number;
}

export const GRAPH_NODE_LAYOUT_METRICS: Record<GraphContentDensity, GraphNodeLayoutMetrics> = {
  overview: { width: 120, height: 40, gapX: 8, gapY: 8 },
  reading: { width: 268, height: 170, gapX: 38, gapY: 32 },
  detailed: { width: 316, height: 252, gapX: 48, gapY: 40 },
};

const SEMANTIC_ZOOM_THRESHOLDS = [0.96, 1.32, 1.82] as const;
const SEMANTIC_ZOOM_HYSTERESIS = 0.06;
const SEMANTIC_ZOOM_LEVELS: GraphSemanticZoomLevel[] = ["overview", "browse", "read", "focus"];

/** Hysteresis keeps content changes stable when a user pauses near a zoom boundary. */
export function getSemanticZoomLevel(zoom: number, current: GraphSemanticZoomLevel = "overview"): GraphSemanticZoomLevel {
  const safeZoom = Number.isFinite(zoom) ? zoom : 1;
  let levelIndex = Math.max(0, SEMANTIC_ZOOM_LEVELS.indexOf(current));
  while (levelIndex < SEMANTIC_ZOOM_THRESHOLDS.length && safeZoom >= SEMANTIC_ZOOM_THRESHOLDS[levelIndex] + SEMANTIC_ZOOM_HYSTERESIS) levelIndex++;
  while (levelIndex > 0 && safeZoom < SEMANTIC_ZOOM_THRESHOLDS[levelIndex - 1] - SEMANTIC_ZOOM_HYSTERESIS) levelIndex--;
  return SEMANTIC_ZOOM_LEVELS[levelIndex];
}

export function effectiveSemanticZoomLevel(level: GraphSemanticZoomLevel, density: GraphContentDensity): GraphSemanticZoomLevel {
  const maximum: Record<GraphContentDensity, number> = { overview: 0, reading: 2, detailed: 3 };
  const levelIndex = SEMANTIC_ZOOM_LEVELS.indexOf(level);
  return SEMANTIC_ZOOM_LEVELS[Math.min(Math.max(0, levelIndex), maximum[density])];
}

export function graphNodeCoreSummary(node: GraphNode): string {
  return node.summary || node.coreConcept || node.problemSolved || node.principleMechanism || "";
}

export interface GraphNode {
  id: number;
  domainId: number;
  topicId: number;
  topicDomainId: number | null;
  slug: string;
  title: string;
  enTitle: string;
  aliases: string[];
  tags: string[];
  summary: string;
  coreConcept?: string;
  problemSolved?: string;
  principleMechanism?: string;
  engineeringApplications?: string[];
  difficulty: string;
  estimatedMinutes: number;
  isCore: boolean;
  hasLab: boolean;
  labRoute: string | null;
  domainSlug: string;
  domainName: string;
  domainColor: string;
  domainOrder: number;
  masteryLevel: string;
  masteryScore: number;
  quizPassed: boolean;
  labCompleted: boolean;
  taskCompleted: boolean;
  lastStudiedAt: string | null;
}

export interface GraphRelation {
  id: number;
  sourceNodeId: number;
  targetNodeId: number;
  relationType: string;
  description: string;
  weight: number;
  createdAt: string;
}

export interface GraphDomain {
  id: number;
  slug: string;
  name: string;
  enName?: string;
  code?: string;
  description?: string;
  icon?: string;
  color: string;
  sortOrder: number;
}

export interface GraphPath {
  id: number;
  slug: string;
  title: string;
  nodeIds: number[];
}

export interface GraphPosition {
  x: number;
  y: number;
}

export interface GraphClusterFrame {
  id: number;
  name: string;
  color: string;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeCount: number;
  internalRelationCount: number;
  crossDomainRelationCount: number;
}

export interface GraphDomainPanoramaConnection {
  domainId: number;
  domainName: string;
  domainColor: string;
  relationCount: number;
}

export interface GraphDomainPanoramaRelation {
  relation: GraphRelation;
  source: GraphNode;
  target: GraphNode;
}

export interface GraphDomainPanoramaSummary {
  id: number;
  name: string;
  color: string;
  nodeCount: number;
  nodes: GraphNode[];
  internalRelationCount: number;
  internalRelations: GraphDomainPanoramaRelation[];
  crossDomainRelationCount: number;
  crossDomainRelations: GraphDomainPanoramaRelation[];
  connections: GraphDomainPanoramaConnection[];
}

export interface GraphFilters {
  domainId: number | null;
  difficulty: string;
  mastery: string;
  coreOnly: boolean;
  labOnly: boolean;
  relationTypes: string[];
}

const DIRECTED_RELATIONS = new Set(["prerequisite", "dependency", "next", "evolution", "component", "framework", "application"]);
const MUTUAL_RELATIONS = new Set(["alternative", "comparison"]);
const DEPENDENCY_RELATIONS = new Set(["prerequisite", "dependency", "next"]);

export function matchesGraphNodeFilters(node: GraphNode, filters: GraphFilters): boolean {
  if (filters.domainId !== null && node.domainId !== filters.domainId) return false;
  if (filters.difficulty && node.difficulty !== filters.difficulty) return false;
  if (filters.mastery && node.masteryLevel !== filters.mastery) return false;
  if (filters.coreOnly && !node.isCore) return false;
  if (filters.labOnly && !node.hasLab) return false;
  return true;
}

/** Normalize database IDs at the API/UI boundary; graph logic uses numbers only. */
export function normalizeStableId(value: unknown): number | null {
  const candidate = typeof value === "string" && /^\d+$/.test(value.trim())
    ? Number(value.trim())
    : value;
  return typeof candidate === "number" && Number.isSafeInteger(candidate) && candidate > 0
    ? candidate
    : null;
}

export interface GraphDomainAssignmentIssue {
  code: "unknown-domain" | "missing-topic-domain" | "topic-domain-mismatch";
  nodeId: number;
  nodeSlug: string;
  domainId: number;
  topicDomainId: number | null;
}

/** Check foreign-key-derived domain identity before layout; never match by label or array order. */
export function validateGraphDomainAssignments(
  domains: GraphDomain[],
  nodes: GraphNode[],
): GraphDomainAssignmentIssue[] {
  const knownDomainIds = new Set(domains.map((domain) => domain.id));
  const issues: GraphDomainAssignmentIssue[] = [];
  for (const node of nodes) {
    const code = !knownDomainIds.has(node.domainId)
      ? "unknown-domain"
      : node.topicDomainId === null
        ? "missing-topic-domain"
        : node.topicDomainId !== node.domainId
          ? "topic-domain-mismatch"
          : null;
    if (code) issues.push({ code, nodeId: node.id, nodeSlug: node.slug, domainId: node.domainId, topicDomainId: node.topicDomainId });
  }
  return issues;
}

export interface NormalizedGraphData {
  domains: GraphDomain[];
  nodes: GraphNode[];
  relations: GraphRelation[];
  paths: GraphPath[];
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`图谱 API 数据异常：${label} 不是对象。`);
  return value as Record<string, unknown>;
}

function requireStableId(value: unknown, label: string): number {
  const id = normalizeStableId(value);
  if (id === null) throw new Error(`图谱 API 数据异常：${label} 不是正整数 ID。`);
  return id;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== "string" || !value) throw new Error(`图谱 API 数据异常：${label} 缺失或无效。`);
  return value;
}

/** Normalize numeric IDs once, then reject mismatches instead of dropping graph records. */
export function normalizeKnowledgeGraphResponse(payload: unknown): NormalizedGraphData {
  const response = requireRecord(payload, "响应");
  if (!Array.isArray(response.domains) || !Array.isArray(response.nodes) || !Array.isArray(response.relations) || !Array.isArray(response.paths)) {
    throw new Error("图谱 API 数据异常：domains、nodes、relations、paths 必须为数组。");
  }
  const domains = response.domains.map((value, index) => {
    const domain = requireRecord(value, `domains[${index}]`);
    return { ...domain, id: requireStableId(domain.id, `domains[${index}].id`) } as unknown as GraphDomain;
  });
  const domainIds = new Set<number>();
  for (const domain of domains) {
    if (domainIds.has(domain.id)) throw new Error(`图谱 API 数据异常：领域 ID ${domain.id} 重复。`);
    domainIds.add(domain.id);
  }
  const nodes = response.nodes.map((value, index) => {
    const node = requireRecord(value, `nodes[${index}]`);
    const topicDomainId = node.topicDomainId === null ? null : requireStableId(node.topicDomainId, `nodes[${index}].topicDomainId`);
    return {
      ...node,
      id: requireStableId(node.id, `nodes[${index}].id`),
      domainId: requireStableId(node.domainId, `nodes[${index}].domainId`),
      topicId: requireStableId(node.topicId, `nodes[${index}].topicId`),
      topicDomainId,
      tags: Array.isArray(node.tags) ? node.tags.filter((tag): tag is string => typeof tag === "string") : [],
      coreConcept: typeof node.coreConcept === "string" ? node.coreConcept : "",
      problemSolved: typeof node.problemSolved === "string" ? node.problemSolved : "",
      principleMechanism: typeof node.principleMechanism === "string" ? node.principleMechanism : "",
      engineeringApplications: Array.isArray(node.engineeringApplications)
        ? node.engineeringApplications.filter((application): application is string => typeof application === "string")
        : [],
    } as unknown as GraphNode;
  });
  const nodeIds = new Set<number>();
  const nodeSlugs = new Set<string>();
  for (const node of nodes) {
    if (nodeIds.has(node.id)) throw new Error(`图谱 API 数据异常：节点 ID ${node.id} 重复。`);
    if (nodeSlugs.has(node.slug)) throw new Error(`图谱 API 数据异常：节点 slug ${node.slug} 重复。`);
    nodeIds.add(node.id);
    nodeSlugs.add(node.slug);
  }
  const assignmentIssues = validateGraphDomainAssignments(domains, nodes);
  if (assignmentIssues.length) {
    const examples = assignmentIssues.slice(0, 5).map((issue) => `${issue.nodeSlug}(${issue.code}, domain=${issue.domainId}, topicDomain=${issue.topicDomainId ?? "null"})`);
    throw new Error(`图谱领域归属校验失败：${assignmentIssues.length} 个节点存在无效领域/主题映射。${examples.join("；")}`);
  }
  const domainById = new Map(domains.map((domain) => [domain.id, domain]));
  for (const node of nodes) {
    const domain = domainById.get(node.domainId)!;
    if (node.domainSlug !== domain.slug) {
      throw new Error(`图谱领域映射校验失败：节点 ${node.slug} 的 domainId=${node.domainId} 对应领域 ${domain.slug}，API 却返回 ${node.domainSlug}。`);
    }
  }
  const relations = response.relations.map((value, index) => {
    const relation = requireRecord(value, `relations[${index}]`);
    const relationType = requireString(relation.relationType, `relations[${index}].relationType`);
    if (!Object.prototype.hasOwnProperty.call(RELATION_META, relationType)) {
      throw new Error(`图谱 API 数据异常：关系 ${relation.id ?? index} 使用未知类型 ${relationType}。`);
    }
    return {
      ...relation,
      id: requireStableId(relation.id, `relations[${index}].id`),
      sourceNodeId: requireStableId(relation.sourceNodeId, `relations[${index}].sourceNodeId`),
      targetNodeId: requireStableId(relation.targetNodeId, `relations[${index}].targetNodeId`),
      relationType,
    } as unknown as GraphRelation;
  });
  const relationIds = new Set<number>();
  const relationKeys = new Set<string>();
  for (const relation of relations) {
    if (relationIds.has(relation.id)) throw new Error(`图谱 API 数据异常：关系 ID ${relation.id} 重复。`);
    if (!nodeIds.has(relation.sourceNodeId) || !nodeIds.has(relation.targetNodeId)) {
      throw new Error(`图谱关系端点校验失败：关系 ${relation.id} 指向未返回节点 ${relation.sourceNodeId} → ${relation.targetNodeId}。`);
    }
    const key = `${relation.sourceNodeId}:${relation.targetNodeId}:${relation.relationType}`;
    if (relationKeys.has(key)) throw new Error(`图谱 API 数据异常：重复关系 ${key}。`);
    relationIds.add(relation.id);
    relationKeys.add(key);
  }
  const pathNodeMap = requireRecord(response.pathNodeMap, "pathNodeMap");
  const pathSlugs = new Set<string>();
  for (const value of response.paths) {
    const path = requireRecord(value, "paths[]");
    const slug = requireString(path.slug, "paths[].slug");
    if (pathSlugs.has(slug)) throw new Error(`图谱 API 数据异常：学习路径 slug ${slug} 重复。`);
    pathSlugs.add(slug);
  }
  const unknownPathSlugs = Object.keys(pathNodeMap).filter((slug) => !pathSlugs.has(slug));
  if (unknownPathSlugs.length) throw new Error(`图谱 API 数据异常：pathNodeMap 包含未知路径 ${unknownPathSlugs.join("、")}。`);
  const paths = response.paths.map((value, index) => {
    const path = requireRecord(value, `paths[${index}]`);
    const slug = requireString(path.slug, `paths[${index}].slug`);
    const rawNodeIds = pathNodeMap[slug];
    if (!Array.isArray(rawNodeIds)) throw new Error(`图谱 API 数据异常：路径 ${slug} 缺少节点列表。`);
    const pathNodeIds = rawNodeIds.map((id, nodeIndex) => requireStableId(id, `pathNodeMap.${slug}[${nodeIndex}]`));
    const missingNodeIds = pathNodeIds.filter((id) => !nodeIds.has(id));
    if (missingNodeIds.length) throw new Error(`图谱路径校验失败：路径 ${slug} 指向未返回节点 ${missingNodeIds.join("、")}。`);
    return {
      id: requireStableId(path.id, `paths[${index}].id`),
      slug,
      title: requireString(path.title, `paths[${index}].title`),
      nodeIds: pathNodeIds,
    };
  });
  return { domains, nodes, relations, paths };
}

/**
 * The relation table stores the canonical direction for directional relation types.
 * Only comparison/alternative edges are traversable in both directions.
 */
export function findShortestGraphPath(
  startSlug: string,
  endSlug: string,
  nodes: GraphNode[],
  relations: GraphRelation[],
  relationTypes: Iterable<string>,
  mode: "relations" | "dependencies" = "relations",
): { nodeSlugs: string[]; relationIds: number[] } | null {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const start = nodes.find((node) => node.slug === startSlug);
  const end = nodes.find((node) => node.slug === endSlug);
  if (!start || !end) return null;
  if (start.id === end.id) return { nodeSlugs: [start.slug], relationIds: [] };

  const active = new Set(relationTypes);
  const adjacency = new Map<number, Array<{ id: number; to: number }>>();
  const add = (from: number, to: number, relationId: number) => {
    const list = adjacency.get(from) ?? [];
    list.push({ id: relationId, to });
    adjacency.set(from, list);
  };

  for (const relation of relations) {
    if (!active.has(relation.relationType)) continue;
    if (mode === "dependencies" && !DEPENDENCY_RELATIONS.has(relation.relationType)) continue;
    if (!nodeById.has(relation.sourceNodeId) || !nodeById.has(relation.targetNodeId)) continue;
    // Unknown relation types are not silently assigned a direction or path meaning.
    if (!DIRECTED_RELATIONS.has(relation.relationType) && !MUTUAL_RELATIONS.has(relation.relationType)) continue;
    add(relation.sourceNodeId, relation.targetNodeId, relation.id);
    if (MUTUAL_RELATIONS.has(relation.relationType)) add(relation.targetNodeId, relation.sourceNodeId, relation.id);
  }

  const queue = [start.id];
  const previous = new Map<number, { from: number; relationId: number }>();
  const visited = new Set<number>(queue);
  for (let cursor = 0; cursor < queue.length && !visited.has(end.id); cursor++) {
    const current = queue[cursor];
    for (const edge of adjacency.get(current) ?? []) {
      if (visited.has(edge.to)) continue;
      visited.add(edge.to);
      previous.set(edge.to, { from: current, relationId: edge.id });
      queue.push(edge.to);
      if (edge.to === end.id) break;
    }
  }
  if (!visited.has(end.id)) return null;

  const nodeIds = [end.id];
  const relationIds: number[] = [];
  let cursor = end.id;
  while (cursor !== start.id) {
    const step = previous.get(cursor);
    if (!step) return null;
    relationIds.unshift(step.relationId);
    nodeIds.unshift(step.from);
    cursor = step.from;
  }
  return {
    nodeSlugs: nodeIds.map((id) => nodeById.get(id)!.slug),
    relationIds,
  };
}

export const GRAPH_DOMAIN_SLOT_WIDTH = 860;
const DEFAULT_NODE_LAYOUT_METRICS: GraphNodeLayoutMetrics = { ...GRAPH_NODE_LAYOUT_SIZE, gapX: 40, gapY: 28 };
const DOMAIN_HEADER_OFFSET = 68;
const DOMAIN_PANEL_GAP = 24;
const DOMAIN_ROW_GAP = 48;
const LAYER_RANK_GAP_X = 136;
const LAYER_RANK_GAP_Y = 112;
const COMPONENT_GAP = 36;
const LAYOUT_MARGIN = 64;
const LAYER_CROSS_AXIS_LIMIT = 2400;

type LayoutComponent = {
  id: number;
  members: GraphNode[];
  rank: number;
  predecessors: Set<number>;
  successors: Set<number>;
};

type ComponentBox = { width: number; height: number; columns: number };

function compareGraphNodes(a: GraphNode, b: GraphNode, domainRank: Map<number, number>): number {
  return (domainRank.get(a.domainId) ?? a.domainOrder) - (domainRank.get(b.domainId) ?? b.domainOrder)
    || Number(b.isCore) - Number(a.isCore)
    || a.title.localeCompare(b.title, "zh-CN")
    || a.id - b.id;
}

function groupNodesByDomain(nodes: GraphNode[], domains: GraphDomain[]): Array<[number, GraphNode[]]> {
  const groups = new Map<number, GraphNode[]>();
  for (const node of nodes) {
    const group = groups.get(node.domainId) ?? [];
    group.push(node);
    groups.set(node.domainId, group);
  }
  const domainRank = new Map(domains.map((domain, index) => [domain.id, index]));
  return [...groups.entries()].sort((a, b) =>
    (domainRank.get(a[0]) ?? Number.MAX_SAFE_INTEGER) - (domainRank.get(b[0]) ?? Number.MAX_SAFE_INTEGER)
    || a[0] - b[0],
  );
}

/** Put adjacent, real knowledge nodes close together before packing them into non-overlapping cluster cells. */
function orderDomainNodes(group: GraphNode[], relations: GraphRelation[]): GraphNode[] {
  const byId = new Map(group.map((node) => [node.id, node]));
  const neighbors = new Map(group.map((node) => [node.id, new Set<number>()]));
  const degree = new Map(group.map((node) => [node.id, 0]));
  for (const relation of relations) {
    const source = byId.get(relation.sourceNodeId);
    const target = byId.get(relation.targetNodeId);
    if (!source || !target || source.domainId !== target.domainId) continue;
    neighbors.get(source.id)!.add(target.id);
    neighbors.get(target.id)!.add(source.id);
  }
  for (const [id, connected] of neighbors) degree.set(id, connected.size);
  const preferred = (a: GraphNode, b: GraphNode) =>
    Number(b.isCore) - Number(a.isCore)
    || (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0)
    || a.title.localeCompare(b.title, "zh-CN")
    || a.id - b.id;
  const remaining = new Set(group.map((node) => node.id));
  const ordered: GraphNode[] = [];
  while (remaining.size > 0) {
    const start = [...remaining].map((id) => byId.get(id)!).sort(preferred)[0];
    const queue = [start.id];
    remaining.delete(start.id);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      ordered.push(byId.get(current)!);
      const adjacent = [...(neighbors.get(current) ?? [])]
        .filter((id) => remaining.has(id))
        .map((id) => byId.get(id)!)
        .sort(preferred);
      for (const node of adjacent) {
        if (!remaining.delete(node.id)) continue;
        queue.push(node.id);
      }
    }
  }
  return ordered;
}

function domainNodeColumns(nodeCount: number): number {
  if (nodeCount >= 5) return 3;
  if (nodeCount >= 2) return 2;
  return 1;
}

/**
 * Deterministic, dimension-aware domain packing. Unlike the previous force loop,
 * positions settle in one pass and reserve space for the widest rendered node card.
 */
function clusteredLayout(
  nodes: GraphNode[],
  relations: GraphRelation[],
  domains: GraphDomain[],
  preferredColumns: number,
  metrics: GraphNodeLayoutMetrics,
): Map<number, GraphPosition> {
  const positions = new Map<number, GraphPosition>();
  if (nodes.length === 0) return positions;
  const groups = groupNodesByDomain(nodes, domains);
  const gridColumns = Math.min(groups.length, Math.max(1, preferredColumns));
  const rowCount = Math.ceil(groups.length / gridColumns);
  const nodeStepX = metrics.width + metrics.gapX;
  const nodeStepY = metrics.height + metrics.gapY;
  const largestDomainColumns = domainNodeColumns(Math.max(...groups.map(([, group]) => group.length)));
  const adaptiveSlotWidth = largestDomainColumns * metrics.width + Math.max(0, largestDomainColumns - 1) * metrics.gapX + DOMAIN_PANEL_GAP * 2 + 32;
  const domainSlotWidth = metrics.width === GRAPH_NODE_LAYOUT_SIZE.width && metrics.height === GRAPH_NODE_LAYOUT_SIZE.height
    ? GRAPH_DOMAIN_SLOT_WIDTH
    : Math.max(480, adaptiveSlotWidth);
  let rowY = LAYOUT_MARGIN;
  for (let row = 0; row < rowCount; row++) {
    const rowGroups = groups.slice(row * gridColumns, (row + 1) * gridColumns);
    const rowHeights = rowGroups.map(([, group]) => {
      const columns = domainNodeColumns(group.length);
      const rows = Math.ceil(group.length / columns);
      return DOMAIN_HEADER_OFFSET + Math.max(0, rows - 1) * nodeStepY + metrics.height + 24;
    });
    const rowHeight = Math.max(...rowHeights);
    rowGroups.forEach(([, group], column) => {
      const columns = domainNodeColumns(group.length);
      const panelWidth = columns * metrics.width + Math.max(0, columns - 1) * metrics.gapX + DOMAIN_PANEL_GAP * 2;
      const slotX = LAYOUT_MARGIN + column * domainSlotWidth;
      const panelX = slotX + (domainSlotWidth - panelWidth) / 2;
      const ordered = orderDomainNodes(group, relations);
      ordered.forEach((node, index) => {
        positions.set(node.id, {
          x: panelX + DOMAIN_PANEL_GAP + (index % columns) * nodeStepX,
          y: rowY + DOMAIN_HEADER_OFFSET + Math.floor(index / columns) * nodeStepY,
        });
      });
    });
    rowY += rowHeight + DOMAIN_ROW_GAP;
  }
  return positions;
}

function componentBox(component: LayoutComponent, direction: GraphLayoutDirection, metrics: GraphNodeLayoutMetrics): ComponentBox {
  const count = component.members.length;
  const maxColumns = Math.max(1, Math.floor((LAYER_CROSS_AXIS_LIMIT + metrics.gapX) / (metrics.width + metrics.gapX)));
  const maxRows = Math.max(1, Math.floor((LAYER_CROSS_AXIS_LIMIT + metrics.gapY) / (metrics.height + metrics.gapY)));
  const compactColumns = Math.min(
    count,
    Math.max(Math.ceil(Math.sqrt(count)), Math.ceil(count / maxRows)),
  );
  const columns = direction === "TB"
    ? Math.min(count, maxColumns, Math.max(3, Math.ceil(Math.sqrt(count)), Math.ceil(count / maxRows)))
    : count >= 6 ? compactColumns : 1;
  const rows = Math.ceil(count / columns);
  return {
    columns,
    width: columns * metrics.width + Math.max(0, columns - 1) * metrics.gapX,
    height: rows * metrics.height + Math.max(0, rows - 1) * metrics.gapY,
  };
}

function compareComponents(a: LayoutComponent, b: LayoutComponent, domainRank: Map<number, number>): number {
  const aNode = a.members[0];
  const bNode = b.members[0];
  return compareGraphNodes(aNode, bNode, domainRank) || a.id - b.id;
}

/** Tarjan SCC condensation followed by longest-path ranking on the resulting DAG. */
function stronglyConnectedLayers(
  nodes: GraphNode[],
  relations: GraphRelation[],
  relationTypes: Set<string>,
  domainRank: Map<number, number>,
): LayoutComponent[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const adjacency = new Map(nodes.map((node) => [node.id, new Set<number>()]));
  for (const relation of relations) {
    if (!relationTypes.has(relation.relationType) || !byId.has(relation.sourceNodeId) || !byId.has(relation.targetNodeId)) continue;
    adjacency.get(relation.sourceNodeId)!.add(relation.targetNodeId);
  }
  const orderedIds = [...byId.values()].sort((a, b) => compareGraphNodes(a, b, domainRank)).map((node) => node.id);
  const indexById = new Map<number, number>();
  const lowLinkById = new Map<number, number>();
  const stack: number[] = [];
  const onStack = new Set<number>();
  const components: LayoutComponent[] = [];
  let nextIndex = 0;

  const visit = (id: number) => {
    indexById.set(id, nextIndex);
    lowLinkById.set(id, nextIndex);
    nextIndex++;
    stack.push(id);
    onStack.add(id);
    const adjacent = [...(adjacency.get(id) ?? [])].sort((a, b) => compareGraphNodes(byId.get(a)!, byId.get(b)!, domainRank));
    for (const target of adjacent) {
      if (!indexById.has(target)) {
        visit(target);
        lowLinkById.set(id, Math.min(lowLinkById.get(id)!, lowLinkById.get(target)!));
      } else if (onStack.has(target)) {
        lowLinkById.set(id, Math.min(lowLinkById.get(id)!, indexById.get(target)!));
      }
    }
    if (lowLinkById.get(id) !== indexById.get(id)) return;
    const members: GraphNode[] = [];
    let memberId = -1;
    do {
      memberId = stack.pop()!;
      onStack.delete(memberId);
      members.push(byId.get(memberId)!);
    } while (memberId !== id);
    members.sort((a, b) => compareGraphNodes(a, b, domainRank));
    components.push({ id: components.length, members, rank: 0, predecessors: new Set(), successors: new Set() });
  };

  for (const id of orderedIds) if (!indexById.has(id)) visit(id);

  const componentByNode = new Map<number, number>();
  for (const component of components) for (const node of component.members) componentByNode.set(node.id, component.id);
  const uniqueEdges = new Set<string>();
  const indegree = new Map(components.map((component) => [component.id, 0]));
  for (const relation of relations) {
    if (!relationTypes.has(relation.relationType)) continue;
    const sourceComponent = componentByNode.get(relation.sourceNodeId);
    const targetComponent = componentByNode.get(relation.targetNodeId);
    if (sourceComponent === undefined || targetComponent === undefined || sourceComponent === targetComponent) continue;
    const key = `${sourceComponent}:${targetComponent}`;
    if (uniqueEdges.has(key)) continue;
    uniqueEdges.add(key);
    components[sourceComponent].successors.add(targetComponent);
    components[targetComponent].predecessors.add(sourceComponent);
    indegree.set(targetComponent, (indegree.get(targetComponent) ?? 0) + 1);
  }

  const ready = components.filter((component) => indegree.get(component.id) === 0)
    .sort((a, b) => compareComponents(a, b, domainRank));
  let visitedCount = 0;
  while (ready.length > 0) {
    const current = ready.shift()!;
    visitedCount++;
    const successors = [...current.successors].sort((a, b) => compareComponents(components[a], components[b], domainRank));
    for (const nextId of successors) {
      const next = components[nextId];
      next.rank = Math.max(next.rank, current.rank + 1);
      const nextIndegree = (indegree.get(nextId) ?? 0) - 1;
      indegree.set(nextId, nextIndegree);
      if (nextIndegree === 0) {
        ready.push(next);
        ready.sort((a, b) => compareComponents(a, b, domainRank));
      }
    }
  }
  // A condensed graph is acyclic by construction; retain deterministic output if malformed input slips through.
  if (visitedCount !== components.length) {
    components.sort((a, b) => compareComponents(a, b, domainRank));
    components.forEach((component, index) => { component.rank = index; });
  }
  return components;
}

/** Four stable barycentric sweeps reduce layer crossings without changing edge direction or rank. */
function orderLayerComponents(components: LayoutComponent[], domainRank: Map<number, number>): Map<number, LayoutComponent[]> {
  const maxRank = components.reduce((max, component) => Math.max(max, component.rank), 0);
  const layers = new Map<number, LayoutComponent[]>();
  for (let rank = 0; rank <= maxRank; rank++) layers.set(rank, []);
  for (const component of components) layers.get(component.rank)!.push(component);
  for (const layer of layers.values()) layer.sort((a, b) => compareComponents(a, b, domainRank));
  const positions = new Map<number, number>();
  const updateOrder = (rank: number) => layers.get(rank)!.forEach((component, index) => positions.set(component.id, index));
  for (let rank = 0; rank <= maxRank; rank++) updateOrder(rank);

  for (let pass = 0; pass < 4; pass++) {
    for (let rank = 1; rank <= maxRank; rank++) {
      const layer = layers.get(rank)!;
      layer.sort((a, b) => {
        const aNeighbors = [...a.predecessors].filter((id) => components[id].rank === rank - 1);
        const bNeighbors = [...b.predecessors].filter((id) => components[id].rank === rank - 1);
        const aScore = aNeighbors.length ? aNeighbors.reduce((sum, id) => sum + (positions.get(id) ?? 0), 0) / aNeighbors.length : null;
        const bScore = bNeighbors.length ? bNeighbors.reduce((sum, id) => sum + (positions.get(id) ?? 0), 0) / bNeighbors.length : null;
        if (aScore !== null && bScore !== null && aScore !== bScore) return aScore - bScore;
        if (aScore !== null && bScore === null) return -1;
        if (aScore === null && bScore !== null) return 1;
        return compareComponents(a, b, domainRank);
      });
      updateOrder(rank);
    }
    for (let rank = maxRank - 1; rank >= 0; rank--) {
      const layer = layers.get(rank)!;
      layer.sort((a, b) => {
        const aNeighbors = [...a.successors].filter((id) => components[id].rank === rank + 1);
        const bNeighbors = [...b.successors].filter((id) => components[id].rank === rank + 1);
        const aScore = aNeighbors.length ? aNeighbors.reduce((sum, id) => sum + (positions.get(id) ?? 0), 0) / aNeighbors.length : null;
        const bScore = bNeighbors.length ? bNeighbors.reduce((sum, id) => sum + (positions.get(id) ?? 0), 0) / bNeighbors.length : null;
        if (aScore !== null && bScore !== null && aScore !== bScore) return aScore - bScore;
        if (aScore !== null && bScore === null) return -1;
        if (aScore === null && bScore !== null) return 1;
        return compareComponents(a, b, domainRank);
      });
      updateOrder(rank);
    }
  }
  return layers;
}

function positionsFromLayers(
  components: LayoutComponent[],
  direction: GraphLayoutDirection,
  domainRank: Map<number, number>,
  metrics: GraphNodeLayoutMetrics,
): Map<number, GraphPosition> {
  const positions = new Map<number, GraphPosition>();
  if (components.length === 0) return positions;
  const layers = orderLayerComponents(components, domainRank);
  const maxRank = Math.max(...components.map((component) => component.rank));
  const boxes = new Map(components.map((component) => [component.id, componentBox(component, direction, metrics)]));
  const nodeStepX = metrics.width + metrics.gapX;
  const nodeStepY = metrics.height + metrics.gapY;
  const maxCrossAxisSpan = LAYER_CROSS_AXIS_LIMIT;
  const packLayer = (layer: LayoutComponent[]) => {
    const lanes: Array<{ components: LayoutComponent[]; width: number; height: number }> = [];
    let current: LayoutComponent[] = [];
    let usedCrossAxis = 0;
    const finishLane = () => {
      if (current.length === 0) return;
      const laneBoxes = current.map((component) => boxes.get(component.id)!);
      lanes.push(direction === "LR"
        ? {
            components: current,
            width: Math.max(...laneBoxes.map((box) => box.width)),
            height: laneBoxes.reduce((sum, box, index) => sum + box.height + (index ? COMPONENT_GAP : 0), 0),
          }
        : {
            components: current,
            width: laneBoxes.reduce((sum, box, index) => sum + box.width + (index ? COMPONENT_GAP : 0), 0),
            height: Math.max(...laneBoxes.map((box) => box.height)),
          });
      current = [];
      usedCrossAxis = 0;
    };
    for (const component of layer) {
      const box = boxes.get(component.id)!;
      const crossAxisSize = direction === "LR" ? box.height : box.width;
      const nextSize = usedCrossAxis + (current.length ? COMPONENT_GAP : 0) + crossAxisSize;
      if (current.length > 0 && nextSize > maxCrossAxisSpan) finishLane();
      const nextBox = boxes.get(component.id)!;
      usedCrossAxis += (current.length ? COMPONENT_GAP : 0) + (direction === "LR" ? nextBox.height : nextBox.width);
      current.push(component);
    }
    finishLane();
    return lanes;
  };

  let rankOffset = LAYOUT_MARGIN;
  for (let rank = 0; rank <= maxRank; rank++) {
    const layer = layers.get(rank) ?? [];
    const lanes = packLayer(layer);
    if (direction === "LR") {
      const layerWidth = lanes.reduce((sum, lane, index) => sum + lane.width + (index ? COMPONENT_GAP : 0), 0);
      const layerHeight = Math.max(0, ...lanes.map((lane) => lane.height));
      let laneX = rankOffset;
      for (const lane of lanes) {
        let componentY = LAYOUT_MARGIN + (layerHeight - lane.height) / 2;
        for (const component of lane.components) {
          const box = boxes.get(component.id)!;
          const componentX = laneX + (lane.width - box.width) / 2;
          component.members.forEach((node, index) => {
            const column = index % box.columns;
            const row = Math.floor(index / box.columns);
            positions.set(node.id, { x: componentX + column * nodeStepX, y: componentY + row * nodeStepY });
          });
          componentY += box.height + COMPONENT_GAP;
        }
        laneX += lane.width + COMPONENT_GAP;
      }
      rankOffset += layerWidth + LAYER_RANK_GAP_X;
    } else {
      const layerWidth = Math.max(0, ...lanes.map((lane) => lane.width));
      const layerHeight = lanes.reduce((sum, lane, index) => sum + lane.height + (index ? COMPONENT_GAP : 0), 0);
      let laneY = rankOffset;
      for (const lane of lanes) {
        let componentX = LAYOUT_MARGIN + (layerWidth - lane.width) / 2;
        for (const component of lane.components) {
          const box = boxes.get(component.id)!;
          const componentY = laneY + (lane.height - box.height) / 2;
          component.members.forEach((node, index) => {
            const column = index % box.columns;
            const row = Math.floor(index / box.columns);
            positions.set(node.id, { x: componentX + column * nodeStepX, y: componentY + row * nodeStepY });
          });
          componentX += box.width + COMPONENT_GAP;
        }
        laneY += lane.height + COMPONENT_GAP;
      }
      rankOffset += layerHeight + LAYER_RANK_GAP_Y;
    }
  }
  return positions;
}

function layeredLayout(
  nodes: GraphNode[],
  relations: GraphRelation[],
  relationTypes: Set<string>,
  direction: GraphLayoutDirection,
  domainRank: Map<number, number>,
  metrics: GraphNodeLayoutMetrics,
): Map<number, GraphPosition> {
  const components = stronglyConnectedLayers(nodes, relations, relationTypes, domainRank);
  return positionsFromLayers(components, direction, domainRank, metrics);
}

function localLayout(
  nodes: GraphNode[],
  relations: GraphRelation[],
  selectedSlug: string,
  direction: GraphLayoutDirection,
  domainRank: Map<number, number>,
  metrics: GraphNodeLayoutMetrics,
): Map<number, GraphPosition> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const root = nodes.find((node) => node.slug === selectedSlug) ?? nodes[0];
  if (!root) return new Map();
  const adjacency = new Map(nodes.map((node) => [node.id, new Set<number>()]));
  for (const relation of relations) {
    if (!byId.has(relation.sourceNodeId) || !byId.has(relation.targetNodeId)) continue;
    adjacency.get(relation.sourceNodeId)!.add(relation.targetNodeId);
    adjacency.get(relation.targetNodeId)!.add(relation.sourceNodeId);
  }
  const distances = new Map<number, number>([[root.id, 0]]);
  const queue = [root.id];
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const current = queue[cursor];
    for (const next of adjacency.get(current) ?? []) {
      if (distances.has(next)) continue;
      distances.set(next, distances.get(current)! + 1);
      queue.push(next);
    }
  }
  const maxDistance = Math.max(0, ...distances.values());
  const components: LayoutComponent[] = nodes
    .slice()
    .sort((a, b) => compareGraphNodes(a, b, domainRank))
    .map((node, id) => ({ id, members: [node], rank: distances.get(node.id) ?? maxDistance + 1, predecessors: new Set(), successors: new Set() }));
  const componentByNode = new Map(components.map((component) => [component.members[0].id, component.id]));
  for (const relation of relations) {
    const sourceId = componentByNode.get(relation.sourceNodeId);
    const targetId = componentByNode.get(relation.targetNodeId);
    if (sourceId === undefined || targetId === undefined || sourceId === targetId) continue;
    const source = components[sourceId];
    const target = components[targetId];
    if (source.rank < target.rank) {
      source.successors.add(targetId);
      target.predecessors.add(sourceId);
    } else if (target.rank < source.rank) {
      target.successors.add(sourceId);
      source.predecessors.add(targetId);
    }
  }
  return positionsFromLayers(components, direction, domainRank, metrics);
}

export function computeGraphLayout(
  layout: GraphLayout,
  nodes: GraphNode[],
  relations: GraphRelation[],
  domains: GraphDomain[],
  selectedSlug: string,
  direction: GraphLayoutDirection = "LR",
  metrics: GraphNodeLayoutMetrics = DEFAULT_NODE_LAYOUT_METRICS,
): Map<number, GraphPosition> {
  if (nodes.length === 0) return new Map();
  const domainRank = new Map(domains.map((domain, index) => [domain.id, index]));
  if (layout === "network") {
    const preferredColumns = metrics.width <= GRAPH_NODE_LAYOUT_METRICS.overview.width
      ? Math.min(4, Math.ceil(Math.sqrt(nodes.length * 0.9)))
      : Math.min(3, Math.ceil(Math.sqrt(nodes.length * 0.68)));
    return clusteredLayout(nodes, relations, domains, preferredColumns, metrics);
  }
  if (layout === "clusters") return clusteredLayout(nodes, relations, domains, 4, metrics);
  if (layout === "hierarchy") return layeredLayout(nodes, relations, new Set(["prerequisite", "dependency", "next"]), direction, domainRank, metrics);
  if (layout === "evolution") return layeredLayout(nodes, relations, new Set(["evolution"]), "LR", domainRank, metrics);
  return localLayout(nodes, relations, selectedSlug, direction, domainRank, metrics);
}

export function computeDomainClusterFrames(
  nodes: GraphNode[],
  relations: GraphRelation[],
  domains: GraphDomain[],
  positions: Map<number, GraphPosition>,
  metrics: GraphNodeLayoutMetrics = DEFAULT_NODE_LAYOUT_METRICS,
): GraphClusterFrame[] {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const domainIds = new Set(domains.map((domain) => domain.id));
  const grouped = new Map<number, GraphNode[]>();
  for (const node of nodes) {
    if (!domainIds.has(node.domainId)) throw new Error(`领域边界校验失败：节点 ${node.slug} 使用未知 domainId=${node.domainId}。`);
    const group = grouped.get(node.domainId) ?? [];
    group.push(node);
    grouped.set(node.domainId, group);
  }
  const counts = new Map<number, { internal: number; cross: number }>();
  for (const relation of relations) {
    const source = nodeById.get(relation.sourceNodeId);
    const target = nodeById.get(relation.targetNodeId);
    if (!source || !target) throw new Error(`领域边界校验失败：关系 ${relation.id} 指向未布局节点 ${relation.sourceNodeId} → ${relation.targetNodeId}。`);
    if (source.domainId === target.domainId) {
      const count = counts.get(source.domainId) ?? { internal: 0, cross: 0 };
      count.internal++;
      counts.set(source.domainId, count);
    } else {
      for (const domainId of new Set([source.domainId, target.domainId])) {
        const count = counts.get(domainId) ?? { internal: 0, cross: 0 };
        count.cross++;
        counts.set(domainId, count);
      }
    }
  }
  return domains.flatMap((domain) => {
    const group = grouped.get(domain.id) ?? [];
    if (group.length === 0) return [];
    const points = group.map((node) => {
      const point = positions.get(node.id);
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) {
        throw new Error(`领域边界坐标校验失败：节点 ${node.slug} 缺少有效布局坐标。`);
      }
      return point;
    });
    const minX = Math.min(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    const maxX = Math.max(...points.map((point) => point.x));
    const maxY = Math.max(...points.map((point) => point.y));
    const relationCount = counts.get(domain.id) ?? { internal: 0, cross: 0 };
    return [{
      id: domain.id,
      name: domain.name,
      color: domain.color,
      x: minX - 24,
      y: minY - 100,
      width: maxX - minX + metrics.width + 48,
      height: maxY - minY + metrics.height + 122,
      nodeCount: group.length,
      internalRelationCount: relationCount.internal,
      crossDomainRelationCount: relationCount.cross,
    }];
  });
}

export function computeDomainPanoramaSummaries(
  domains: GraphDomain[],
  nodes: GraphNode[],
  relations: GraphRelation[],
): GraphDomainPanoramaSummary[] {
  const domainById = new Map(domains.map((domain) => [domain.id, domain]));
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const groups = new Map(domains.map((domain) => [domain.id, {
    nodes: [] as GraphNode[],
    internalRelations: [] as GraphDomainPanoramaRelation[],
    crossDomainRelations: [] as GraphDomainPanoramaRelation[],
    connections: new Map<number, number>(),
  }]));
  for (const node of nodes) {
    const group = groups.get(node.domainId);
    if (!domainById.has(node.domainId) || !group) {
      throw new Error(`领域全景校验失败：节点 ${node.slug} 使用未知 domainId=${node.domainId}。`);
    }
    group.nodes.push(node);
  }
  for (const relation of relations) {
    const source = nodeById.get(relation.sourceNodeId);
    const target = nodeById.get(relation.targetNodeId);
    if (!source || !target) {
      throw new Error(`领域全景校验失败：关系 ${relation.id} 指向未显示节点 ${relation.sourceNodeId} → ${relation.targetNodeId}。`);
    }
    const relationRecord = { relation, source, target };
    if (source.domainId === target.domainId) {
      const group = groups.get(source.domainId);
      if (!group) throw new Error(`领域全景校验失败：关系 ${relation.id} 的 source domainId=${source.domainId} 不存在。`);
      group.internalRelations.push(relationRecord);
      continue;
    }
    const sourceGroup = groups.get(source.domainId);
    const targetGroup = groups.get(target.domainId);
    if (!sourceGroup || !targetGroup) {
      throw new Error(`领域全景校验失败：关系 ${relation.id} 连接未知领域 ${source.domainId} → ${target.domainId}。`);
    }
    sourceGroup.crossDomainRelations.push(relationRecord);
    targetGroup.crossDomainRelations.push(relationRecord);
    sourceGroup.connections.set(target.domainId, (sourceGroup.connections.get(target.domainId) ?? 0) + 1);
    targetGroup.connections.set(source.domainId, (targetGroup.connections.get(source.domainId) ?? 0) + 1);
  }
  const compareRelations = (a: GraphDomainPanoramaRelation, b: GraphDomainPanoramaRelation) =>
    a.source.title.localeCompare(b.source.title, "zh-CN")
    || a.target.title.localeCompare(b.target.title, "zh-CN")
    || a.relation.id - b.relation.id;
  return domains.map((domain) => {
    const group = groups.get(domain.id)!;
    const connections = [...group.connections.entries()]
      .map(([domainId, relationCount]) => {
        const connectedDomain = domainById.get(domainId);
        if (!connectedDomain) throw new Error(`领域全景校验失败：跨域连接引用未知 domainId=${domainId}。`);
        return { domainId, domainName: connectedDomain.name, domainColor: connectedDomain.color, relationCount };
      })
      .sort((a, b) => b.relationCount - a.relationCount || a.domainId - b.domainId);
    const internalRelations = group.internalRelations.slice().sort(compareRelations);
    const crossDomainRelations = group.crossDomainRelations.slice().sort(compareRelations);
    return {
      id: domain.id,
      name: domain.name,
      color: domain.color,
      nodeCount: group.nodes.length,
      nodes: group.nodes,
      internalRelationCount: internalRelations.length,
      internalRelations,
      crossDomainRelationCount: crossDomainRelations.length,
      crossDomainRelations,
      connections,
    };
  });
}

export function relationColor(type: string): string {
  return RELATION_META[type]?.color ?? "var(--relation-dependency)";
}

export function relationIsDirected(type: string): boolean {
  return DIRECTED_RELATIONS.has(type);
}

export function exploredNodeDistances(
  rootSlug: string,
  expandedSlugs: Iterable<string>,
  nodes: GraphNode[],
  relations: GraphRelation[],
  maxDepth = 2,
): Map<string, number> {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const bySlug = new Map(nodes.map((node) => [node.slug, node]));
  const root = bySlug.get(rootSlug);
  if (!root) return new Map();
  const expanded = new Set(expandedSlugs);
  const distances = new Map<string, number>([[rootSlug, 0]]);
  const queue = [rootSlug];
  const depthLimit = Math.max(0, Math.floor(maxDepth));
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const slug = queue[cursor];
    const distance = distances.get(slug) ?? depthLimit;
    if (!expanded.has(slug) || distance >= depthLimit) continue;
    const current = bySlug.get(slug);
    if (!current) continue;
    for (const relation of relations) {
      let otherId: number | null = null;
      if (relation.sourceNodeId === current.id) otherId = relation.targetNodeId;
      else if (relation.targetNodeId === current.id) otherId = relation.sourceNodeId;
      if (otherId === null) continue;
      const other = byId.get(otherId);
      if (!other || distances.has(other.slug)) continue;
      distances.set(other.slug, distance + 1);
      queue.push(other.slug);
    }
  }
  return distances;
}

export function exploredNodeSlugs(
  rootSlug: string,
  expandedSlugs: Iterable<string>,
  nodes: GraphNode[],
  relations: GraphRelation[],
  maxDepth = 2,
): Set<string> {
  return new Set(exploredNodeDistances(rootSlug, expandedSlugs, nodes, relations, maxDepth).keys());
}

export function graphNodeSearchText(node: GraphNode): string {
  return [node.title, node.enTitle, node.slug, node.summary, node.coreConcept, node.problemSolved, node.principleMechanism, node.domainName, ...node.aliases, ...node.tags].filter(Boolean).join(" ").toLocaleLowerCase();
}

export function mapStoredPositions(
  positions: Record<string, GraphPosition> | undefined,
): Map<string, GraphPosition> {
  return new Map(Object.entries(positions ?? {}));
}

export function getGraphNodeColor(node: GraphNode): string {
  return node.domainColor || "var(--accent)";
}
