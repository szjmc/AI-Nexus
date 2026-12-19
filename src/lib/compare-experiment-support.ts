import type { ComparisonRecord } from "@/lib/compare-data";

export type ExperimentSupportLevel = "local" | "limited" | "unsupported";
export interface ComparisonExperimentSupport {
  level: ExperimentSupportLevel;
  summary: string;
}

const EXPERIMENT_SUPPORT: Record<string, ComparisonExperimentSupport> = {
  "langchain-vs-langgraph-vs-dify": { level: "local", summary: "可执行本地组件链、状态路由和画布切片；不实例化 LangChain、LangGraph 或 Dify 服务。" },
  "function-calling-vs-mcp": { level: "limited", summary: "本地安全计算器与 MCP Fixture 可执行；不连接模型 API 或外部 MCP Server。" },
  "skills-vs-tools": { level: "limited", summary: "本地 SOP 读取与安全计算器可执行；不是生产 Skill Runtime 或 Tool 服务。" },
  "rag-vs-finetuning": { level: "limited", summary: "RAG 走本地教学引擎，微调侧仅生成资源计划；没有真实 GPU 训练。" },
  "milvus-vs-qdrant-vs-pgvector": { level: "unsupported", summary: "没有连接三种数据库的运行时；通用本地 RAG 不等于数据库候选对比。" },
  "vllm-vs-ollama-vs-sglang": { level: "limited", summary: "可执行本地模型结构 / 显存估算；不启动或 Benchmark 任一候选推理引擎。" },
  "mha-vs-mqa-vs-gqa-vs-mla": { level: "limited", summary: "可做 KV 资源敏感性估算；MLA 采用代理参数，不是其精确缓存实现。" },
  "lora-vs-qlora-vs-full": { level: "limited", summary: "可生成显存与训练计划估算；不启动真实训练任务。" },
  "mainstream-llms-matrix": { level: "unsupported", summary: "专题内模型规格未完整映射到可校验的模型配置；避免用单个估算样例代替五家候选比较。" },
  "chain-vs-workflow-vs-agent": { level: "limited", summary: "可执行确定性链路 / 路由切片；不模拟模型自主 Agent 决策或生产并发。" },
  "dense-vs-sparse-retrieval": { level: "limited", summary: "可运行本地 Dense / BM25 教学检索链路；数据与分数均不是生产召回 Benchmark。" },
  "bm25-vs-sparse-embedding": { level: "unsupported", summary: "本地没有神经稀疏编码器；仅运行 BM25 代理会构成错误的候选对比。" },
  "hnsw-vs-ivf": { level: "unsupported", summary: "本地没有 HNSW 图遍历或 IVF 聚类实现；通用检索流程不代表索引实验。" },
  "mysql-vs-postgresql": { level: "unsupported", summary: "没有真实 MySQL / PostgreSQL 连接器；本地 SQL Fixture 不用于数据库产品对比。" },
  "redis-vs-db-persistence": { level: "unsupported", summary: "没有 Redis、持久数据库或重启恢复运行时；不模拟缓存 / 持久化差异。" },
  "pruning-vs-quantization-vs-distillation": { level: "limited", summary: "量化可估算资源，其他路径仅用训练计划代理；不执行剪枝、校准或蒸馏。" },
  "single-agent-vs-multi-agent": { level: "unsupported", summary: "当前本地运行时没有多 Agent 协作、隔离上下文和并行子 Agent 能力。" },
  "langfuse-vs-langsmith": { level: "unsupported", summary: "没有连接 Langfuse / LangSmith；无法验证追踪、评估或平台功能差异。" },
};

export function getComparisonExperimentSupport(comparison: Pick<ComparisonRecord, "slug"> | string): ComparisonExperimentSupport {
  const slug = typeof comparison === "string" ? comparison : comparison.slug;
  return EXPERIMENT_SUPPORT[slug] ?? {
    level: "unsupported",
    summary: "没有为该专题登记可验证的本地实验能力；不会套用通用实验图。",
  };
}

export function getRegisteredExperimentSlugs(): string[] {
  return Object.keys(EXPERIMENT_SUPPORT);
}
