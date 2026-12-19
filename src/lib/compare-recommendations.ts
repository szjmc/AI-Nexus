import {
  getComparisonDimensionValue,
  getComparisonItemLabel,
  type ComparisonItem,
  type ComparisonRecord,
} from "@/lib/compare-data";

export type DecisionGroup = "场景与目标" | "规模与资源" | "治理与团队";
export type DecisionInputValue = string | string[] | number | [number, number];
export type DecisionInputKind = "single" | "multi" | "number" | "range";

type DecisionRuleEffect = DecisionImpact | "neutral";

export interface DecisionChoice {
  value: string;
  label: string;
  effects: DecisionRuleEffect[];
  reasons: string[];
}

export interface NumericBand {
  max: number;
  effects: DecisionRuleEffect[];
  reasons: string[];
}

export interface DecisionParameter {
  id: string;
  label: string;
  group: DecisionGroup;
  kind: DecisionInputKind;
  description: string;
  defaultValue: DecisionInputValue;
  options?: DecisionChoice[];
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  bands?: NumericBand[];
  /** A conditional field is shown only while its controlling choice has the selected value. */
  visibleWhen?: { parameterId: string; values: string[] };
}

export interface DecisionCombination {
  title: string;
  candidateIndexes: number[];
  rationale: string;
  boundary: string;
}

export interface ComparisonDecisionProfile {
  parameters: DecisionParameter[];
  combination?: (values: DecisionValues, comparison: ComparisonRecord) => DecisionCombination | null;
}

export type DecisionValues = Record<string, DecisionInputValue>;

export type DecisionImpact = "supports" | "tradeoff";

export interface DecisionEvidence {
  parameterId: string;
  parameterLabel: string;
  selectedValue: string;
  impact: DecisionImpact;
  explanation: string;
}

export interface CandidateRecommendation {
  index: number;
  item: ComparisonItem;
  label: string;
  supportingEvidence: DecisionEvidence[];
  tradeoffs: DecisionEvidence[];
  risks: string[];
  missingInformation: string[];
}

export interface ComparisonRecommendationResult {
  values: DecisionValues;
  candidates: CandidateRecommendation[];
  hardConstraints: string[];
  uncertainty: string[];
  combination: DecisionCombination | null;
  decisionPath: string[];
}

const option = (value: string, label: string, effects: DecisionRuleEffect[], reasons: string[]): DecisionChoice => ({ value, label, effects, reasons });
const choice = (id: string, label: string, group: DecisionGroup, description: string, defaultValue: string, options: DecisionChoice[], visibleWhen?: DecisionParameter["visibleWhen"]): DecisionParameter => ({ id, label, group, kind: "single", description, defaultValue, options, visibleWhen });
const multi = (id: string, label: string, group: DecisionGroup, description: string, defaultValue: string[], options: DecisionChoice[], visibleWhen?: DecisionParameter["visibleWhen"]): DecisionParameter => ({ id, label, group, kind: "multi", description, defaultValue, options, visibleWhen });
const numeric = (id: string, label: string, group: DecisionGroup, description: string, defaultValue: number, min: number, max: number, step: number, unit: string, bands: NumericBand[], visibleWhen?: DecisionParameter["visibleWhen"]): DecisionParameter => ({ id, label, group, kind: "number", description, defaultValue, min, max, step, unit, bands, visibleWhen });
const range = (id: string, label: string, group: DecisionGroup, description: string, defaultValue: [number, number], min: number, max: number, step: number, unit: string, bands: NumericBand[], visibleWhen?: DecisionParameter["visibleWhen"]): DecisionParameter => ({ id, label, group, kind: "range", description, defaultValue, min, max, step, unit, bands, visibleWhen });
const band = (max: number, effects: DecisionRuleEffect[], reasons: string[]): NumericBand => ({ max, effects, reasons });

function hasSelection(value: DecisionInputValue | undefined, selected: string): boolean {
  return Array.isArray(value) && value.some((entry) => typeof entry === "string" && entry === selected);
}

