import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  primaryKey,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import type { NodeStructuredContent } from "@/lib/types";

/* ============================================================================
 * 1. RBAC & Identity
 * ========================================================================== */

export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const permissions = pgTable("permissions", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  name: text("name").notNull(),
  module: text("module").notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: integer("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })]
);

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull().unique(),
    username: text("username").notNull().unique(),
    displayName: text("display_name").notNull(),
    passwordHash: text("password_hash").notNull(),
    roleId: integer("role_id")
      .notNull()
      .references(() => roles.id),
    avatarColor: text("avatar_color").notNull().default("#2563eb"),
    bio: text("bio"),
    targetRole: text("target_role").default("AI 应用开发工程师"),
    dailyGoalMinutes: integer("daily_goal_minutes").notNull().default(45),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_users_role_id").on(t.roleId)]
);

export const sessions = pgTable(
  "sessions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_sessions_user_id").on(t.userId)]
);

/* ============================================================================
 * 2. Knowledge Base & Graph & Versioning
 * ========================================================================== */

export const knowledgeDomains = pgTable(
  "knowledge_domains",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    enName: text("en_name").notNull(),
    description: text("description").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    icon: text("icon").notNull().default("Layers"),
    color: text("color").notNull().default("#2563eb"),
  },
  (t) => [index("idx_domains_sort").on(t.sortOrder)]
);

