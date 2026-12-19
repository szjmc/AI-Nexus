export interface KnowledgeDomain {
  id: number;
  slug: string;
  code: string;
  name: string;
  enName: string;
  description: string;
  color: string;
  sortOrder?: number;
}

export interface KnowledgeTopic {
  id: number;
  domainId: number;
  slug: string;
  name: string;
  enName?: string;
  description?: string;
  sortOrder?: number;
}

export interface KnowledgeNodeSummary {
  id: number;
  domainId: number;
  topicId: number;
  slug: string;
  title: string;
  enTitle: string;
  aliases: string[];
  summary: string;
  difficulty: string;
  estimatedMinutes: number;
  techVersion: string;
  isCore: boolean;
  hasLab: boolean;
  labRoute: string | null;
  tags: string[];
  viewCount: number;
  currentVersion: number;
  updatedAt: string;
  visualizationType: string | null;
  coreDefinition: string | null;
  architecturePreview: string | null;
  formulaPreview: string | null;
  domainSlug: string;
  domainName: string;
  domainColor: string;
  topicSlug: string;
  topicName: string;
  masteryLevel: string;
  masteryScore: number;
}

export interface KnowledgeDashboardSummary {
  counts: { domains: number; nodes: number; relations: number; labs: number };
  progress: {
    learnedTotal: number;
    masteredTotal: number;
    totalNodes: number;
    completionPct: number;
    recentMinutes: number;
  };
  domainPanorama: Array<KnowledgeDomain & { nodeCount: number; learnedCount: number; avgScore: number }>;
  recentLearning: Array<{
    slug: string;
    title: string;
    domainName: string;
    action: string;
    progressPercent: number;
    updatedAt: string;
  }>;
  hotTopics: Array<{
    id: number;
    slug: string;
    title: string;
    enTitle: string;
    summary: string;
    difficulty: string;
    estimatedMinutes: number;
    isCore: boolean;
    hasLab: boolean;
    labRoute: string | null;
    viewCount: number;
    domainName: string;
    domainSlug: string;
    domainColor: string;
  }>;
}
