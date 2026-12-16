/**
 * Lightweight bilingual (Chinese + English) tokenizer, semantic concept hashing,
 * and cosine similarity utilities used across global search, chunk indexing,
 * and the Vector/RAG interactive labs.
 */

const SEMANTIC_CLUSTERS: string[][] = [
  ["transformer", "attention", "self-attention", "qkv", "query", "key", "value", "softmax", "mha", "gqa", "mqa", "mla", "注意力", "多头"],
  ["token", "tokenizer", "bpe", "wordpiece", "sentencepiece", "vocab", "embedding", "词表", "分词", "词向量"],
  ["rope", "alibi", "position", "positional", "旋转位置", "位置编码", "长上下文", "context"],
  ["norm", "rmsnorm", "layernorm", "batchnorm", "swiglu", "ffn", "residual", "归一化", "残差", "激活函数"],
  ["kv", "cache", "prefill", "decode", "pagedattention", "vllm", "sglang", "ollama", "tensorrt", "推理", "吞吐", "ttft", "tpot", "显存"],
  ["lora", "qlora", "peft", "sft", "finetune", "fine-tuning", "微调", "秩", "rank", "量化", "int4", "int8", "fp8", "gptq", "awq", "gguf", "蒸馏", "剪枝"],
  ["rlhf", "ppo", "dpo", "grpo", "reward", "对齐", "强化学习", "推理模型", "test-time"],
  ["rag", "retrieval", "chunk", "chunking", "bm25", "rrf", "rerank", "reranker", "hyde", "graphrag", "ragas", "检索", "切片", "召回", "重排", "知识库", "引用"],
  ["vector", "hnsw", "ivf", "ann", "milvus", "qdrant", "pgvector", "faiss", "cosine", "余弦", "向量", "索引", "相似度", "欧氏"],
  ["agent", "react", "langgraph", "langchain", "autogen", "crewai", "dify", "planner", "memory", "checkpoint", "hitl", "智能体", "工作流", "编排", "多智能体"],
  ["mcp", "skill", "skills", "a2a", "tool", "function", "json-rpc", "stdio", "协议", "工具调用", "渐进式披露"],
  ["sql", "nl2sql", "text-to-sql", "schema", "ast", "vanna", "数据库", "问数", "postgresql", "mysql", "redis"],
  ["matrix", "svd", "pca", "gradient", "sgd", "adam", "adamw", "entropy", "kl", "bayes", "mle", "矩阵", "梯度", "优化器", "交叉熵", "概率", "贝叶斯"],
  ["xgboost", "lightgbm", "gbdt", "svm", "kmeans", "dbscan", "roc", "auc", "f1", "决策树", "聚类", "过拟合", "正则化", "机器学习"],
  ["clip", "vit", "vlm", "diffusion", "asr", "tts", "多模态", "图像", "语音", "扩散"],
  ["docker", "kubernetes", "k8s", "langfuse", "opentelemetry", "prometheus", "guardrails", "rbac", "llmops", "部署", "监控", "安全", "脱敏", "多租户"],
  ["prompt", "cot", "few-shot", "zero-shot", "injection", "提示词", "思维链", "上下文工程"],
  ["llama", "qwen", "deepseek", "gemma", "mistral", "bert", "gpt", "t5", "moe", "scaling", "幻觉", "大模型"],
];

