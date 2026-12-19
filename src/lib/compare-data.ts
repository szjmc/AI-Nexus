export interface ComparisonItem extends Record<string, unknown> {
  name?: string;
  badge?: string;
}

export interface ComparisonDimension {
  key: string;
  label: string;
}

export interface ComparisonDecisionStep extends Record<string, unknown> {
  question?: string;
  yes?: string;
  no?: string;
}

export interface ComparisonRecord {
  id: number;
  slug: string;
  title: string;
  category: string;
  summary: string;
  itemsJson: ComparisonItem[];
  dimensionsJson: ComparisonDimension[];
  decisionTreeJson: ComparisonDecisionStep[];
  officialNotes: string;
  sortOrder: number;
}

export interface KnowledgeLinkCandidate {
  id?: number;
  slug: string;
  title: string;
  enTitle?: string;
  aliases?: string[];
  summary?: string;
  techVersion?: string;
  updatedAt?: string | Date | null;
  hasLab?: boolean;
  labRoute?: string | null;
  domainName?: string;
  topicName?: string;
  architecturePreview?: string | null;
  visualizationType?: string | null;
  difficulty?: string;
  estimatedMinutes?: number;
  masteryLevel?: string;
  masteryScore?: number;
  isOutdated?: boolean;
}

export interface KnowledgeVisualizationRecord {
  slug: string;
  title: string;
  visualization: import("@/lib/types").NodeStructuredContent["visualization"];
}

export interface KnowledgeRelationCandidate {
  id: number;
  sourceNodeId: number;
  targetNodeId: number;
  relationType: string;
  description?: string;
}

export interface KnowledgeEvidenceItem {
  nodeSlug: string;
  nodeTitle: string;
  title: string;
  url: string;
  sourceType: string;
  publishedDate: string;
  notes: string;
}

export interface ProjectChoice {
  topic: string;
  choice: string;
  reason: string;
}

export interface ProjectLinkCandidate {
  slug: string;
  code: string;
  title: string;
  industry: string;
  summary: string;
  stackJson: string[];
  specJson: Record<string, unknown>;
}

export interface RelatedKnowledgeNode {
  node: KnowledgeLinkCandidate;
  matchedTerms: string[];
}

export interface RelatedProject {
  project: ProjectLinkCandidate;
  matchedTerms: string[];
  evidence: string[];
}

const GENERIC_TERMS = new Set([
  "and", "the", "for", "with", "from", "into", "versus", "version", "vs",
  "agent", "agents", "model", "models", "llm", "llms", "ai", "technology",
  "architecture", "database", "databases", "retrieval", "search", "vector",
  "sparse", "dense", "full", "single", "multi", "fine", "tuning", "engine",
  "framework", "frameworks", "mainstream", "open", "source", "system", "systems",
  "comparison", "matrix", "selection", "core", "basic", "tool", "tools",
  "context", "protocol", "function", "calling", "chain", "workflow",
]);

function text(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function normalize(value: string): string {
  return value.toLocaleLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, "");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsToken(haystack: string, token: string): boolean {
  const needle = token.trim();
  if (!needle) return false;
  if (/^[\u4e00-\u9fff]+$/.test(needle)) return normalize(haystack).includes(normalize(needle));
  const pattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRegExp(needle)}(?=$|[^\\p{L}\\p{N}])`, "iu");
  return pattern.test(haystack);
}

function comparisonTerms(comparison: ComparisonRecord): string[] {
  const names = [
    comparison.slug.replace(/-/g, " "),
    comparison.title,
    ...comparison.itemsJson.map((item) => text(item.name)),
  ].filter(Boolean);
  const result = new Set<string>();
  for (const name of names) {
    const tokens = name.match(/[A-Za-z][A-Za-z0-9+#.-]*|[\u4e00-\u9fff]{2,}/g) ?? [];
    for (const raw of tokens) {
      const token = raw.replace(/^[.-]+|[.-]+$/g, "").toLocaleLowerCase();
      if (token.length < 3 || GENERIC_TERMS.has(token)) continue;
      result.add(token);
    }
  }
  return [...result];
}

export function getComparisonSearchText(comparison: ComparisonRecord): string {
  const optionValues = comparison.itemsJson.flatMap((item) => Object.values(item).map(text));
  const dimensionLabels = comparison.dimensionsJson.map((dimension) => dimension.label);
  return [comparison.title, comparison.category, comparison.summary, comparison.officialNotes, ...optionValues, ...dimensionLabels]
    .filter(Boolean)
    .join(" ")
    .toLocaleLowerCase();
}

export function getComparisonItemLabel(item: ComparisonItem, fallbackIndex: number): string {
  return text(item.name) || `方案 ${fallbackIndex + 1}`;
}

export function getComparisonDimensionValue(item: ComparisonItem, dimension: ComparisonDimension): string {
  return text(item[dimension.key]);
}

export function getRelatedKnowledgeNodes(
  comparison: ComparisonRecord,
  candidates: KnowledgeLinkCandidate[],
): RelatedKnowledgeNode[] {
  const terms = comparisonTerms(comparison);
  return candidates
    .map((node) => {
      const searchable = [node.slug, node.title, node.enTitle ?? "", ...(node.aliases ?? [])].join(" ");
      const matchedTerms = terms.filter((term) => containsToken(searchable, term));
      return { node, matchedTerms };
    })
    .filter((match) => match.matchedTerms.length > 0)
    .sort((a, b) => b.matchedTerms.length - a.matchedTerms.length || a.node.title.localeCompare(b.node.title, "zh-CN"));
}

function readChoices(specJson: Record<string, unknown>): ProjectChoice[] {
  const value = specJson.techChoices;
  if (!Array.isArray(value)) return [];
  return value.flatMap((choice) => {
    if (!choice || typeof choice !== "object") return [];
    const row = choice as Record<string, unknown>;
    return [{ topic: text(row.topic), choice: text(row.choice), reason: text(row.reason) }];
  });
}

export function getRelatedProjects(
  comparison: ComparisonRecord,
  projects: ProjectLinkCandidate[],
): RelatedProject[] {
  const terms = comparisonTerms(comparison);
  return projects
    .map((project) => {
      const choices = readChoices(project.specJson ?? {});
      const choiceEvidence = choices
        .filter((choice) => terms.some((term) => containsToken(`${choice.topic} ${choice.choice} ${choice.reason}`, term)))
        .map((choice) => `${choice.topic}：${choice.choice}${choice.reason ? `。${choice.reason}` : ""}`);
      const stackEvidence = project.stackJson
        .filter((entry) => terms.some((term) => containsToken(entry, term)));
      const matchedTerms = terms.filter((term) =>
        choiceEvidence.some((evidence) => containsToken(evidence, term)) || stackEvidence.some((entry) => containsToken(entry, term)),
      );
      const evidence = [...choiceEvidence, ...stackEvidence.map((entry) => `技术栈：${entry}`)];
      return { project, matchedTerms, evidence };
    })
    .filter((match) => match.evidence.length > 0)
    .sort((a, b) => b.matchedTerms.length - a.matchedTerms.length || a.project.title.localeCompare(b.project.title, "zh-CN"));
}