const PROFILES: Record<string, ComparisonDecisionProfile> = {
  "langchain-vs-langgraph-vs-dify": {
    parameters: [
      choice("flow", "流程特征", "场景与目标", "选择当前最重要的控制流需求；加权依据为本专题对各方案的定位与适用场景。", "stateful", [
        option("linear", "固定线性步骤", ["supports", "supports", "supports"], ["组件链路轻量，适合固定顺序。", "能表达流程，但状态图能力可能超出当前需求。", "可视化线性编排有利于快速交付。"]),
        option("stateful", "循环、状态持久化或人工介入", ["tradeoff", "supports", "tradeoff"], ["可复用组件，但需自行补足状态管理。", "专题数据列出的 State、Checkpointer 与中断恢复直接对应此需求。", "适合标准工作流，复杂状态分支受画布抽象约束。"]),
        option("visual", "非研发人员拖拽运营流程", ["tradeoff", "tradeoff", "supports"], ["需要研发编排，不是主要优势。", "代码建模更灵活，但非技术人员直接编辑成本较高。", "可视化画布和低代码定位与该需求匹配。"]),
      ]),
      multi("requirements", "额外需求（可多选）", "场景与目标", "不同需求各自产生专题依据的支持/权衡说明；组合建议只在条件互补时出现。", ["integrations"], [
        option("integrations", "大量模型/Loader/工具集成", ["supports", "supports", "supports"], ["生态连接器覆盖面是其数据定位的一部分。", "可作为编排底座复用组件生态。", "插件可扩展，具体连接器需验证。"]),
        option("testing", "代码审查与自动化测试", ["supports", "supports", "tradeoff"], ["代码可测，但封装深度会增加排查成本。", "图结构和 State 可进行代码级测试。", "需核实当前平台测试/发布工作流。"]),
        option("ops", "业务团队需要自助发布/调试", ["tradeoff", "tradeoff", "supports"], ["核心路径仍需研发参与。", "通常由研发维护图定义。", "可视化调试面向运营参与。"]),
      ]),
      numeric("editors", "需要参与流程维护的人数", "规模与资源", "用于估计低代码协作价值；人数阈值是本决策器的可解释规则，不是外部 Benchmark。", 6, 1, 50, 1, "人", [
        band(2, ["supports", "supports", "neutral"], ["少量维护者，代码/组件库较易治理。", "小团队仍可直接维护状态图。", "低代码协作优势暂不明显。"]),
        band(8, ["neutral", "supports", "supports"], ["协作规模增长，需要统一组件抽象。", "复杂流程仍适合通过代码治理。", "更多编辑者提高可视化自助价值。"]),
        band(Infinity, ["tradeoff", "supports", "supports"], ["较多编辑者会增加应用侧治理成本。", "可由平台工程团队集中维护。", "多角色共同维护时低代码入口更有吸引力。"]),
      ]),
      choice("governance", "交付与运维偏好", "治理与团队", "从专题原有开发成本、部署复杂度与扩展性描述中选取。", "managed", [
        option("managed", "尽量少运维独立服务", ["supports", "supports", "tradeoff"], ["纯库接入，不需独立平台栈。", "纯代码运行，可沿用现有发布设施。", "需维护平台服务及其依赖。"]),
        option("platform", "接受维护完整编排平台", ["tradeoff", "tradeoff", "supports"], ["不是独立可视化平台。", "可做平台内编排，但需研发参与。", "可投入平台部署与运维，换取可视化/门户能力。"]),
        option("control", "优先代码级可控与细粒度治理", ["supports", "supports", "tradeoff"], ["抽象层次会影响深度定制。", "代码拓扑与状态策略可版本化审查。", "平台抽象对深度控制有边界。"]),
      ]),
    ],
    combination: (values) => values.flow === "stateful" && hasSelection(values.requirements, "integrations")
      ? { title: "LangChain 组件生态 + LangGraph 状态编排", candidateIndexes: [0, 1], rationale: "将可复用模型/Loader/Tool 组件放在应用层，将需要循环、状态或恢复的主流程交由图编排。", boundary: "组合是架构建议而非自动推导的运行依赖；需要按所用版本验证接口与运维边界。" }
      : null,
  },
  "function-calling-vs-mcp": {
    parameters: [
      choice("reuse", "工具复用范围", "场景与目标", "模型的工具调用接口与工具服务协议处于不同层次；按复用边界选。", "many", [
        option("single", "只在一个应用内使用", ["supports", "supports"], ["应用内绑定本地函数成本低。", "独立 Server/协议治理可能不必要。"]),
        option("many", "跨多个 Host / 团队复用", ["tradeoff", "supports"], ["各应用会重复实现集成胶水。", "标准化 Server/Client 接口更贴近跨 Host 复用目标。"]),
      ]),
      multi("toolKinds", "工具责任（可多选）", "场景与目标", "多选用于表达接口层与协议层可能协作，而非只能二选一。", ["external"], [
        option("local", "应用内纯计算函数", ["supports", "neutral"], ["本地确定性函数可直接绑定。", "协议服务化可能增加额外部署面。"]),
        option("external", "外部系统/数据源连接", ["supports", "supports"], ["需要逐个系统处理连接器。", "跨系统工具接入符合协议 Server 的复用目标。"]),
        option("model", "由模型决定何时调用", ["supports", "supports"], ["Tool Calling 是模型生成结构化工具意图的接口。", "MCP 暴露工具，但仍需 Host/模型决策调用。"]),
      ]),
      numeric("systems", "需要接入的系统数", "规模与资源", "系统数越多，重复集成或集中治理的权衡越明显。", 5, 1, 100, 1, "个", [
        band(1, ["supports", "neutral"], ["单系统、本地集成简单。", "独立协议 Server 暂无明显复用收益。"]),
        band(5, ["supports", "supports"], ["若连接器只服务一个 Host，直接集成也可行。", "系统数量已形成一定共享需求。"]),
        band(Infinity, ["tradeoff", "supports"], ["多系统下每个应用重复封装的维护成本上升。", "统一 Server/权限/版本治理更有价值。"]),
      ]),
      choice("ownership", "权限与运维归属", "治理与团队", "比较应用内函数的直接治理与独立 Server 的服务治理。", "shared", [
        option("app", "单团队应用内维护", ["supports", "neutral"], ["应用团队可直接掌握函数实现和权限。", "额外 Server 团队/运行面会增加协调。"]),
        option("shared", "平台团队统一治理工具", ["neutral", "supports"], ["应用代码容易形成重复集成。", "集中 Server 有利于共享治理，仍需独立做好鉴权与审计。"]),
      ]),
    ],
    combination: (values) => hasSelection(values.toolKinds, "model") && (values.reuse === "many" || Number(values.systems) > 3)
      ? { title: "Function Calling（模型决策） + MCP（工具连接）", candidateIndexes: [0, 1], rationale: "由模型 API 返回结构化工具调用意图，再由 Host/MCP Client 将其路由到可复用的 MCP Server。", boundary: "MCP 不替代模型 Tool Calling；身份映射、授权和工具输出校验需由 Host/Server 明确实现。" }
      : null,
  },
  "skills-vs-tools": {
    parameters: [
      multi("capability", "要解决的事（可多选）", "场景与目标", "Tools 提供可执行接口，Skills 提供 SOP/上下文；两者可组合。", ["sop"], [
        option("action", "调用 API、查库或执行动作", ["supports", "neutral"], ["明确的外部操作应落在有 Schema/权限边界的可执行接口。", "SOP 文本本身不会执行外部副作用。"]),
        option("sop", "反复遵循领域 SOP / 模板", ["neutral", "supports"], ["将长篇操作方法塞入每个工具说明不易治理。", "渐进式披露 Skill 可承载步骤、模板和参考资料。"]),
        option("both", "按照 SOP 组合多个动作", ["supports", "supports"], ["Tools/MCP 提供确定性执行接口。", "Skill 说明应如何组合调用这些接口。"]),
      ]),
      choice("frequency", "流程变化频率", "场景与目标", "反映是频繁变化的知识流程，还是稳定的接口契约。", "both", [
        option("stable", "接口稳定、强调确定性", ["supports", "supports"], ["将执行逻辑封装为有版本和校验的函数。", "纯文本 SOP 不能替代接口契约。"]),
        option("changing", "方法/指南变化频繁", ["supports", "supports"], ["把频繁变化的操作知识写入代码成本较高。", "文档化流程可通过版本控制审查更新。"]),
        option("both", "接口和业务流程都要变化", ["supports", "supports"], ["Tool 管执行，Skill 管方法，两层各自更新。", "Skill 可引用 Tool，但需同步治理工具版本。"]),
      ]),
      numeric("actions", "一个任务通常需要调用的动作数", "规模与资源", "动作数量增加时，要同时考虑接口上下文和流程可读性。", 4, 1, 30, 1, "个", [
        band(2, ["supports", "neutral"], ["少量动作直接暴露接口即可。", "单动作不一定需要独立 SOP。"]),
        band(6, ["supports", "supports"], ["动作稍多时可按任务复杂度叠加步骤说明。", "适合为重复多步操作沉淀 SOP。"]),
        band(Infinity, ["supports", "supports"], ["大量动作需要精简工具 Schema，并做好分类。", "多步骤编排知识应与原子执行接口分离。"]),
      ]),
      choice("risk", "副作用与安全要求", "治理与团队", "不把说明文本当作授权或安全边界。", "guarded", [
        option("guarded", "写入/外部副作用需强校验", ["supports", "supports"], ["工具调用可承载鉴权、参数校验、幂等与审计。", "说明可以提示流程，但不能强制执行策略。"]),
        option("read", "只读流程与知识说明为主", ["supports", "supports"], ["读取工具仍需权限校验。", "Skill 可组织只读排障/研究步骤。"]),
      ]),
    ],
    combination: (values) => hasSelection(values.capability, "both") || (hasSelection(values.capability, "action") && hasSelection(values.capability, "sop"))
      ? { title: "Tools/MCP 负责接口，Agent Skills 负责 SOP", candidateIndexes: [0, 1], rationale: "把外部系统连接、参数校验和副作用放入可治理的 Tool；将流程知识、模板与步骤放入 Skill。", boundary: "Skill 文本不能替代 API 权限、沙箱、限流和审批控制。" }
      : null,
  },
  "rag-vs-finetuning": {
    parameters: [
      choice("primary", "主要待解决问题", "场景与目标", "按专题中的技术定位和适用场景选择动态知识或稳定行为。", "dynamic", [
        option("dynamic", "最新事实、引用来源或权限过滤", ["supports", "tradeoff"], ["可从外部文档检索并在请求时注入证据。", "权重更新无法精确表达文档级实时权限。"]),
        option("behavior", "固定风格、格式或任务行为", ["supports", "supports"], ["Few-shot / Prompt 可先验证格式稳定性。", "高质量示例适合评估指令微调价值。"]),
        option("mixed", "动态知识和稳定风格都重要", ["supports", "supports"], ["RAG 可为事实提供当前证据。", "微调可尝试稳定行为，但需对数据和遗忘风险做评测。"]),
      ]),
      multi("constraints", "必须满足的约束（可多选）", "场景与目标", "把权限、更新和输出行为分别建模，组合项不代表必需同时采用。", ["citations"], [
        option("citations", "回答需引用可追溯证据", ["supports", "tradeoff"], ["可将命中的文档片段作为回答上下文。", "仅靠参数记忆无法为单条事实生成可靠来源链。"]),
        option("freshness", "知识频繁更新/支持删除", ["supports", "tradeoff"], ["更新索引或移除文档更直接。", "训练知识的精确更新/删除困难。"]),
        option("style", "语气/格式需要稳定", ["neutral", "supports"], ["Prompt 可先验证，不应假设检索就能稳定改变风格。", "稳定样例可进入受控微调与回归评测。"]),
      ]),
      numeric("examples", "可用高质量训练样本", "规模与资源", "这是样本数量的粗粒度决策阈值，不替代数据质量、覆盖度和评测集审查。", 12000, 0, 1000000, 1000, "条", [
        band(999, ["supports", "tradeoff"], ["样本量有限，先构建检索/Prompt 基线更稳妥。", "数据量不足会限制微调评估可信度。"]),
        band(9999, ["supports", "supports"], ["中等样本可进行小规模受控试验。", "可比较微调与非微调基线，但结果受数据覆盖影响。"]),
        band(Infinity, ["neutral", "supports"], ["检索仍可提供外部事实。", "更多高质量样本提高训练评测可行性，但不保证效果。"]),
      ]),
      range("freshnessRange", "知识更新频率（低-高）", "规模与资源", "范围右端选择规则分档并生成定性说明；左端保留为业务输入以供决策路径追溯。", [6, 9], 0, 10, 1, "级", [
        band(3, ["supports", "supports"], ["低更新频率时应比较维护成本。", "低更新频率允许集中管理训练版本。"]),
        band(7, ["supports", "supports"], ["更新频率上升提高外部检索价值。", "频繁重训会增加数据和发布治理成本。"]),
        band(Infinity, ["supports", "tradeoff"], ["高频事实更新更适合外置、可更新的知识源。", "不建议依赖频繁重训同步快速变化的事实。"]),
      ], { parameterId: "primary", values: ["dynamic", "mixed"] }),
      choice("privacy", "数据访问与合规边界", "治理与团队", "按专题描述的权限隔离与模型数据生命周期限制评估。", "partitioned", [
        option("partitioned", "要求文档级权限/删除", ["supports", "tradeoff"], ["检索层可将权限过滤绑定到文档/切片。", "已学进权重的单条事实难以精确删除。"]),
        option("stable", "训练集可脱敏且版本可治理", ["supports", "supports"], ["外部知识仍需检索权限设计。", "训练前脱敏、数据版本与回归评估可纳入流程。"]),
      ]),
    ],
    combination: (values) => values.primary === "mixed"
      ? { title: "RAG 提供动态事实 + 微调/Prompt 固化稳定行为", candidateIndexes: [0, 1], rationale: "将可更新、需溯源的事实放在检索侧；仅把经验证且相对稳定的格式/风格需求交给训练或提示层。", boundary: "本地微调相关曲线/显存是教学计划估算，不是真实训练；需离线评测并对照纯 RAG 与纯 Prompt 基线。" }
      : null,
  },
  "milvus-vs-qdrant-vs-pgvector": {
    parameters: [
      numeric("vectors", "向量规模", "规模与资源", "阈值取自本专题的适用场景描述，结果是规则命中而非吞吐预测。", 3000000, 10000, 1000000000, 100000, "条", [
        band(5000000, ["supports", "supports", "tradeoff"], ["专题将 pgvector 列为中小规模与既有 PG 优势方案。", "也可覆盖中小规模，需按过滤与压测需求评估。", "分布式组件可能增加小规模部署负担。"]),
        band(100000000, ["neutral", "supports", "supports"], ["接近更大规模时需验证现有 PG 索引/内存表现。", "专题描述的单机/中等集群定位匹配。", "若数据继续增长，可评估分布式扩展。"]),
        band(Infinity, ["tradeoff", "supports", "supports"], ["超大规模下需验证 PostgreSQL 水平扩展和资源。", "可服务较大规模，仍应实测集群边界。", "分布式存算分离定位更贴近超大规模。"]),
      ]),
      choice("existingDb", "当前数据基础设施", "场景与目标", "已有数据库可降低集成/运维成本，但不能替代容量测试。", "pg", [
        option("pg", "已稳定运行 PostgreSQL", ["supports", "supports", "neutral"], ["可复用现有事务、权限和运维体系。", "需新增服务与数据同步/一致性治理。", "独立向量集群仍需要集成成本。"]),
        option("dedicated", "可接受专用向量服务", ["neutral", "supports", "supports"], ["支持统一存储可以简化，但功能需核验。", "专用引擎适合将检索能力独立扩展。", "亿级目标可评估云原生集群。"]),
      ]),
      multi("retrievalNeeds", "关键检索特征（可多选）", "场景与目标", "将过滤、事务和大规模吞吐作为独立需求。", ["filters"], [
        option("filters", "复杂 Metadata 过滤", ["supports", "supports", "supports"], ["PostgreSQL SQL/RLS 可承载复杂过滤。", "专题强调 Payload Filter 能力。", "支持分区/过滤，仍需验证数据布局。"]),
        option("transactions", "向量与业务记录强一致", ["supports", "supports", "tradeoff"], ["与业务表共享 ACID 是该方案的特点。", "通常需跨存储协调一致性。", "需另行设计业务库到向量库的数据一致性。"]),
        option("scaleout", "预计亿级规模与独立扩缩容", ["tradeoff", "supports", "supports"], ["规模增长可能需要额外分片方案。", "集群可扩展，但以实际部署模式评估。", "分布式集群是该方案定位之一。"]),
      ]),
      choice("operations", "可投入的运维能力", "治理与团队", "将专题中的部署复杂度描述纳入推荐，而非假设所有团队都能运维分布式集群。", "small", [
        option("small", "小团队，尽量少新增服务", ["supports", "supports", "tradeoff"], ["复用现有 PostgreSQL 运维栈。", "单机/轻量部署相对直接。", "分布式服务的运维成本可能不合算。"]),
        option("dedicated", "有专职平台/数据库团队", ["supports", "supports", "supports"], ["仍可利用现有数据库生态。", "可独立维护专用检索引擎。", "具备 Kubernetes/集群维护能力时可承接分布式方案。"]),
      ]),
    ],
  },
  "vllm-vs-ollama-vs-sglang": {
    parameters: [
      choice("deployment", "目标部署形态", "场景与目标", "根据本专题对生产 GPU 服务与本地/端侧场景的适用描述生成定性支持/权衡说明，不计算候选总分。", "production", [
        option("production", "多用户线上 GPU 推理", ["supports", "tradeoff", "tradeoff"], ["专题将其列为通用生产高吞吐引擎。", "适合多轮/结构化输出负载；需要自有压测确认。", "单机定位不适合作为高并发集群替代。"]),
        option("agent", "多轮 Agent / 前缀复用 / JSON", ["supports", "supports", "tradeoff"], ["具有生产生态，可按真实前缀复用比例压测。", "专题指出 RadixAttention 与结构化解码特征。", "面向本地单机，不是此类生产优化重点。"]),
        option("local", "笔记本、Mac 或边缘单机", ["tradeoff", "tradeoff", "supports"], ["通常依赖独立 GPU 服务环境。", "本专题定位偏 GPU 集群。", "本地单机运行的部署路径更轻。"]),
      ]),
      range("concurrency", "同时在线请求数区间", "规模与资源", "仅作为工作负载分档，不直接换算成 QPS/时延；真实容量必须压测。", [10, 40], 1, 10000, 1, "个", [
        band(3, ["supports", "supports", "supports"], ["低并发下选择开发体验/硬件兼容性。", "可验证结构化/前缀复用收益。", "本地单机通常足够。"]),
        band(30, ["supports", "supports", "tradeoff"], ["生产候选需结合流量回放压测。", "关注前缀复用/多轮负载下的实际表现。", "应谨慎用于共享线上高并发。"]),
        band(Infinity, ["supports", "supports", "tradeoff"], ["生产调度生态是候选优势。", "可与另一生产候选进行自有数据压测。", "专题数据明确不建议其替代高并发 GPU 集群。"]),
      ]),
      choice("hardware", "当前可用硬件", "规模与资源", "架构支持范围与硬件兼容需要按具体模型、驱动和算子版本核实。", "nvidia", [
        option("nvidia", "NVIDIA GPU 集群", ["supports", "supports", "tradeoff"], ["可进入主流 GPU 推理服务对比。", "专题描述其 GPU 集群部署。", "不适合作为高并发 GPU 集群默认方案。"]),
        option("desktop", "CPU / Apple Silicon / 单机", ["tradeoff", "tradeoff", "supports"], ["需确认模型/后端硬件适配。", "生产集群不是必要前提，但仍面向 GPU。", "专题列出 CPU/Apple Silicon/GPU 混合卸载。"]),
      ]),
      choice("priority", "优先级", "治理与团队", "根据工程优先级生成可回溯的支持/权衡说明，不形成候选排名。", "ecosystem", [
        option("ecosystem", "生态成熟与通用兼容", ["supports", "supports", "tradeoff"], ["成熟通用生态是专题中的定位。", "生态强项偏特定推理特征。", "主目标是本地易用而非集群生态。"]),
        option("prefix", "前缀缓存/结构化约束", ["supports", "supports", "tradeoff"], ["也支持前缀缓存，收益需压测。", "专题强调 RadixAttention / 约束解码。", "与此生产优化优先级无直接匹配。"]),
        option("simple", "启动简单与本地操作", ["tradeoff", "tradeoff", "supports"], ["运行环境和部署复杂度更高。", "更偏生产 GPU 部署。", "单机一键使用贴合该优先级。"]),
      ]),
    ],
  },
  "mha-vs-mqa-vs-gqa-vs-mla": {
    parameters: [
      range("context", "目标上下文长度", "规模与资源", "范围右端用于选择定性规则分档；属于架构选型讨论，不预测实际吞吐。", [32000, 128000], 2048, 1000000, 1024, "Token", [
        band(16000, ["supports", "supports", "supports", "supports"], ["KV 内存压力相对小，精度/成熟度可优先。", "共享 KV 有助于降低 Decode 读写量。", "现代架构常采用的效率权衡。", "可评估，但短上下文未必需要其复杂度。"]),
        band(64000, ["neutral", "supports", "supports", "supports"], ["长上下文下需谨慎估算 KV 占用。", "极致压缩有精度/训练权衡。", "专题将其列为现代主流折中方案。", "低秩潜在压缩可作为候选，需匹配内核。"]),
        band(Infinity, ["tradeoff", "supports", "supports", "supports"], ["超长上下文的 KV 成本较高。", "极端压缩方案需核验模型质量。", "具有较成熟折中但仍需实际内存估算。", "面向超长/超大规模的压缩重点，需专用实现验证。"]),
      ]),
      choice("priority", "主要优化目标", "场景与目标", "按显存、精度保持与算子成熟度的偏好调整。", "balanced", [
        option("quality", "保留表达能力/精度优先", ["supports", "tradeoff", "supports", "supports"], ["每个 Q 头保持独立 KV。", "共享程度高，需评估精度稳定性。", "在压缩与效果间折中。", "论文报告压缩与精度，但实现依赖内核。"]),
        option("memory", "KV Cache 显存极限压缩", ["tradeoff", "supports", "supports", "supports"], ["KV Cache 占用最大。", "压缩率高，但需评估质量。", "较 MHA 显著减少 KV 头数。", "低秩压缩路线有潜力，部署支持需核实。"]),
        option("mature", "通用生态与实现成熟度", ["supports", "supports", "supports", "supports"], ["成熟基线适合对照。", "需确认训练/推理实现。", "专题列出多个主流模型采用。", "实现与内核要求更特殊。"]),
      ]),
      numeric("memory", "可用于 KV 的 GPU 显存预算", "规模与资源", "仅用于生成定性权衡说明；本表不直接估算 KV GB。", 24, 4, 512, 4, "GB", [
        band(16, ["tradeoff", "supports", "supports", "supports"], ["预算较紧时优先关注压缩。", "共享头可降低占用。", "减少 KV 头可降低占用。", "需评估潜在压缩和实现成本。"]),
        band(48, ["neutral", "supports", "supports", "supports"], ["有一定预算可保留基线比较。", "可作为低 KV 配置候选。", "在效果与内存间折中。", "需针对模型与推理内核评估。"]),
        band(Infinity, ["supports", "supports", "supports", "supports"], ["预算充足可使用简单基线。", "压缩收益可能仍有吞吐价值。", "成熟折中路线。", "可评估，但不一定值得额外实现复杂度。"]),
      ]),
      choice("implementation", "实现与硬件约束", "治理与团队", "架构支持和 TP 整除约束需对目标模型/引擎单独核验。", "standard", [
        option("standard", "使用现成模型/算子", ["supports", "supports", "supports", "supports"], ["实现最直接。", "需匹配模型架构。", "现代模型和推理栈支持较广。", "需确认 MLA 专用融合内核支持。"]),
        option("custom", "能够改造模型与专用内核", ["supports", "supports", "supports", "supports"], ["适合作为对照基线。", "可自行评估精度/性能。", "设计相对常见。", "可承担低秩注意力算子与训练部署复杂度。"]),
      ]),
    ],
  },
  "lora-vs-qlora-vs-full": {
    parameters: [
      choice("gpu", "可用训练显存档位", "规模与资源", "使用档位而非虚构设备 Benchmark；可随后打开微调实验室精算指定模型。", "24", [
        option("24", "约 24GB 单卡", ["supports", "supports", "tradeoff"], ["可能可训练适配器，需运行显存估算验证。", "4-bit 基座适合显存紧张的试验起点。", "全参训练通常受显存限制。"]),
        option("48", "约 48GB 单卡/多卡", ["supports", "supports", "tradeoff"], ["BF16 LoRA 在显存足够时较合适。", "仍可选 QLoRA 节省资源。", "是否足够取决于模型、长度、优化器和并行方式。"]),
        option("80+", "80GB 或多卡集群", ["supports", "supports", "supports"], ["适配器训练可降低迭代成本。", "仍可选 QLoRA 降低显存。", "具备集群/数据条件时可评估全参数训练。"]),
      ]),
      numeric("dataset", "高质量训练样本量", "场景与目标", "阈值来自本专题原有决策提示的粗粒度量级；不代表样本质量或训练效果保证。", 20000, 0, 1000000, 1000, "条", [
        band(4999, ["supports", "supports", "tradeoff"], ["先做参数高效实验并检查数据质量，避免全参过拟合。", "低样本+低资源组合需强正则和评测。", "专题提示小样本不适合全量更新。"]),
        band(49999, ["supports", "supports", "supports"], ["中等数据更适合先做 LoRA 基线。", "可作为节省显存的备选。", "需确认全参训练的数据规模和灾难性遗忘风险。"]),
        band(Infinity, ["supports", "supports", "supports"], ["可采用适配器降低实验与部署成本。", "可降低硬件门槛。", "大量高质量数据使全参微调值得评估，仍需多卡/数据治理。"]),
      ]),
      choice("target", "主要训练目标", "场景与目标", "区分可插拔适配、极限省显存和深度更新全部权重。", "adapter", [
        option("adapter", "轻量垂类适配 / 多任务", ["supports", "supports", "tradeoff"], ["低秩适配器体积小，可按任务切换。", "可在低显存下训练适配器。", "完整权重副本不利于轻量多任务管理。"]),
        option("memory", "单卡尽量容纳更大基座", ["supports", "supports", "tradeoff"], ["显存更充足时 BF16 通常更直接。", "NF4 基座压缩适合显存约束。", "全参权重/梯度/优化器占用大。"]),
        option("capacity", "基座权重需要深度更新", ["supports", "supports", "supports"], ["低秩更新可能无法覆盖全部变化。", "QLoRA 仍冻结基座权重。", "全量训练可更新所有参数，但成本高。"]),
      ]),
      range("sequence", "训练序列长度", "规模与资源", "较长序列提高激活显存压力；这里只生成方向性解释，具体资源估算应使用实验室。", [1024, 4096], 128, 32768, 128, "Token", [
        band(2048, ["supports", "supports", "tradeoff"], ["优先保证 LoRA 实验基线。", "量化基座更能留出激活显存。", "全参训练更容易受到激活显存约束。"]),
        band(8192, ["supports", "supports", "tradeoff"], ["需结合 checkpointing 精算。", "可作为长序列低显存起点。", "需评估训练卡数与激活内存。"]),
        band(Infinity, ["supports", "supports", "tradeoff"], ["长序列仍有适配价值，但需实验室计算。", "低比特存储不消除激活内存瓶颈。", "长序列全参训练显存与工程要求高。"]),
      ]),
      choice("validation", "数据/模型治理能力", "治理与团队", "把训练曲线与显存估算标为规划信息；真实训练必须在隔离训练栈执行。", "review", [
        option("review", "已有独立验证集与回滚流程", ["supports", "supports", "supports"], ["仍需检查适配器回归。", "量化误差也要纳入验证。", "全参数更新需要更严格遗忘与回滚验证。"]),
        option("limited", "数据治理能力有限", ["supports", "supports", "tradeoff"], ["小步实验更易控制。", "QLoRA 降低硬件成本但不降低数据风险。", "不宜在治理不足时直接全参更新。"]),
      ]),
    ],
  },
  "mainstream-llms-matrix": {
    parameters: [
      choice("language", "主要语言/任务侧重", "场景与目标", "方向性依据来自专题表中已列出的 strengths 字段，不表示统一基准排名或质量分。", "zh", [
        option("zh", "中文、代码与数学", ["tradeoff", "supports", "supports", "supports", "supports"], ["可作为国际生态对照。", "专题优势字段明确列出中文、代码和数学。", "专题优势字段列出中文与代码，尺寸/权重部署需核验。", "多语言词表较大，仍需自有语料评测。", "可作为英文/欧洲生态补充对照。"]),
        option("en", "英文通用与成熟生态", ["supports", "supports", "supports", "supports", "supports"], ["专题列出英文与全球工具生态优势。", "可与中文方案做双语评测。", "适合代码/推理对照，但需按部署成本验证。", "小尺寸效率可加入对照。", "专题列出英文生态与轻量效率。"]),
        option("small", "小尺寸/边缘部署", ["supports", "supports", "supports", "supports", "supports"], ["8B/70B 版本跨度大，选择具体尺寸。", "提供广泛参数尺寸梯度。", "需关注总参与激活参数的差异。", "专题列出 2B/9B/27B。", "轻量 7B 版本可纳入同尺寸对照。"]),
      ]),
      choice("license", "许可偏好", "治理与团队", "许可名称仅作筛选信号；使用前仍须核对具体模型仓库和条款。", "open", [
        option("open", "优先宽松、可商用许可", ["supports", "supports", "supports", "neutral", "supports"], ["Llama 社区许可含附加条件，需核验。", "多数主力尺寸 Apache 2.0，具体尺寸需核验。", "专题列出 MIT，仍应核对仓库。", "使用 Gemma Terms，需评估其约束。", "部分旗舰许可不同，应逐模型核对。"]),
        option("terms", "可接受厂商附加许可", ["supports", "supports", "supports", "supports", "supports"], ["可接受社区许可时扩大候选。", "优先核对具体参数版本条款。", "仍需核对具体模型和第三方组件许可。", "需审查 Gemma 使用条款。", "部分旗舰存在非 Apache 条款。"]),
      ]),
      range("memory", "单副本推理显存预算", "规模与资源", "表内模型尺寸跨度很大；此范围不自动映射模型到显存，只用于筛选轻量尺寸关注度。", [24, 48], 4, 512, 4, "GB", [
        band(24, ["supports", "supports", "supports", "supports", "supports"], ["选择具体小尺寸并检查量化后显存。", "有多个尺寸梯度便于筛选。", "全尺寸 V3/R1 推理负担可能较大。", "小尺寸型号适合边缘对照。", "7B 级版本便于单机基线。"]),
        band(80, ["supports", "supports", "supports", "supports", "supports"], ["可纳入 8B 级及更大候选实测。", "多种尺寸便于容量匹配。", "MoE 激活参数不等于总权重显存。", "27B 及具体量化版需估算。", "需与具体量化/上下文配置核对。"]),
        band(Infinity, ["supports", "supports", "supports", "supports", "supports"], ["大预算允许更大规格比较。", "覆盖多尺寸，需同条件评测。", "复杂 MoE/推理模型需独立估算。", "选择合适版本进行同数据评测。", "适合纳入生态/性能对照。"]),
      ]),
      multi("evaluation", "验证重点（可多选）", "场景与目标", "优先比较自己的任务指标；不将专题内不同来源的数据做统一排名。", ["quality"], [
        option("quality", "业务任务质量与中文能力", ["supports", "supports", "supports", "supports", "supports"], ["必须以目标语料验证。", "中文任务列为优势之一。", "复杂推理/代码需逐版本评估。", "需要中文目标集验证。", "纳入英语/中文对比集。"]),
        option("license", "商用/再分发许可", ["supports", "supports", "supports", "tradeoff", "supports"], ["Llama 许可附加条件需法务审查。", "多数版本 Apache，逐尺寸核对。", "专题标注 MIT，但仍按发布仓库核对。", "Terms of Use 需单独审查。", "部分版本不同许可需逐一核验。"]),
        option("context", "长上下文 / Tokenizer", ["supports", "supports", "supports", "supports", "supports"], ["专题列出 128K 上下文。", "专题列出 128K 上下文。", "专题列出 128K 上下文。", "专题列出 8K。", "专题列出 32K。"]),
      ]),
    ],
  },
  "chain-vs-workflow-vs-agent": {
    parameters: [
      choice("control", "流程控制方式", "场景与目标", "将可预先枚举与运行中动态决策区分。", "fixed", [
        option("fixed", "步骤固定、结果可预测", ["supports", "supports", "tradeoff"], ["固定顺序适合线性 Chain。", "确定性流程可用代码图表达。", "模型自主决策会增加波动。"]),
        option("branches", "有明确分支/审批/循环", ["tradeoff", "supports", "supports"], ["线性步骤难表达复杂分支。", "DAG/状态图能预定义分支与恢复。", "开放 Agent 不必然适合强合规步骤。"]),
        option("open", "下一步难预知，需要探索", ["tradeoff", "supports", "supports"], ["线性顺序不适配开放探索。", "可控制上限，但仍需动态决策能力。", "模型控流适合探索型任务，需护栏。"]),
      ]),
      numeric("steps", "典型任务步骤数", "规模与资源", "步骤数量会影响编排管理成本，不估算时延。", 6, 1, 100, 1, "步", [
        band(3, ["supports", "supports", "tradeoff"], ["少量固定步骤直接串联即可。", "状态图可能过度设计。", "Agent 决策额外复杂度不必要。"]),
        band(10, ["supports", "supports", "supports"], ["可按需要拆解为可测 Workflow。", "多节点流程适合显式编排。", "动态步骤仍需谨慎引入。"]),
        band(Infinity, ["supports", "supports", "supports"], ["线性链路过长后难维护。", "可借助图结构分层与观察。", "若步骤由任务内容决定，可试受控 Agent。"]),
      ]),
      choice("quality", "优先的系统属性", "治理与团队", "由专题中的性能/运维风险描述构造偏好。", "reliable", [
        option("reliable", "成本/时延稳定与可测试", ["supports", "supports", "tradeoff"], ["步骤确定时可预测。", "显式流程便于测试。", "动态调用会使成本和延迟波动。"]),
        option("flexible", "开放任务覆盖与工具灵活性", ["tradeoff", "supports", "supports"], ["固定链路难覆盖未知步骤。", "可显式留有动态节点。", "Agent 在护栏内可按任务选择动作。"]),
      ]),
      multi("guardrails", "已具备的护栏（可多选）", "治理与团队", "没有护栏时明确呈现动态 Agent 的运行风险，不自动禁止或淘汰该路径。", ["none"], [
        option("none", "尚无 Sandbox / max-steps / Trace", ["supports", "supports", "tradeoff"], ["简单工具仍需输入校验。", "工作流边界可显式验证。", "开放 Agent 在缺少运行护栏时风险更高。"]),
        option("limits", "有步骤上限/只读工具权限", ["supports", "supports", "supports"], ["仍需定期测试链路。", "可将上限写入 Workflow。", "基础护栏有助于受控 Agent 试点。"]),
        option("sandbox", "独立沙箱、审计和人工审批", ["neutral", "supports", "supports"], ["可用于确定性前置步骤。", "可由 Workflow 承担审批。", "具备更安全的探索环境，但仍需评估模型行为。"]),
      ]),
    ],
  },
  "dense-vs-sparse-retrieval": {
    parameters: [
      choice("queryType", "典型查询内容", "场景与目标", "以专题定位评估语义匹配和精确词法命中。", "mixed", [
        option("semantic", "自然语言改写/同义问法", ["supports", "neutral"], ["稠密语义检索可覆盖一定表述差异。", "纯词法容易受词项重合限制。"]),
        option("exact", "编号、报错码或专有名词", ["tradeoff", "supports"], ["专有词/新缩写可能需要稀疏路兜底。", "词面匹配对精确术语更直接。"]),
        option("mixed", "语义问题与精确术语混合", ["supports", "supports"], ["用于自然语言泛化。", "用于精确编号命中。"]),
      ]),
      multi("recall", "主要召回目标（可多选）", "场景与目标", "混合召回可同时保留多种通道，是否融合需结合评测集验证。", ["synonyms"], [
        option("synonyms", "同义词/跨语言泛化", ["supports", "tradeoff"], ["语义表示有助于处理表述差异。", "经典 BM25 不会自动完成跨语言语义扩展。"]),
        option("rare", "新出现的 ID / 术语", ["tradeoff", "supports"], ["对训练外的新编号需要词法补充。", "零样本词法检索可按 token 命中。"]),
        option("hybrid", "同时降低两类漏召回", ["supports", "supports"], ["可构成混合通道之一。", "可构成混合通道之一。"]),
      ]),
      numeric("corpus", "知识库文档数", "规模与资源", "规模不代表索引时延；仅影响实现/资源规划偏好。", 100000, 100, 100000000, 10000, "篇", [
        band(10000, ["supports", "supports"], ["先用低复杂度基线建立检索评测。", "倒排/BM25 无需 GPU 向量服务。"]),
        band(1000000, ["supports", "supports"], ["规模上升时关注索引与更新策略。", "两路召回都应基于线上化条件测试。"]),
        band(Infinity, ["supports", "supports"], ["需要向量基础设施和召回评测。", "倒排索引成熟，仍需压测过滤/写入。"]),
      ]),
      choice("compute", "Embedding 计算预算", "治理与团队", "若选择 Dense，Embedding 服务和向量索引要有明确部署/成本预算。", "available", [
        option("available", "可运行本地/托管 Embedding", ["supports", "supports"], ["有资源支持编码与向量索引。", "稀疏仍适合作为精确词法通道。"]),
        option("limited", "希望零 GPU/轻量起步", ["tradeoff", "supports"], ["Embedding/向量资源可能提高运维成本。", "BM25 可在 CPU 上建立基线。"]),
      ]),
    ],
    combination: (values) => values.queryType === "mixed" || hasSelection(values.recall, "hybrid")
      ? { title: "Dense + Sparse 混合召回，再通过评测选择融合策略", candidateIndexes: [0, 1], rationale: "语义通道与词法通道互补，RRF 可作为可验证的融合基线。", boundary: "本地 RRF/哈希向量教学演示不等于生产 Embedding 服务或已验证的召回收益。" }
      : null,
  },
  "bm25-vs-sparse-embedding": {
    parameters: [
      choice("vocabulary", "语料与词汇特征", "场景与目标", "按经典统计检索与学习型稀疏编码的差异加权。", "newTerms", [
        option("exact", "常见精准词/编号为主", ["supports", "supports"], ["专题将 BM25 列为零 GPU 精确词法基线。", "可提供更丰富的稀疏词权重，但需模型服务。"]),
        option("synonyms", "训练中覆盖的同义改写多", ["supports", "supports"], ["传统词法同义扩展有限。", "学习型稀疏表示可扩展词汇权重。"]),
        option("newTerms", "新缩写/内部词频繁出现", ["supports", "supports"], ["新词可通过倒排 token 命中。", "模型词汇覆盖/推理部署需核验。"]),
      ]),
      numeric("throughput", "检索请求量级", "规模与资源", "请求量仅作规划分档，实际吞吐取决于语料、过滤和硬件。", 100, 1, 100000, 100, "QPS", [
        band(50, ["supports", "supports"], ["简单基线先验证召回与索引维护。", "额外稀疏编码服务需有明确收益。"]),
        band(1000, ["supports", "supports"], ["可同时测检索延迟和编码成本。", "需要评估模型编码服务的吞吐成本。"]),
        band(Infinity, ["supports", "supports"], ["需对 BM25 索引和过滤做负载压测。", "高 QPS 下要把稀疏编码资源一并计入。"]),
      ]),
      choice("gpu", "神经编码基础设施", "治理与团队", "Sparse Embedding 需要部署/调用模型编码器；BM25 本身不依赖 GPU。", "none", [
        option("none", "尚无可复用编码服务", ["supports", "tradeoff"], ["BM25 可作为低成本可复现基线。", "新增模型服务会增加运维负担。"]),
        option("ready", "已部署 BGE-M3 / SPLADE 等服务", ["supports", "supports"], ["可以继续作为强词法基线。", "复用现有模型编码可降低新增成本。"]),
      ]),
      range("cost", "可用于编码与索引的预算", "规模与资源", "以区间上限选择定性规则分档；不推导具体云成本。", [1, 3], 0, 10, 1, "级", [
        band(2, ["supports", "tradeoff"], ["保持零训练模型依赖的 BM25。", "预算不足时难覆盖编码服务维护。"]),
        band(6, ["supports", "supports"], ["先测量同数据集的增量召回收益。", "若成本可控可开展离线对照。"]),
        band(Infinity, ["supports", "supports"], ["可用于更完整的召回方案评估。", "已有预算支持神经稀疏检索实验。"]),
      ]),
    ],
  },
  "hnsw-vs-ivf": {
    parameters: [
      numeric("vectors", "向量总量", "规模与资源", "按本专题提到的内存、规模与离线训练特征分档；不代替索引内存计算。", 5000000, 10000, 1000000000, 100000, "条", [
        band(10000000, ["supports", "supports"], ["百万至千万规模可先评估 HNSW 的低延迟与动态插入。", "IVF 训练/分桶的额外步骤未必必要。"]),
        band(100000000, ["supports", "supports"], ["需将召回、内存与更新频率放到同一评测集。", "可比较 PQ 压缩和探测桶数。"]),
        band(Infinity, ["tradeoff", "supports"], ["极大规模下 HNSW 内存占用可能较高。", "IVF-PQ 可以压缩内存，但需评估召回损失和重建策略。"]),
      ]),
      choice("updates", "数据更新频率", "场景与目标", "HNSW 支持动态插入，IVF 分布变化可能需要重建/再训练，具体依实现而定。", "frequent", [
        option("frequent", "持续增量写入", ["supports", "supports"], ["专题列为支持动态插入的适用场景。", "索引构建/更新能力需按具体库验证。"]),
        option("static", "静态或批量更新", ["supports", "supports"], ["也可支持批量建索引。", "可以离线训练聚类并批量重建。"]),
      ]),
      choice("memory", "内存预算", "规模与资源", "HNSW 通常更偏内存，IVF-PQ 压缩空间，但要接受召回/参数权衡。", "tight", [
        option("tight", "内存受限", ["tradeoff", "supports"], ["图索引内存占用可能较大。", "PQ 可显著压缩存储，需验证召回。"]),
        option("comfortable", "内存充足，优先召回/低延迟", ["supports", "supports"], ["可将图索引作为高召回低延迟候选。", "可用但不一定要牺牲精度压缩。"]),
      ]),
      choice("team", "团队能力", "治理与团队", "IVF 需要聚类/参数管理和分布漂移治理。", "small", [
        option("small", "希望少调参、低运维", ["supports", "neutral"], ["HNSW 常用参数仍需压测，但无需离线聚类训练。", "离线训练与分布监控增加流程。"]),
        option("search", "有 ANN 调优与离线重建流程", ["supports", "supports"], ["可利用现成 HNSW 经验。", "有能力治理 nlist/nprobe 与重建窗口。"]),
      ]),
    ],
  },
  "mysql-vs-postgresql": {
    parameters: [
      multi("capabilities", "目标应用能力（可多选）", "场景与目标", "把事务、向量、RLS 和复杂 JSON 查询当作可独立要求。", ["vector", "rls"], [
        option("vector", "同库承载向量检索", ["supports", "tradeoff"], ["pgvector 生态可与业务表同库。", "通常需要外挂向量系统并同步数据。"]),
        option("rls", "数据库层细粒度行权限", ["supports", "tradeoff"], ["专题列出 PostgreSQL RLS。", "需在应用/其他策略中实现权限边界。"]),
        option("oltp", "简单高并发 OLTP 点查", ["supports", "supports"], ["也能处理 OLTP，但需按现状评估。", "专题列为传统简单读写稳定场景。"]),
        option("json", "复杂 JSONB / 全文组合", ["supports", "supports"], ["专题列出 JSONB、GIN、全文与向量扩展。", "可用 JSON 数据类型，能力需对照具体查询。"]),
      ]),
      choice("existing", "现有生产基础", "规模与资源", "迁移成本通常高于新建服务选型，先识别团队既有能力。", "new", [
        option("new", "从零新建 AI 平台", ["supports", "supports"], ["同库扩展能力覆盖平台常见需求。", "若无既有约束可比较新方案。"]),
        option("mysql", "核心业务已长期运行 MySQL", ["supports", "supports"], ["迁移需要验证兼容性、工具链和回滚。", "沿用现有 DBA/运维经验可能降低风险。"]),
        option("pg", "核心业务已长期运行 PostgreSQL", ["supports", "supports"], ["沿用现有数据库并启用扩展。", "跨库复制可能增加一致性复杂度。"]),
      ]),
      numeric("vectorScale", "预计向量规模", "规模与资源", "用于判断一库多用是否值得，具体容量需结合索引与工作负载压测。", 1000000, 0, 1000000000, 100000, "条", [
        band(5000000, ["supports", "supports"], ["较小规模可先评估 pgvector 与业务表共存。", "外置专用系统可能增加运维。"]),
        band(Infinity, ["supports", "supports"], ["向量规模变大时应压测并评估专用系统。", "可分离检索负载或采用专用向量库。"]),
      ]),
      choice("ops", "运维/迁移风险偏好", "治理与团队", "不建议仅为热点技术迁移既有稳定数据库。", "reuse", [
        option("reuse", "优先减少新增组件和迁移", ["supports", "supports"], ["复用 PostgreSQL 可避免额外组件。", "沿用既有 MySQL 也是合理的风险控制。"]),
        option("features", "可投入能力验证新特性", ["supports", "supports"], ["可以测试向量/RLS/JSONB 一体化价值。", "保留现有 MySQL 并外接检索也可行。"]),
      ]),
    ],
  },
  "redis-vs-db-persistence": {
    parameters: [
      choice("loss", "重启/故障后数据丢失的容忍度", "场景与目标", "区分缓存/短期状态与事实源。", "no", [
        option("yes", "可重建或允许短时丢失", ["supports", "tradeoff"], ["可重建的热数据适合缓存/临时存储。", "持久库可能超出纯缓存需求。"]),
        option("no", "不可丢失的业务事实/审计", ["tradeoff", "supports"], ["缓存不应作为唯一事实源。", "事务与持久化更贴合事实源。"]),
      ]),
      multi("workload", "主要数据用途（可多选）", "场景与目标", "热点缓存、限流、审计、知识和账本具有不同生命周期。", ["audit"], [
        option("cache", "热缓存/短期会话", ["supports", "neutral"], ["内存数据结构适合低延迟热数据。", "可作为事实源但不必只用数据库。"]),
        option("counter", "高频计数/滑动窗口限流", ["supports", "tradeoff"], ["Redis 适合高频内存计数。", "数据库需避免承受短窗口高频写入。"]),
        option("audit", "审计日志/账单/用户事实", ["tradeoff", "supports"], ["内存缓存不应是唯一不可丢失记录。", "WAL/事务/备份更适合持久事实。"]),
      ]),
      range("latency", "单次读写延迟目标", "规模与资源", "范围上限用于选择定性说明；具体延迟由网络、部署与负载共同决定。", [1, 5], 0, 100, 1, "毫秒", [
        band(1, ["supports", "supports"], ["亚毫秒目标更适合评估 Redis。", "持久事务服务通常难以满足极低延迟。"]),
        band(5, ["supports", "supports"], ["缓存/数据库都可纳入负载测试。", "对持久事实仍应以一致性为先。"]),
        band(Infinity, ["supports", "supports"], ["允许较高延迟时优先事务和持久能力。", "数据库持久性是主要需求。"]),
      ]),
      choice("durability", "恢复与持久化要求", "治理与团队", "Redis 可配置持久化，但本题比较的是职责定位，不能仅凭产品支持断定它适合作为唯一事实源。", "strong", [
        option("strong", "需要备份、PITR、事务恢复", ["tradeoff", "supports"], ["即使启用 RDB/AOF，需验证持久性目标。", "专题列出事务、WAL 与 PITR。"]),
        option("cache", "丢失后可从事实源重建", ["supports", "supports"], ["缓存重建比复杂持久化更直接。", "可作为源数据库，也可作为缓存后端。"]),
      ]),
    ],
  },
  "pruning-vs-quantization-vs-distillation": {
    parameters: [
      choice("goal", "压缩目标", "场景与目标", "选择零/少量训练、跨尺寸迁移或结构瘦身。", "deploy", [
        option("deploy", "尽快减少显存/提高部署效率", ["supports", "supports", "tradeoff"], ["专题列为部署第一步、零重训可试。", "适用于大带小但需要数据流程。", "结构剪枝通常需恢复训练。"]),
        option("small", "把大模型能力迁移到小模型", ["tradeoff", "supports", "supports"], ["量化降低位宽但不会显著减少参数量级。", "教师-学生路径针对跨尺寸迁移。", "结构剪枝可瘦身，但通常需要恢复训练。"]),
        option("custom", "构建硬件专用结构模型", ["supports", "supports", "supports"], ["可作为推理前基线。", "可生成合成数据迁移能力。", "结构化剪枝面向定制模型尺寸。"]),
      ]),
      numeric("qualityDrop", "可接受的质量回退（0-10）", "规模与资源", "分数越低表示精度预算越保守；此范围是偏好输入而非预估精度损失。", 2, 0, 10, 1, "级", [
        band(2, ["supports", "supports", "supports"], ["以低风险 PTQ/量化基线开始并实测。", "蒸馏也有学生质量回退风险。", "剪枝恢复训练风险较高。"]),
        band(5, ["supports", "supports", "supports"], ["可对量化精度损失做校准。", "可接受学生模型与教师存在差距。", "仍需恢复训练和硬件验证。"]),
        band(Infinity, ["supports", "supports", "supports"], ["量化应先对照任务集评估。", "可投入更积极的大模型压缩实验。", "可承受剪枝后恢复训练的风险。"]),
      ]),
      choice("compute", "可投入训练资源", "规模与资源", "蒸馏与剪枝需要训练/恢复流程，量化也需按方法验证。", "low", [
        option("low", "低训练预算", ["supports", "tradeoff", "tradeoff"], ["PTQ 量化往往是低成本基线。", "蒸馏需生成/清洗数据和学生训练。", "剪枝通常需恢复训练。"]),
        option("medium", "可运行 SFT / 蒸馏试验", ["supports", "supports", "supports"], ["先试量化再叠加评测。", "具备数据与算力时可蒸馏验证。", "结构化剪枝可纳入试验。"]),
        option("high", "有持续训练/内核团队", ["supports", "supports", "supports"], ["支持部署优化基线。", "可迭代学生模型。", "可承担剪枝、恢复训练和硬件稀疏优化。"]),
      ]),
      choice("target", "部署目标", "治理与团队", "目标尺寸、许可证、推理后端支持需按目标设备确认。", "general", [
        option("general", "通用 GPU 推理", ["supports", "supports", "supports"], ["FP8/AWQ 等可纳入通用部署评估。", "需要确定学生训练/部署栈。", "需选能利用稀疏性的硬件/内核。"]),
        option("edge", "低算力边缘设备", ["supports", "supports", "supports"], ["GGUF/INT4 等可减少存储。", "更小学生模型可能有优势。", "剪枝后必须确认后端确实提速。"]),
      ]),
    ],
  },
  "single-agent-vs-multi-agent": {
    parameters: [
      choice("decomposition", "任务能否拆为独立子任务", "场景与目标", "多 Agent 的收益取决于任务分解、证据交接和子任务独立性。", "low", [
        option("low", "强共享上下文/简单问答", ["supports", "tradeoff"], ["单 Agent 可共享上下文并降低交接损耗。", "拆分会增加跨 Agent 传话与协调。"]),
        option("high", "可并行的独立调研/专职角色", ["tradeoff", "supports"], ["单一上下文可能限制并行与职责隔离。", "多角色并行适合独立证据收集。"]),
      ]),
      numeric("tools", "可用工具数量", "规模与资源", "阈值参考专题中工具数量的提示，不代表工具数一到阈值必须拆 Agent。", 8, 1, 100, 1, "个", [
        band(12, ["supports", "supports"], ["专题列出单 Agent + Skills 适合较少工具。", "拆 Agent 可能过度设计。"]),
        band(20, ["supports", "supports"], ["可先按工具职责分组并测上下文压力。", "如权限隔离/并行需求明确，可试角色拆分。"]),
        band(Infinity, ["supports", "supports"], ["工具数量多时路由和上下文管理压力增加。", "可由不同 Agent 暴露独立工具子集。"]),
      ]),
      choice("latency", "延迟与 Token 成本预算", "规模与资源", "多 Agent 的调用与状态交接可能增加延迟和成本，需实测。", "tight", [
        option("tight", "预算紧、交互要快", ["supports", "tradeoff"], ["单 Agent 通常少一层交接。", "并行可能缩短墙钟时间，但调用/Token 往往增加。"]),
        option("room", "可接受多轮/并行成本", ["supports", "supports"], ["可尝试单 Agent 基线。", "预算允许时可测试拆分带来的质量收益。"]),
      ]),
      choice("governance", "角色权限隔离", "治理与团队", "权限必须由服务/工具身份强制执行；仅把工作拆成 Agent 不自动构成安全边界。", "shared", [
        option("shared", "工具权限共享且无并行需求", ["supports", "neutral"], ["单上下文更简单。", "角色拆分未必增加实际安全性。"]),
        option("isolation", "需要专职角色/不同工具权限", ["tradeoff", "supports"], ["需在工具层实施权限。", "角色可拆分上下文并绑定不同工具子集，但不能代替服务端授权。"]),
      ]),
    ],
  },
  "langfuse-vs-langsmith": {
    parameters: [
      choice("hosting", "数据部署边界", "治理与团队", "自托管/SaaS 选择需纳入数据驻留、合规和实际合同条款。", "private", [
        option("private", "Trace/Prompt 必须留在内网", ["supports", "tradeoff"], ["开源自托管定位与此偏好匹配。", "SaaS 仅在企业合同/部署模式满足要求时再考虑。"]),
        option("saas", "允许托管 SaaS 且希望免维护", ["tradeoff", "supports"], ["需自行维护数据栈。", "托管体验可减少自运维负担。"]),
      ]),
      choice("stack", "主要开发栈", "场景与目标", "按专题说明中的框架集成侧重点生成定性支持/权衡说明，不计算总分。", "mixed", [
        option("langchain", "主要使用 LangChain / LangGraph", ["supports", "supports"], ["框架中立的 OTel 接入可评估。", "官方集成和内部 Span 调试是其专题特征。"]),
        option("mixed", "多框架混用", ["supports", "supports"], ["框架中立与 OTel 适配更贴近多栈。", "可使用但要验证非 LangChain 接入。"]),
      ]),
      numeric("team", "可投入自托管运维人力", "规模与资源", "人数只是维护能力的输入，不代表产品部署一定需要固定人数。", 2, 0, 50, 1, "人", [
        band(0, ["tradeoff", "supports"], ["需要避免额外自托管负担。", "需核对 SaaS 数据边界及企业版条款。"]),
        band(2, ["supports", "supports"], ["小团队应估算 Compose/Helm 和存储维护。", "托管可减少部分平台维护。"]),
        band(Infinity, ["supports", "supports"], ["专职平台能力可承接自托管与数据留存。", "SaaS 依然可选但自主运维有条件。"]),
      ]),
      choice("priority", "首要关注", "场景与目标", "按私有化、集成便利与平台体验生成定性支持/权衡说明，不形成候选排名。", "privacy", [
        option("privacy", "开源许可/数据留存", ["supports", "tradeoff"], ["专题列出 MIT 开源核心，可私有化。", "需确认许可、云服务和数据处理条款。"]),
        option("integration", "LangGraph 深度调试体验", ["supports", "supports"], ["可通过通用接入方式满足部分追踪。", "专题列出的官方深度集成直接对应此优先级。"]),
      ]),
    ],
  },
};

