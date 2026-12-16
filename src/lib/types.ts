export interface FormulaItem {
  label: string;
  latex: string;
  symbols: { symbol: string; meaning: string }[];
  example: string;
  usage: string;
}

export interface InterviewQuestionSpec {
  dimension: "why" | "what" | "when" | "how";
  dimensionLabel: string;
  question: string;
  standardAnswer: string;
  projectExample: string;
  commonMistakes: string[];
  scoringRubric: string[];
  followUps: { q: string; a: string }[];
}

export interface NodeStructuredContent {
  basics: {
    what: string;
    whyCreated: string;
    problemSolved: string;
    beforeAlternative: string;
    relationsSummary: string;
  };
  principle: {
    architecture: string;
    mechanism: string;
    dataFlow: string[];
    inputOutput: { input: string; output: string };
    steps: string[];
    complexity: { time: string; space: string; note: string };
    formulas: FormulaItem[];
  };
  visualization: {
    widgetType:
      | "attention_mini"
      | "rag_flow"
      | "lora_matrix"
      | "kv_cache"
      | "softmax_temp"
      | "vector_sim"
      | "agent_loop"
      | "gradient_step"
      | "mcp_arch"
      | "pipeline_steps";
    title: string;
    caption: string;
    linkedLab?: string;
    steps: { title: string; detail: string; tensor?: string; metric?: string }[];
  };
  code: {
    scratch: { title: string; env: string; language: string; code: string; io: string; explanation: string };
    framework: { title: string; env: string; language: string; code: string; io: string; explanation: string };
    enterprise: { title: string; env: string; language: string; code: string; io: string; explanation: string };
  };
  practice: {
    suitable: string[];
    unsuitable: string[];
    selectionCriteria: string;
    alternatives: string[];
    pros: string[];
    cons: string[];
    bottlenecks: string[];
    troubleshooting: { symptom: string; cause: string; fix: string }[];
    bestPractices: string[];
  };
  interview: InterviewQuestionSpec[];
  meta: {
    relatedSlugs: string[];
    alternativeSlugs: string[];
    verifiedNote: string;
  };
}

export interface AuthUser {
  id: number;
  email: string;
  username: string;
  displayName: string;
  roleCode: string;
  roleName: string;
  avatarColor: string;
  bio: string | null;
  targetRole: string | null;
  dailyGoalMinutes: number;
}
