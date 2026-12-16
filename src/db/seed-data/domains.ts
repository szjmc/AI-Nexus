export interface DomainSeed {
  slug: string;
  code: string;
  name: string;
  enName: string;
  description: string;
  sortOrder: number;
  icon: string;
  color: string;
  topics: { slug: string; name: string; enName: string; description: string }[];
}

export const DOMAINS_SEED: DomainSeed[] = [
  {
    slug: "math",
    code: "01",
    name: "数学与算法基础",
    enName: "Mathematics & Algorithms",
    description: "线性代数、微积分、概率统计、信息论、优化算法与相似度度量的底层直觉与公式推导。",
    sortOrder: 1,
    icon: "Sigma",
    color: "#475569",
    topics: [
      { slug: "math-linalg-calc", name: "线代与微积分", enName: "Linear Algebra & Calculus", description: "向量、矩阵乘法、SVD、梯度与链式法则" },
      { slug: "math-prob-info", name: "概率与信息论", enName: "Probability & Info Theory", description: "贝叶斯、MLE、信息熵、交叉熵与 KL 散度" },
      { slug: "math-optim-sim", name: "优化与相似度", enName: "Optimization & Similarity", description: "SGD/AdamW 优化器与余弦/欧氏/点积度量" },
    ],
  },
  {
    slug: "ml",
    code: "02",
    name: "机器学习",
    enName: "Machine Learning",
    description: "监督/无监督学习、树模型、降维聚类、泛化理论、正则化与核心评估指标体系。",
    sortOrder: 2,
    icon: "LineChart",
    color: "#0284c7",
    topics: [
      { slug: "ml-supervised", name: "监督与树模型", enName: "Supervised & Trees", description: "线性模型、GBDT、XGBoost、LightGBM 与 SVM" },
      { slug: "ml-unsupervised", name: "聚类与降维", enName: "Clustering & PCA", description: "K-Means、DBSCAN、PCA 与特征工程" },
      { slug: "ml-eval", name: "泛化与评估", enName: "Generalization & Metrics", description: "正则化、过拟合、交叉验证、F1 与 ROC/AUC" },
    ],
  },
  {
    slug: "dl",
    code: "03",
    name: "深度学习",
    enName: "Deep Learning",
    description: "神经网络、反向传播、归一化、残差连接、Attention、Transformer 与 PyTorch 训练工程。",
    sortOrder: 3,
    icon: "Network",
    color: "#2563eb",
    topics: [
      { slug: "dl-core", name: "网络与传播机制", enName: "Core Networks", description: "MLP、激活函数、反向传播、残差与归一化" },
      { slug: "dl-attention", name: "注意力与 Transformer", enName: "Attention & Transformer", description: "Self-Attention、MHA 与 Transformer 全貌" },
      { slug: "dl-pytorch", name: "PyTorch 工程开发", enName: "PyTorch Engineering", description: "Autograd、训练循环、混合精度与调试" },
    ],
  },
  {
    slug: "llm",
    code: "04",
    name: "大语言模型 LLM",
    enName: "Large Language Models",
    description: "深入底层计算过程：分词、位置编码、GQA/MLA、KV Cache、采样、MoE、长上下文与推理模型。",
    sortOrder: 4,
    icon: "Cpu",
    color: "#4f46e5",
    topics: [
      { slug: "llm-representation", name: "分词与位置表示", enName: "Tokens & Positions", description: "BPE、Embedding、RoPE、ALiBi" },
      { slug: "llm-architecture", name: "现代架构演进", enName: "Modern Architectures", description: "GQA/MLA、SwiGLU、MoE、主流开源家族" },
      { slug: "llm-generation", name: "生成与前沿能力", enName: "Generation & Reasoning", description: "KV Cache、采样、Scaling Laws、幻觉与推理" },
    ],
  },
  {
    slug: "training",
    code: "05",
    name: "模型训练、微调与压缩",
    enName: "Training, PEFT & Compression",
    description: "Pre-training、SFT、LoRA/QLoRA、RLHF/DPO/GRPO、量化剪枝蒸馏与分布式并行训练。",
    sortOrder: 5,
    icon: "Sliders",
    color: "#7c3aed",
    topics: [
      { slug: "train-sft-peft", name: "微调与高效适配", enName: "SFT & PEFT", description: "SFT、Full FT、LoRA、QLoRA 与显存估算" },
      { slug: "train-alignment", name: "偏好对齐与 RL", enName: "Alignment & RL", description: "RLHF、PPO、DPO、GRPO 与奖励建模" },
      { slug: "train-compress-dist", name: "压缩与分布式训练", enName: "Compression & Distributed", description: "量化、蒸馏剪枝、DeepSpeed/FSDP 与并行" },
    ],
  },
  {
    slug: "prompt",
    code: "06",
    name: "Prompt 与上下文工程",
    enName: "Prompt & Context Engineering",
    description: "结构化输出、思维链、上下文压缩管理、Prompt 版本评估与注入安全防御。",
    sortOrder: 6,
    icon: "TerminalSquare",
    color: "#0d9488",
    topics: [
      { slug: "prompt-design", name: "提示词与推理模式", enName: "Prompt Design", description: "Few-shot、结构化输出、CoT 与 ReAct" },
      { slug: "prompt-context-sec", name: "上下文工程与安全", enName: "Context & Security", description: "上下文管理、版本评估与 Prompt Injection" },
    ],
  },
  {
    slug: "rag",
    code: "07",
    name: "RAG 检索增强生成",
    enName: "Retrieval-Augmented Generation",
    description: "文档解析切片、向量索引、混合检索与 RRF、Reranker、GraphRAG、Agentic RAG 与 RAGAS 评估。",
    sortOrder: 7,
    icon: "Database",
    color: "#059669",
    topics: [
      { slug: "rag-ingest", name: "解析切片与索引", enName: "Ingest & Indexing", description: "切片策略、Dense/BM25 与 HNSW/IVF 索引" },
      { slug: "rag-retrieve", name: "检索融合与重排", enName: "Retrieval & Rerank", description: "混合检索、RRF、Reranker 与 Query Rewrite" },
      { slug: "rag-advanced", name: "高级 RAG 与评估", enName: "Advanced RAG & Eval", description: "GraphRAG、Agentic RAG、权限隔离与 RAGAS" },
    ],
  },
  {
    slug: "agent",
    code: "08",
    name: "AI Agent 与多智能体",
    enName: "Agents & Multi-Agent Systems",
    description: "Agent Loop、记忆与状态 Checkpoint、多 Agent 协作模式、LangGraph 及沙箱治理。",
    sortOrder: 8,
    icon: "Workflow",
    color: "#d97706",
    topics: [
      { slug: "agent-core", name: "智能体核心范式", enName: "Agent Paradigms", description: "Agent Loop、ReAct、Plan-and-Execute 与记忆" },
      { slug: "agent-multi", name: "多智能体与框架", enName: "Multi-Agent & Frameworks", description: "Supervisor/Router/Swarm 与 LangGraph 选型" },
      { slug: "agent-harness", name: "编排治理与安全", enName: "Harness & Governance", description: "Checkpoint、HITL、沙箱、重试熔断与评估" },
    ],
  },
  {
    slug: "mcp",
    code: "09",
    name: "MCP、Skills 与工具生态",
    enName: "MCP, Skills & Tool Ecosystem",
    description: "Model Context Protocol 协议、JSON-RPC、Agent Skills、SKILL.md 渐进式披露与 A2A 协同。",
    sortOrder: 9,
    icon: "Plug",
    color: "#0891b2",
    topics: [
      { slug: "mcp-protocol", name: "MCP 协议体系", enName: "MCP Protocol", description: "Host/Client/Server、Tools/Resources/Prompts" },
      { slug: "mcp-skills-a2a", name: "Skills 与 A2A 协同", enName: "Skills & A2A", description: "SKILL.md、渐进式披露与 A2A 协议" },
    ],
  },
  {
    slug: "nl2sql",
    code: "10",
    name: "NL2SQL 与智能问数",
    enName: "NL2SQL & Data Analytics",
    description: "Schema Linking、AST 安全校验、只读权限隔离、业务指标语义层与 SQL Agent。",
    sortOrder: 10,
    icon: "Table2",
    color: "#6366f1",
    topics: [
      { slug: "nl2sql-core", name: "架构与安全治理", enName: "Architecture & Safety", description: "Schema Linking、Vanna、AST 校验与指标语义层" },
    ],
  },
  {
    slug: "multimodal",
    code: "11",
    name: "多模态 AI",
    enName: "Multimodal AI",
    description: "CLIP、ViT、VLM 图文理解、Diffusion/Flow Matching 图像生成以及 ASR/TTS 语音链路。",
    sortOrder: 11,
    icon: "Image",
    color: "#e11d48",
    topics: [
      { slug: "mm-vision-gen", name: "视觉语言与生成", enName: "Vision & Generation", description: "CLIP、ViT、VLM、Diffusion 与 Flow Matching" },
      { slug: "mm-audio", name: "语音与音视频", enName: "Audio & Speech", description: "ASR、TTS 与多模态知识库" },
    ],
  },
  {
    slug: "inference",
    code: "12",
    name: "模型推理与部署",
    enName: "Inference & Serving",
    description: "CUDA 显存、PagedAttention、Continuous Batching、FlashAttention、投机解码与 vLLM/SGLang。",
    sortOrder: 12,
    icon: "Zap",
    color: "#ea580c",
    topics: [
      { slug: "inf-kernel", name: "底层内核与调度", enName: "Kernels & Scheduling", description: "PagedAttention、FlashAttention 与投机解码" },
      { slug: "inf-serving", name: "推理引擎与网关", enName: "Engines & Gateways", description: "vLLM/SGLang、多模型网关与 TTFT/TPOT/QPS" },
    ],
  },
  {
    slug: "llmops",
    code: "13",
    name: "AI 工程化与 LLMOps",
    enName: "AI Engineering & LLMOps",
    description: "FastAPI/SSE、容器编排、Langfuse/OpenTelemetry 链路追踪、成本监控与企业级 AI 安全治理。",
    sortOrder: 13,
    icon: "ShieldCheck",
    color: "#15803d",
    topics: [
      { slug: "ops-infra", name: "工程架构与可观测", enName: "Infra & Observability", description: "FastAPI/SSE、Docker/K8s、Langfuse 与 OTel" },
      { slug: "ops-security", name: "安全治理与合规", enName: "Security & Governance", description: "RBAC/ABAC、多租户隔离、Guardrails 与审计" },
    ],
  },
];