const PROFILE_ALIASES: Record<string, string> = {
  "chain-vs-workflow-vs-agent": "chain-vs-workflow-vs-agent",
};

export function getComparisonDecisionProfile(comparison: ComparisonRecord): ComparisonDecisionProfile {
  const profile = PROFILES[PROFILE_ALIASES[comparison.slug] ?? comparison.slug];
  if (profile) return profile;

  // Do not invent a generic preference profile for an unregistered topic.
  // Its candidates remain visible, but no directional recommendation is emitted.
  return { parameters: [] };
}

export function createDecisionDefaults(profile: ComparisonDecisionProfile): DecisionValues {
  return Object.fromEntries(profile.parameters.map((parameter) => [
    parameter.id,
    Array.isArray(parameter.defaultValue) ? [...parameter.defaultValue] : parameter.defaultValue,
  ]));
}

export function isDecisionParameterVisible(parameter: DecisionParameter, values: DecisionValues): boolean {
  if (!parameter.visibleWhen) return true;
  const selected = values[parameter.visibleWhen.parameterId];
  return typeof selected === "string" && parameter.visibleWhen.values.includes(selected);
}

function selectedChoices(parameter: DecisionParameter, value: DecisionInputValue): DecisionChoice[] {
  const selected = Array.isArray(value) ? value.map(String) : [String(value)];
  return (parameter.options ?? []).filter((entry) => selected.includes(entry.value));
}

