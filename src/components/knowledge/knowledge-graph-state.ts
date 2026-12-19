import { useEffect, useSyncExternalStore } from "react";
import { GRAPH_LAYOUT_VERSION, normalizeStableId, type GraphContentDensity, type GraphLayout, type GraphLayoutDirection, type GraphPosition, type GraphPresentationMode, type GraphScope } from "@/lib/knowledge-graph";

export interface GraphPathHighlight {
  kind: "relationship" | "dependency";
  startSlug: string;
  endSlug: string;
  nodeSlugs: string[];
  relationIds: number[];
}

export interface KnowledgeGraphState {
  selectedSlug: string;
  query: string;
  domainId: number | null;
  legacyDomainSlug: string;
  layoutVersion: number;
  difficulty: string;
  mastery: string;
  coreOnly: boolean;
  labOnly: boolean;
  relationTypes: string[];
  layout: GraphLayout;
  presentationMode: GraphPresentationMode;
  contentDensity: GraphContentDensity;
  layoutDirection: GraphLayoutDirection;
  scope: GraphScope;
  expandedSlugs: string[];
  recommendedPathSlug: string;
  pathHighlight: GraphPathHighlight | null;
  routeStartSlug: string;
  routeEndSlug: string;
  dependencyTargetSlug: string;
  history: string[];
  viewport: { x: number; y: number; zoom: number } | null;
  viewportContext: string | null;
  positionsByLayout: Partial<Record<GraphLayout, Record<string, GraphPosition>>>;
}

const STORAGE_KEY = "ai-nexus-knowledge-graph:v1";
const DEFAULT_STATE: KnowledgeGraphState = {
  selectedSlug: "",
  query: "",
  domainId: null,
  legacyDomainSlug: "",
  layoutVersion: GRAPH_LAYOUT_VERSION,
  difficulty: "",
  mastery: "",
  coreOnly: false,
  labOnly: false,
  relationTypes: ["prerequisite", "next", "component", "evolution", "alternative", "comparison", "framework", "application", "dependency"],
  layout: "network",
  presentationMode: "network",
  contentDensity: "reading",
  layoutDirection: "LR",
  scope: "all",
  expandedSlugs: [],
  recommendedPathSlug: "",
  pathHighlight: null,
  routeStartSlug: "",
  routeEndSlug: "",
  dependencyTargetSlug: "",
  history: [],
  viewport: null,
  viewportContext: null,
  positionsByLayout: {},
};

let state = DEFAULT_STATE;
let hydrated = false;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function persist() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Graph state remains available for this page session when storage is blocked or full.
  }
}

function sanitizeState(raw: Partial<KnowledgeGraphState> | null): KnowledgeGraphState {
  if (!raw || typeof raw !== "object") return DEFAULT_STATE;
  const rawWithLegacy = raw as Partial<KnowledgeGraphState> & { domain?: unknown };
  const { domain: legacyDomain, ...storedState } = rawWithLegacy;
  const geometryVersionMatches = storedState.layoutVersion === GRAPH_LAYOUT_VERSION;
  const layouts: GraphLayout[] = ["network", "hierarchy", "clusters", "evolution", "local"];
  const nodeSlugs = Array.isArray(raw.history) ? raw.history.filter((value): value is string => typeof value === "string").slice(0, 16) : [];
  const viewport = geometryVersionMatches && raw.viewport && Number.isFinite(raw.viewport.x) && Number.isFinite(raw.viewport.y) && Number.isFinite(raw.viewport.zoom)
    ? { x: raw.viewport.x, y: raw.viewport.y, zoom: Math.min(2.15, Math.max(0.08, raw.viewport.zoom)) }
    : null;
  return {
    ...DEFAULT_STATE,
    ...storedState,
    layoutVersion: GRAPH_LAYOUT_VERSION,
    selectedSlug: typeof raw.selectedSlug === "string" ? raw.selectedSlug : "",
    query: typeof raw.query === "string" ? raw.query : "",
    domainId: normalizeStableId(raw.domainId),
    legacyDomainSlug: typeof raw.legacyDomainSlug === "string"
      ? raw.legacyDomainSlug
      : typeof legacyDomain === "string" ? legacyDomain : "",
    difficulty: typeof raw.difficulty === "string" ? raw.difficulty : "",
    mastery: typeof raw.mastery === "string" ? raw.mastery : "",
    relationTypes: Array.isArray(raw.relationTypes) ? raw.relationTypes.filter((item): item is string => typeof item === "string") : DEFAULT_STATE.relationTypes,
    layout: layouts.includes(raw.layout as GraphLayout) ? raw.layout as GraphLayout : DEFAULT_STATE.layout,
    presentationMode: raw.presentationMode === "reading" ? "reading" : "network",
    contentDensity: raw.contentDensity === "overview" || raw.contentDensity === "detailed" ? raw.contentDensity : "reading",
    layoutDirection: raw.layoutDirection === "TB" ? "TB" : "LR",
    scope: raw.scope === "explore" ? "explore" : "all",
    expandedSlugs: Array.isArray(raw.expandedSlugs) ? raw.expandedSlugs.filter((value): value is string => typeof value === "string") : [],
    recommendedPathSlug: typeof raw.recommendedPathSlug === "string" ? raw.recommendedPathSlug : "",
    history: nodeSlugs,
    viewport,
    viewportContext: geometryVersionMatches && typeof raw.viewportContext === "string" ? raw.viewportContext : null,
    positionsByLayout: geometryVersionMatches && raw.positionsByLayout && typeof raw.positionsByLayout === "object" ? raw.positionsByLayout : {},
    pathHighlight: raw.pathHighlight && (raw.pathHighlight.kind === "relationship" || raw.pathHighlight.kind === "dependency")
      ? raw.pathHighlight
      : null,
    routeStartSlug: typeof raw.routeStartSlug === "string" ? raw.routeStartSlug : "",
    routeEndSlug: typeof raw.routeEndSlug === "string" ? raw.routeEndSlug : "",
    dependencyTargetSlug: typeof raw.dependencyTargetSlug === "string" ? raw.dependencyTargetSlug : "",
  };
}

export function hydrateKnowledgeGraphState() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) state = sanitizeState(JSON.parse(stored) as Partial<KnowledgeGraphState>);
  } catch {
    state = DEFAULT_STATE;
  }
  persist();
  notify();
}

export function getKnowledgeGraphState() {
  return state;
}

export function migrateLegacyKnowledgeGraphDomain(domains: Array<{ id: number; slug: string }>) {
  const legacySlug = state.legacyDomainSlug;
  if (!legacySlug) return;
  const domain = domains.find((candidate) => candidate.slug === legacySlug);
  updateKnowledgeGraphState({ domainId: state.domainId ?? domain?.id ?? null, legacyDomainSlug: "" });
}

export function updateKnowledgeGraphState(
  update: Partial<KnowledgeGraphState> | ((previous: KnowledgeGraphState) => Partial<KnowledgeGraphState>),
) {
  const patch = typeof update === "function" ? update(state) : update;
  state = sanitizeState({ ...state, ...patch });
  persist();
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useKnowledgeGraphState() {
  const snapshot = useSyncExternalStore(subscribe, getKnowledgeGraphState, () => DEFAULT_STATE);
  useEffect(() => hydrateKnowledgeGraphState(), []);
  return snapshot;
}

export function recordKnowledgeGraphVisit(slug: string) {
  if (!slug) return;
  updateKnowledgeGraphState((previous) => ({
    selectedSlug: slug,
    history: [slug, ...previous.history.filter((item) => item !== slug)].slice(0, 16),
  }));
}
