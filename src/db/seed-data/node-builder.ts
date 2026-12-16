import type { FormulaItem, InterviewQuestionSpec, NodeStructuredContent } from "@/lib/types";

export interface SourceSeed {
  title: string;
  url: string;
  sourceType: "paper" | "official_doc" | "github" | "spec" | "benchmark";
  publishedDate: string;
  notes?: string;
}

export interface KnowledgeNodeSeed {
  domainSlug: string;
  topicSlug: string;
  slug: string;
  title: string;
  enTitle: string;
  aliases: string[];
  summary: string;
  difficulty: "beginner" | "intermediate" | "advanced" | "expert";
  estimatedMinutes: number;
  techVersion: string;
  isCore?: boolean;
  hasLab?: boolean;
  labRoute?: string;
  tags: string[];
  sources: SourceSeed[];
  content: NodeStructuredContent;
  markdownBody?: string;
}

export interface CompactNodeInput {
  domainSlug: string;
  topicSlug: string;
  slug: string;
  title: string;
  enTitle: string;
  aliases?: string[];
  summary: string;
  difficulty: "beginner" | "intermediate" | "advanced" | "expert";
  estimatedMinutes: number;
  techVersion: string;
  isCore?: boolean;
  labRoute?: string;
  tags: string[];
  what: string;
  whyCreated: string;
  problemSolved: string;
  beforeAlternative: string;
  relationsSummary: string;
  architecture: string;
  mechanism: string;
  dataFlow: string[];
  input: string;
  output: string;
  steps: string[];
  timeComplexity: string;
  spaceComplexity: string;
  complexityNote: string;
  formulas: FormulaItem[];
  widgetType: NodeStructuredContent["visualization"]["widgetType"];
  visCaption: string;
  visSteps: { title: string; detail: string; tensor?: string; metric?: string }[];
  scratchCode: string;
  scratchEnv?: string;
  scratchIO?: string;
  frameworkCode: string;
  frameworkEnv?: string;
  enterpriseCode: string;
  suitable: string[];
  unsuitable: string[];
  selectionCriteria: string;
  alternatives: string[];
  pros: string[];
  cons: string[];
  bottlenecks: string[];
  troubleshooting: { symptom: string; cause: string; fix: string }[];
  bestPractices: string[];
  interview?: InterviewQuestionSpec[];
  whyQ: string;
  whyA: string;
  whatQ: string;
  whatA: string;
  whenQ: string;
  whenA: string;
  howQ: string;
  howA: string;
  projectStory: string;
  sources: SourceSeed[];
  relatedSlugs?: string[];
  alternativeSlugs?: string[];
}