function scaleValue(parameter: DecisionParameter, value: DecisionInputValue): number {
  if (Array.isArray(value)) return Number(value[1]);
  return Number(value);
}

function describeValue(parameter: DecisionParameter, value: DecisionInputValue): string {
  if (parameter.kind === "single" || parameter.kind === "multi") {
    return selectedChoices(parameter, value).map((entry) => entry.label).join("、") || "未选择";
  }
  if (Array.isArray(value)) return `${value[0]}–${value[1]}${parameter.unit ?? ""}`;
  return `${String(value)}${parameter.unit ?? ""}`;
}

function evaluateParameter(parameter: DecisionParameter, value: DecisionInputValue, candidates: CandidateRecommendation[]): void {
  const selectedValue = describeValue(parameter, value);
  const addEvidence = (index: number, impact: DecisionImpact, explanation: string) => {
    if (!explanation) return;
    const evidence: DecisionEvidence = {
      parameterId: parameter.id,
      parameterLabel: parameter.label,
      selectedValue,
      impact,
      explanation,
    };
    (impact === "supports" ? candidates[index].supportingEvidence : candidates[index].tradeoffs).push(evidence);
  };

  if (parameter.kind === "single" || parameter.kind === "multi") {
    for (const selected of selectedChoices(parameter, value)) {
      for (let index = 0; index < candidates.length; index++) {
        const impact = selected.effects[index] ?? "neutral";
        if (impact !== "neutral") addEvidence(index, impact, `${selected.label}：${selected.reasons[index] ?? ""}`);
      }
    }
    return;
  }

  const numericValue = scaleValue(parameter, value);
  const selectedBand = parameter.bands?.find((entry) => numericValue <= entry.max) ?? parameter.bands?.at(-1);
  if (!selectedBand) return;
  for (let index = 0; index < candidates.length; index++) {
    const impact = selectedBand.effects[index] ?? "neutral";
    if (impact !== "neutral") addEvidence(index, impact, `${parameter.label}：${selectedBand.reasons[index] ?? ""}`);
  }
}