export const knowledgeTopics = pgTable(
  "knowledge_topics",
  {
    id: serial("id").primaryKey(),
    domainId: integer("domain_id")
      .notNull()
      .references(() => knowledgeDomains.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    enName: text("en_name").notNull().default(""),
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("idx_topics_domain").on(t.domainId)]
);

export const knowledgeNodes = pgTable(
  "knowledge_nodes",
  {
    id: serial("id").primaryKey(),
    domainId: integer("domain_id")
      .notNull()
      .references(() => knowledgeDomains.id, { onDelete: "cascade" }),
    topicId: integer("topic_id")
      .notNull()
      .references(() => knowledgeTopics.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    enTitle: text("en_title").notNull().default(""),
    aliases: jsonb("aliases").$type<string[]>().notNull().default([]),
    summary: text("summary").notNull(),
    difficulty: text("difficulty").notNull().default("intermediate"), // beginner | intermediate | advanced | expert
    estimatedMinutes: integer("estimated_minutes").notNull().default(30),
    status: text("status").notNull().default("published"), // draft | review | published | archived
    isOutdated: boolean("is_outdated").notNull().default(false),
    techVersion: text("tech_version").notNull().default("2025.1"),
    isCore: boolean("is_core").notNull().default(false),
    hasLab: boolean("has_lab").notNull().default(false),
    labRoute: text("lab_route"),
    contentJson: jsonb("content_json").$type<NodeStructuredContent>().notNull(),
    markdownBody: text("markdown_body").notNull().default(""),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    viewCount: integer("view_count").notNull().default(0),
    currentVersion: integer("current_version").notNull().default(1),
    authorId: integer("author_id").references(() => users.id, { onDelete: "set null" }),
    publishedAt: timestamp("published_at", { withTimezone: true }).defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_nodes_domain").on(t.domainId),
    index("idx_nodes_topic").on(t.topicId),
    index("idx_nodes_status").on(t.status),
    index("idx_nodes_difficulty").on(t.difficulty),
  ]
);

export const knowledgeRelations = pgTable(
  "knowledge_relations",
  {
    id: serial("id").primaryKey(),
    sourceNodeId: integer("source_node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    targetNodeId: integer("target_node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull(), // prerequisite | next | component | evolution | alternative | comparison | framework | application | dependency
    description: text("description").notNull().default(""),
    weight: doublePrecision("weight").notNull().default(1.0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_knowledge_relation").on(t.sourceNodeId, t.targetNodeId, t.relationType),
    index("idx_rel_source").on(t.sourceNodeId),
    index("idx_rel_target").on(t.targetNodeId),
  ]
);

export const knowledgeVersions = pgTable(
  "knowledge_versions",
  {
    id: serial("id").primaryKey(),
    nodeId: integer("node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    changeSummary: text("change_summary").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull().default(""),
    contentJson: jsonb("content_json").$type<NodeStructuredContent>().notNull(),
    markdownBody: text("markdown_body").notNull().default(""),
    techVersion: text("tech_version").notNull().default("2025.1"),
    status: text("status").notNull().default("published"),
    editorId: integer("editor_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_node_version").on(t.nodeId, t.versionNumber)]
);

export const knowledgeSources = pgTable(
  "knowledge_sources",
  {
    id: serial("id").primaryKey(),
    nodeId: integer("node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    url: text("url").notNull(),
    sourceType: text("source_type").notNull().default("official_doc"), // paper | official_doc | github | benchmark | spec
    publishedDate: text("published_date").notNull().default(""),
    notes: text("notes").notNull().default(""),
  },
  (t) => [index("idx_sources_node").on(t.nodeId)]
);

export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: serial("id").primaryKey(),
    nodeId: integer("node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    sectionTitle: text("section_title").notNull(),
    content: text("content").notNull(),
    tokenCount: integer("token_count").notNull().default(0),
    keywords: jsonb("keywords").$type<string[]>().notNull().default([]),
    embeddingJson: jsonb("embedding_json").$type<number[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_chunks_node").on(t.nodeId)]
);

/* ============================================================================
 * 3. Interactive Labs & Experiments
 * ========================================================================== */

export const experiments = pgTable("experiments", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  description: text("description").notNull(),
  defaultConfig: jsonb("default_config").$type<Record<string, unknown>>().notNull().default({}),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const experimentVersions = pgTable("experiment_versions", {
  id: serial("id").primaryKey(),
  experimentId: integer("experiment_id")
    .notNull()
    .references(() => experiments.id, { onDelete: "cascade" }),
  version: text("version").notNull(),
  changelog: text("changelog").notNull().default(""),
  schemaJson: jsonb("schema_json").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const experimentRuns = pgTable(
  "experiment_runs",
  {
    id: serial("id").primaryKey(),
    experimentId: integer("experiment_id")
      .notNull()
      .references(() => experiments.id, { onDelete: "cascade" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    title: text("title").notNull().default("未命名实验"),
    mode: text("mode").notNull().default("educational_sim"), // real_math | educational_sim | real_api
    inputJson: jsonb("input_json").$type<Record<string, unknown>>().notNull().default({}),
    configJson: jsonb("config_json").$type<Record<string, unknown>>().notNull().default({}),
    outputJson: jsonb("output_json").$type<Record<string, unknown>>().notNull().default({}),
    metricsJson: jsonb("metrics_json").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("completed"),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("idx_exp_runs_exp").on(t.experimentId),
    index("idx_exp_runs_user").on(t.userId),
  ]
);

export const experimentSteps = pgTable(
  "experiment_steps",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id")
      .notNull()
      .references(() => experimentRuns.id, { onDelete: "cascade" }),
    stepIndex: integer("step_index").notNull(),
    stepName: text("step_name").notNull(),
    status: text("status").notNull().default("completed"),
    inputJson: jsonb("input_json").$type<Record<string, unknown>>().notNull().default({}),
    outputJson: jsonb("output_json").$type<Record<string, unknown>>().notNull().default({}),
    score: doublePrecision("score"),
    durationMs: integer("duration_ms").notNull().default(0),
    errorMessage: text("error_message"),
  },
  (t) => [index("idx_exp_steps_run").on(t.runId)]
);

/* ============================================================================
 * 4. Code Laboratory
 * ========================================================================== */

export const codeTemplates = pgTable("code_templates", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  language: text("language").notNull().default("python"), // python | sql | json | yaml
  category: text("category").notNull(),
  difficulty: text("difficulty").notNull().default("intermediate"),
  description: text("description").notNull(),
  guideMarkdown: text("guide_markdown").notNull(),
  filesJson: jsonb("files_json").$type<{ name: string; language: string; content: string }[]>().notNull().default([]),
  starterCode: text("starter_code").notNull(),
  testCode: text("test_code").notNull().default(""),
  expectedOutput: text("expected_output").notNull().default(""),
  nodeSlug: text("node_slug"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const codeExecutionRecords = pgTable(
  "code_execution_records",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    templateId: integer("template_id").references(() => codeTemplates.id, { onDelete: "set null" }),
    language: text("language").notNull(),
    code: text("code").notNull(),
    stdout: text("stdout").notNull().default(""),
    stderr: text("stderr").notNull().default(""),
    status: text("status").notNull().default("success"),
    engine: text("engine").notNull().default("pyodide_wasm"),
    passedTests: integer("passed_tests").notNull().default(0),
    totalTests: integer("total_tests").notNull().default(0),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_code_exec_user").on(t.userId)]
);

/* ============================================================================
 * 5. Agent Workflows
 * ========================================================================== */

export const workflows = pgTable(
  "workflows",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    category: text("category").notNull().default("Agent"),
    isTemplate: boolean("is_template").notNull().default(false),
    status: text("status").notNull().default("active"),
    version: integer("version").notNull().default(1),
    nodesJson: jsonb("nodes_json").$type<Record<string, unknown>[]>().notNull().default([]),
    edgesJson: jsonb("edges_json").$type<Record<string, unknown>[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_workflows_user").on(t.userId)]
);

export const workflowNodes = pgTable("workflow_nodes", {
  id: serial("id").primaryKey(),
  workflowId: integer("workflow_id")
    .notNull()
    .references(() => workflows.id, { onDelete: "cascade" }),
  nodeKey: text("node_key").notNull(),
  nodeType: text("node_type").notNull(),
  label: text("label").notNull(),
  positionX: doublePrecision("position_x").notNull().default(0),
  positionY: doublePrecision("position_y").notNull().default(0),
  configJson: jsonb("config_json").$type<Record<string, unknown>>().notNull().default({}),
});

export const workflowEdges = pgTable("workflow_edges", {
  id: serial("id").primaryKey(),
  workflowId: integer("workflow_id")
    .notNull()
    .references(() => workflows.id, { onDelete: "cascade" }),
  edgeKey: text("edge_key").notNull(),
  sourceKey: text("source_key").notNull(),
  targetKey: text("target_key").notNull(),
  label: text("label").notNull().default(""),
  conditionExpr: text("condition_expr").notNull().default(""),
});

export const workflowRuns = pgTable(
  "workflow_runs",
  {
    id: serial("id").primaryKey(),
    workflowId: integer("workflow_id").references(() => workflows.id, { onDelete: "set null" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    workflowName: text("workflow_name").notNull().default("工作流执行"),
    status: text("status").notNull().default("completed"), // running | waiting_approval | completed | failed | rejected
    inputJson: jsonb("input_json").$type<Record<string, unknown>>().notNull().default({}),
    stateJson: jsonb("state_json").$type<Record<string, unknown>>().notNull().default({}),
    logsJson: jsonb("logs_json").$type<Record<string, unknown>[]>().notNull().default([]),
    pendingApprovalNode: text("pending_approval_node"),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_wf_runs_user").on(t.userId)]
);

/* ============================================================================
 * 6. Learning Paths, Mastery & Assessment
 * ========================================================================== */

export const learningPaths = pgTable("learning_paths", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  targetRole: text("target_role").notNull(),
  difficulty: text("difficulty").notNull().default("intermediate"),
  estimatedHours: integer("estimated_hours").notNull().default(40),
  description: text("description").notNull(),
  outcomesJson: jsonb("outcomes_json").$type<string[]>().notNull().default([]),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const learningPathNodes = pgTable(
  "learning_path_nodes",
  {
    id: serial("id").primaryKey(),
    pathId: integer("path_id")
      .notNull()
      .references(() => learningPaths.id, { onDelete: "cascade" }),
    nodeId: integer("node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    stageName: text("stage_name").notNull(),
    stageOrder: integer("stage_order").notNull().default(1),
    nodeOrder: integer("node_order").notNull().default(1),
    isRequired: boolean("is_required").notNull().default(true),
    milestoneNote: text("milestone_note").notNull().default(""),
  },
  (t) => [index("idx_lpn_path").on(t.pathId)]
);

export const learningRecords = pgTable(
  "learning_records",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    nodeId: integer("node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    action: text("action").notNull().default("read"), // read | lab | quiz | note
    durationSeconds: integer("duration_seconds").notNull().default(0),
    progressPercent: integer("progress_percent").notNull().default(10),
    lastSection: text("last_section").notNull().default("basics"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_learning_user_node").on(t.userId, t.nodeId)]
);

export const masteryRecords = pgTable(
  "mastery_records",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    nodeId: integer("node_id")
      .notNull()
      .references(() => knowledgeNodes.id, { onDelete: "cascade" }),
    level: text("level").notNull().default("unlearned"), // unlearned | aware | understood | implementable | production | teachable
    score: integer("score").notNull().default(0),
    quizPassed: boolean("quiz_passed").notNull().default(false),
    labCompleted: boolean("lab_completed").notNull().default(false),
    taskCompleted: boolean("task_completed").notNull().default(false),
    reviewCount: integer("review_count").notNull().default(0),
    nextReviewAt: timestamp("next_review_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_mastery_user_node").on(t.userId, t.nodeId)]
);

export const questionBank = pgTable(
  "question_bank",
  {
    id: serial("id").primaryKey(),
    nodeId: integer("node_id").references(() => knowledgeNodes.id, { onDelete: "set null" }),
    domainSlug: text("domain_slug").notNull(),
    dimension: text("dimension").notNull().default("what"), // why | what | when | how
    questionType: text("question_type").notNull().default("open"), // choice | open
    difficulty: text("difficulty").notNull().default("intermediate"),
    prompt: text("prompt").notNull(),
    optionsJson: jsonb("options_json").$type<string[]>().notNull().default([]),
    correctAnswer: text("correct_answer").notNull().default(""),
    standardAnswer: text("standard_answer").notNull(),
    projectExample: text("project_example").notNull().default(""),
    commonMistakes: jsonb("common_mistakes").$type<string[]>().notNull().default([]),
    scoringRubric: jsonb("scoring_rubric").$type<string[]>().notNull().default([]),
    followUpsJson: jsonb("follow_ups_json").$type<{ q: string; a: string }[]>().notNull().default([]),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
  },
  (t) => [index("idx_qb_domain").on(t.domainSlug), index("idx_qb_node").on(t.nodeId)]
);

export const assessmentRecords = pgTable(
  "assessment_records",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: integer("question_id")
      .notNull()
      .references(() => questionBank.id, { onDelete: "cascade" }),
    userAnswer: text("user_answer").notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
    score: integer("score").notNull().default(0),
    feedback: text("feedback").notNull().default(""),
    isWrongBook: boolean("is_wrong_book").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_assess_user").on(t.userId)]
);

export const interviewSessions = pgTable(
  "interview_sessions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetRole: text("target_role").notNull(),
    topicFocus: text("topic_focus").notNull(),
    difficulty: text("difficulty").notNull().default("intermediate"),
    status: text("status").notNull().default("in_progress"),
    transcriptJson: jsonb("transcript_json").$type<Record<string, unknown>[]>().notNull().default([]),
    currentQuestionIdx: integer("current_question_idx").notNull().default(0),
    overallScore: integer("overall_score").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_iv_user").on(t.userId)]
);

export const interviewEvaluations = pgTable("interview_evaluations", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id")
    .notNull()
    .references(() => interviewSessions.id, { onDelete: "cascade" }),
  questionId: integer("question_id").references(() => questionBank.id, { onDelete: "set null" }),
  dimensionScoresJson: jsonb("dimension_scores_json").$type<Record<string, number>>().notNull().default({}),
  score: integer("score").notNull().default(0),
  strengths: text("strengths").notNull().default(""),
  weaknesses: text("weaknesses").notNull().default(""),
  followUpPrompt: text("follow_up_prompt").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* ============================================================================
 * 7. Enterprise Projects & Tech Comparisons
 * ========================================================================== */

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  industry: text("industry").notNull(),
  difficulty: text("difficulty").notNull().default("advanced"),
  estimatedHours: integer("estimated_hours").notNull().default(32),
  summary: text("summary").notNull(),
  stackJson: jsonb("stack_json").$type<string[]>().notNull().default([]),
  specJson: jsonb("spec_json").$type<Record<string, unknown>>().notNull(),
  metricsDisclaimer: text("metrics_disclaimer").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const projectTasks = pgTable(
  "project_tasks",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    phase: text("phase").notNull(),
    phaseOrder: integer("phase_order").notNull().default(1),
    taskOrder: integer("task_order").notNull().default(1),
    title: text("title").notNull(),
    description: text("description").notNull(),
    deliverable: text("deliverable").notNull(),
    acceptanceCriteria: text("acceptance_criteria").notNull(),
    estimatedHours: integer("estimated_hours").notNull().default(4),
  },
  (t) => [index("idx_pt_project").on(t.projectId)]
);

export const projectProgress = pgTable(
  "project_progress",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    taskId: integer("task_id")
      .notNull()
      .references(() => projectTasks.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("todo"), // todo | in_progress | done
    notes: text("notes").notNull().default(""),
    submissionLink: text("submission_link").notNull().default(""),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_proj_prog_user_task").on(t.userId, t.taskId)]
);

export const techComparisons = pgTable("tech_comparisons", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  summary: text("summary").notNull(),
  itemsJson: jsonb("items_json").$type<Record<string, unknown>[]>().notNull().default([]),
  dimensionsJson: jsonb("dimensions_json").$type<{ key: string; label: string }[]>().notNull().default([]),
  decisionTreeJson: jsonb("decision_tree_json").$type<Record<string, unknown>[]>().notNull().default([]),
  officialNotes: text("official_notes").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
});

/* ============================================================================
 * 8. Personal Workspace, AI Assistant & Governance
 * ========================================================================== */

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull().default("node"),
    targetId: text("target_id").notNull(),
    title: text("title").notNull(),
    route: text("route").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("uq_bookmark_user_target").on(t.userId, t.targetType, t.targetId)]
);

export const notes = pgTable(
  "notes",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    nodeId: integer("node_id").references(() => knowledgeNodes.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_notes_user").on(t.userId)]
);

export const modelConfigs = pgTable(
  "model_configs",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    provider: text("provider").notNull().default("openai_compatible"),
    baseUrl: text("base_url").notNull().default("https://api.openai.com/v1"),
    modelName: text("model_name").notNull().default("gpt-4o-mini"),
    apiKeyEncrypted: text("api_key_encrypted").notNull().default(""),
    isDefault: boolean("is_default").notNull().default(false),
    maxTokens: integer("max_tokens").notNull().default(2048),
    temperature: doublePrecision("temperature").notNull().default(0.3),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_mc_user").on(t.userId)]
);

export const chatSessions = pgTable(
  "chat_sessions",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("新对话"),
    contextType: text("context_type").notNull().default("global"),
    contextSlug: text("context_slug"),
    depthLevel: text("depth_level").notNull().default("mid"), // beginner | junior | mid | senior
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_cs_user").on(t.userId)]
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: serial("id").primaryKey(),
    sessionId: integer("session_id")
      .notNull()
      .references(() => chatSessions.id, { onDelete: "cascade" }),
    role: text("role").notNull(), // user | assistant | system
    content: text("content").notNull(),
    citationsJson: jsonb("citations_json")
      .$type<{ slug: string; title: string; section: string; score: number }[]>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_cm_session").on(t.sessionId)]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull().default(""),
    detailJson: jsonb("detail_json").$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text("ip_address").notNull().default("127.0.0.1"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("idx_audit_created").on(t.createdAt)]
);