export function buildNode(inp: CompactNodeInput): KnowledgeNodeSeed {
  const defaultInterview: InterviewQuestionSpec[] = inp.interview ?? [
    {
      dimension: "why",
      dimensionLabel: "为什么使用",
      question: inp.whyQ,
      standardAnswer: inp.whyA,
      projectExample: inp.projectStory,
      commonMistakes: [
        "只背诵概念定义，未结合之前方案（如旧架构或基线方法）的瓶颈进行对比。",
        "忽略显存、延迟或工程维护成本的权衡，把该技术当成银弹。",
      ],
      scoringRubric: [
        "能准确指出前代方案的核心痛点与数学/工程根因（40%）",
        "能给出可量化的收益维度与适用边界（35%）",
        "能结合具体业务场景说明引入后的架构取舍（25%）",
      ],
      followUps: [
        { q: `如果没有引入 ${inp.enTitle || inp.title}，线上系统最先暴露的瓶颈是什么？`, a: `通常首先体现在：${inp.beforeAlternative}。随着数据规模或并发上升，延迟、成本或质量稳定性会迅速恶化。` },
        { q: `它与替代方案（${inp.alternatives.slice(0, 2).join(" / ") || "传统方案"}）在收益与复杂度上如何权衡？`, a: `${inp.selectionCriteria}` },
        { q: `在什么团队或数据规模下，反而不建议过早引入？`, a: `当遇到「${inp.unsuitable[0] ?? "低频小规模场景"}」时，引入带来的工程维护与调试开销可能高于收益，应先用简单基线验证。` },
      ],
    },
    {
      dimension: "what",
      dimensionLabel: "它是什么",
      question: inp.whatQ,
      standardAnswer: inp.whatA,
      projectExample: `在技术方案评审中，我通常用输入输出张量/数据结构（${inp.input} → ${inp.output}）与核心步骤（${inp.steps.slice(0, 2).join(" → ")}）向团队讲清底层原理。`,
      commonMistakes: [
        "混淆关键超参数或公式符号的物理含义与张量维度。",
        "忽略时间/空间复杂度在长序列或大并发下的放大效应。",
      ],
      scoringRubric: [
        "准确复述核心组件与数据流转过程（40%）",
        "正确解释关键公式、复杂度与核心超参数（40%）",
        "条理清晰，能区分容易混淆的相邻概念（20%）",
      ],
      followUps: [
        { q: `请说明其核心时间复杂度与空间复杂度：${inp.timeComplexity} / ${inp.spaceComplexity}。`, a: `${inp.complexityNote}` },
        { q: `核心步骤中哪一步最容易成为数值不稳定或性能热点？`, a: `通常是「${inp.bottlenecks[0] ?? inp.steps[Math.min(1, inp.steps.length - 1)]}」，需要通过精度控制、缓存或算子融合缓解。` },
        { q: `如果让你手写最小可运行原型，最核心的 3 行逻辑是什么？`, a: `核心在于完成 ${inp.input} 到 ${inp.output} 的变换与校验，保证边界条件、维度对齐和数值稳定。` },
      ],
    },
    {
      dimension: "when",
      dimensionLabel: "何时适用",
      question: inp.whenQ,
      standardAnswer: inp.whenA,
      projectExample: inp.projectStory,
      commonMistakes: [
        "只讲适用场景，不讲不适用场景和失败案例。",
        "脱离 SLA（延迟、吞吐、成本、准确率、合规）谈选型。",
      ],
      scoringRubric: [
        "覆盖至少 2 个典型适用与 2 个不适用场景（50%）",
        "给出明确的选型判定指标与切换门槛（30%）",
        "能列举合理的替代或组合技术（20%）",
      ],
      followUps: [
        { q: `遇到 ${inp.troubleshooting[0]?.symptom ?? "效果不及预期"} 时，你会如何判断是选型问题还是实现问题？`, a: `优先排查根因：${inp.troubleshooting[0]?.cause ?? "配置与数据分布偏差"}；验证修复动作：${inp.troubleshooting[0]?.fix ?? "使用固定评测集做消融对比"}。` },
        { q: `能否与其它技术组合使用以弥补短板？`, a: `可以。${inp.relationsSummary}` },
        { q: `如何用最小成本做一次 POC 消融实验证明它真的有效？`, a: `先冻结评测集与基线指标，仅开启/关闭该模块或调整单一关键参数，同时记录质量、P95 延迟与单次成本。` },
      ],
    },
    {
      dimension: "how",
      dimensionLabel: "如何落地",
      question: inp.howQ,
      standardAnswer: inp.howA,
      projectExample: inp.projectStory,
      commonMistakes: [
        "只讲算法实现，忽略异常处理、监控指标、超时降级、权限与审计。",
        "缺乏可复现的评测基准和版本回滚机制。",
      ],
      scoringRubric: [
        "具备完整的工程链路视角（配置、容错、观测、安全）（45%）",
        "给出明确的线上监控 KPI 与排查路径（35%）",
        "体现真实项目落地细节与复盘反思（20%）",
      ],
      followUps: [
        { q: `上线后你会重点监控哪些核心指标和告警阈值？`, a: `除业务准确率外，重点监控 P50/P95/P99 延迟、错误率、资源利用率（显存/CPU/Token 成本）及异常分布漂移。` },
        { q: `生产环境发生 ${inp.troubleshooting[1]?.symptom ?? inp.troubleshooting[0]?.symptom ?? "性能抖动"} 如何快速止损与回滚？`, a: `先触发降级开关或回滚至上一已验证版本，再按「${inp.troubleshooting[1]?.fix ?? inp.troubleshooting[0]?.fix ?? "日志与链路追踪定位热点"}」做根因修复。` },
        { q: `如何保证多团队协作时的可维护性与安全性？`, a: `遵循最佳实践：${inp.bestPractices.slice(0, 2).join("；")}，并落实配置外置、权限最小化与自动化回归测试。` },
      ],
    },
  ];

  const content: NodeStructuredContent = {
    basics: {
      what: inp.what,
      whyCreated: inp.whyCreated,
      problemSolved: inp.problemSolved,
      beforeAlternative: inp.beforeAlternative,
      relationsSummary: inp.relationsSummary,
    },
    principle: {
      architecture: inp.architecture,
      mechanism: inp.mechanism,
      dataFlow: inp.dataFlow,
      inputOutput: { input: inp.input, output: inp.output },
      steps: inp.steps,
      complexity: {
        time: inp.timeComplexity,
        space: inp.spaceComplexity,
        note: inp.complexityNote,
      },
      formulas: inp.formulas,
    },
    visualization: {
      widgetType: inp.widgetType,
      title: `${inp.title} — 交互式步骤推演`,
      caption: inp.visCaption,
      linkedLab: inp.labRoute,
      steps: inp.visSteps,
    },
    code: {
      scratch: {
        title: "从零手写核心原理 (NumPy / Python)",
        env: inp.scratchEnv ?? "Python 3.11+, numpy>=1.26",
        language: "python",
        code: inp.scratchCode.trim(),
        io: inp.scratchIO ?? `输入: ${inp.input} | 输出: ${inp.output}`,
        explanation: "剥离框架封装，聚焦核心数学变换、张量维度对齐与数值稳定性处理，便于单步调试与面试手写。",
      },
      framework: {
        title: "主流框架标准实现",
        env: inp.frameworkEnv ?? "Python 3.11+, torch>=2.4 / 主流生态库",
        language: "python",
        code: inp.frameworkCode.trim(),
        io: `输入: 标准框架张量/对象 | 输出: 兼容下游模块的标准化输出`,
        explanation: "展示真实研发中常用的官方或主流开源 API 调用方式，注意参数默认值与版本兼容性。",
      },
      enterprise: {
        title: "企业级工程实现（容错/日志/校验/可观测）",
        env: "Python 3.11+, pydantic>=2.8, logging",
        language: "python",
        code: inp.enterpriseCode.trim(),
        io: "输入: 经过 Pydantic 校验的结构化请求 | 输出: 带耗时与状态码的响应对象",
        explanation: "补充输入边界校验、超时/异常兜底、结构化审计日志与耗时埋点，可直接作为生产服务封装骨架。",
      },
    },
    practice: {
      suitable: inp.suitable,
      unsuitable: inp.unsuitable,
      selectionCriteria: inp.selectionCriteria,
      alternatives: inp.alternatives,
      pros: inp.pros,
      cons: inp.cons,
      bottlenecks: inp.bottlenecks,
      troubleshooting: inp.troubleshooting,
      bestPractices: inp.bestPractices,
    },
    interview: defaultInterview,
    meta: {
      relatedSlugs: inp.relatedSlugs ?? [],
      alternativeSlugs: inp.alternativeSlugs ?? [],
      verifiedNote: "本条目依据原始论文、官方文档及主流开源实现编写；涉及版本与参数请结合下方官方参考链接核对最新变更。",
    },
  };

  return {
    domainSlug: inp.domainSlug,
    topicSlug: inp.topicSlug,
    slug: inp.slug,
    title: inp.title,
    enTitle: inp.enTitle,
    aliases: inp.aliases ?? [],
    summary: inp.summary,
    difficulty: inp.difficulty,
    estimatedMinutes: inp.estimatedMinutes,
    techVersion: inp.techVersion,
    isCore: inp.isCore ?? false,
    hasLab: Boolean(inp.labRoute),
    labRoute: inp.labRoute,
    tags: inp.tags,
    sources: inp.sources,
    content,
  };
}