function getRiskEvidence(item: ComparisonItem): string[] {
  const risks: string[] = [];
  for (const key of ["unsuitable", "opsCost", "scalability"]) {
    const value = item[key];
    if (typeof value === "string" && value.trim()) {
      const label = key === "unsuitable" ? "限制/不适用" : key === "opsCost" ? "部署/维护" : "扩展与安全";
      risks.push(`${label}：${value}`);
    }
  }
  return risks;
}

function getMissingInformation(item: ComparisonItem, comparison: ComparisonRecord): string[] {
  const missing: string[] = [];
  const hasText = (key: string) => typeof item[key] === "string" && String(item[key]).trim().length > 0;
  if (!hasText("suitable")) missing.push("专题未提供独立的适用场景说明。");
  if (!hasText("unsuitable")) missing.push("专题未提供独立的限制 / 不适用说明。");
  if (!hasText("principle")) missing.push("专题未提供独立的原理说明。");
  if (!hasText("versionNote") && !hasText("version")) missing.push("专题未提供结构化版本 / 许可字段。");
  const emptyDimensions = comparison.dimensionsJson.filter((dimension) => !getComparisonDimensionValue(item, dimension).trim());
  if (emptyDimensions.length > 0) {
    const examples = emptyDimensions.slice(0, 3).map((dimension) => dimension.label).join("、");
    missing.push(`原始矩阵有 ${emptyDimensions.length} 个维度未填写${examples ? `（${examples}${emptyDimensions.length > 3 ? "等" : ""}）` : ""}。`);
  }
  return missing;
}