export const ABBREVIATION_MAP: Record<string, string[]> = {
  mha: ["multi-head attention", "多头注意力"],
  mqa: ["multi-query attention", "多查询注意力"],
  gqa: ["grouped-query attention", "分组查询注意力"],
  mla: ["multi-head latent attention", "多头潜在注意力", "deepseek"],
  rope: ["rotary position embedding", "旋转位置编码"],
  rag: ["retrieval-augmented generation", "检索增强生成"],
  rrf: ["reciprocal rank fusion", "倒数排名融合"],
  hnsw: ["hierarchical navigable small world", "向量索引"],
  lora: ["low-rank adaptation", "低秩适配", "微调"],
  qlora: ["quantized lora", "nf4", "量化微调"],
  dpo: ["direct preference optimization", "直接偏好优化"],
  ppo: ["proximal policy optimization", "强化学习"],
  grpo: ["group relative policy optimization", "群体相对策略优化"],
  mcp: ["model context protocol", "模型上下文协议"],
  a2a: ["agent2agent", "智能体协作协议"],
  hitl: ["human-in-the-loop", "人工审批", "人在回路"],
  kv: ["kv cache", "键值缓存"],
  ttft: ["time to first token", "首字延迟"],
  tpot: ["time per output token", "每token延迟"],
  moe: ["mixture of experts", "混合专家"],
  cot: ["chain-of-thought", "思维链"],
  sft: ["supervised fine-tuning", "监督微调"],
  peft: ["parameter-efficient fine-tuning", "参数高效微调"],
  vlm: ["vision-language model", "视觉语言模型"],
  svd: ["singular value decomposition", "奇异值分解"],
  pca: ["principal component analysis", "主成分分析"],
  kl: ["kullback-leibler", "kl散度"],
  nl2sql: ["text-to-sql", "智能问数"],
};

export function tokenizeBilingual(text: string): string[] {
  const lower = text.toLowerCase();
  const tokens: string[] = [];
  const englishMatches = lower.match(/[a-z0-9][a-z0-9_.\-+/]*/g) || [];
  for (const m of englishMatches) {
    tokens.push(m);
    if (m.includes("-") || m.includes("_") || m.includes("/")) {
      tokens.push(...m.split(/[-_/]+/).filter((s) => s.length > 0));
    }
  }
  const cjkRuns = lower.match(/[\u4e00-\u9fa5]+/g) || [];
  for (const run of cjkRuns) {
    for (let i = 0; i < run.length; i++) {
      tokens.push(run[i]);
      if (i + 1 < run.length) tokens.push(run.slice(i, i + 2));
      if (i + 2 < run.length) tokens.push(run.slice(i, i + 3));
    }
  }
  return tokens;
}

function fnv1a(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function normalizeVector(vec: number[]): number[] {
  let norm = 0;
  for (let i = 0; i < vec.length; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function computeTextEmbedding(
  text: string,
  dim = 48,
  modelSalt = "nexus-bge-sim"
): number[] {
  const vec = new Array<number>(dim).fill(0);
  const tokens = tokenizeBilingual(text);
  const saltHash = fnv1a(modelSalt);
  const lower = text.toLowerCase();

  // 1. Semantic concept subspace (first 18 dims when dim >= 24)
  for (let c = 0; c < SEMANTIC_CLUSTERS.length && c < dim; c++) {
    let hits = 0;
    for (const kw of SEMANTIC_CLUSTERS[c]) {
      if (lower.includes(kw)) hits += kw.length >= 4 ? 1.8 : 1.1;
    }
    if (hits > 0) {
      const targetIdx = (c + (saltHash % 5)) % dim;
      vec[targetIdx] += Math.min(hits, 6) * 2.2;
      vec[(targetIdx + 1) % dim] += Math.min(hits, 6) * 0.45 * (saltHash % 2 === 0 ? 1 : -1);
    }
  }

  // 2. Signed feature hashing for fine-grained lexical similarity
  for (const tok of tokens) {
    const h = fnv1a(tok, saltHash);
    const idx = h % dim;
    const sign = (h & 1) === 0 ? 1 : -1;
    const weight = tok.length >= 3 ? 1.0 : tok.length === 2 ? 0.65 : 0.3;
    vec[idx] += sign * weight;
  }

  return normalizeVector(vec);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom === 0 ? 0 : dot / denom;
}

export function euclideanDistance(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) sum += a[i] * b[i];
  return sum;
}

export function expandQueryTerms(query: string): string[] {
  const q = query.trim().toLowerCase();
  const terms = new Set<string>([q]);
  for (const part of q.split(/[\s,，。/?？]+/).filter(Boolean)) {
    terms.add(part);
    const expanded = ABBREVIATION_MAP[part];
    if (expanded) {
      for (const e of expanded) terms.add(e.toLowerCase());
    }
  }
  return Array.from(terms);
}