export function recommendComparison(
  comparison: ComparisonRecord,
  values: DecisionValues,
): ComparisonRecommendationResult {
  const profile = getComparisonDecisionProfile(comparison);
  const candidates: CandidateRecommendation[] = comparison.itemsJson.map((item, index) => ({
    index,
    item,
    label: getComparisonItemLabel(item, index),
    supportingEvidence: [],
    tradeoffs: [],
    risks: getRiskEvidence(item),
    missingInformation: getMissingInformation(item, comparison),
  }));
  const decisionPath: string[] = [];

  for (const parameter of profile.parameters) {
    if (!isDecisionParameterVisible(parameter, values)) continue;
    const value = values[parameter.id] ?? parameter.defaultValue;
    decisionPath.push(`${parameter.label} → ${describeValue(parameter, value)}`);
    evaluateParameter(parameter, value, candidates);
  }

  return {
    values,
    candidates,
    // These profiles express qualitative preferences only. None defines an
    // executable eligibility predicate, so candidates are never auto-excluded.
    hardConstraints: ["此专题参数 Schema 未定义可自动判定的硬性准入条件；没有根据偏好输入自动淘汰任何候选。"],
    uncertainty: [
      "规则解释来自本专题的编辑字段与用户输入，不是概率、客观质量分或跨供应商基准。",
      "当前没有附带目标工作负载的统一压测数据、测试条件或外部来源；上线前应补齐并复核。",
    ],
    combination: profile.combination?.(values, comparison) ?? null,
    decisionPath,
  };
}

export function formatDimensionValue(item: ComparisonItem, key: string): string {
  return typeof item[key] === "string" || typeof item[key] === "number" ? String(item[key]) : "";
}

export function getItemPositioning(item: ComparisonItem, comparison: ComparisonRecord): string {
  return formatDimensionValue(item, "positioning") || getComparisonDimensionValue(item, comparison.dimensionsJson.find((dimension) => /定位|类型|架构/.test(dimension.label)) ?? { key: "", label: "" });
}

export function getCandidateName(item: ComparisonItem, index: number): string {
  return getComparisonItemLabel(item, index);
}
