/**
 * 9 Career Learning Paths (Section 10), 12 Code Lab Templates (Section 8),
 * 4 Agent Workflow Templates (Section 4.4), and 7 Experiment Definitions.
 */

export const LEARNING_PATHS_SEED = [
  {
    slug: "ai-beginner",
    title: "AI 零基础入门",
    targetRole: "AI 初学者 / 跨行转型",
    difficulty: "beginner",
    estimatedHours: 30,
    description: "从零构建 AI 技术全局认知：掌握核心数学直觉、机器学习基础、深度学习与大模型关键原理，并亲手跑通 Transformer 与 RAG 实验。",
    outcomesJson: ["看懂矩阵、交叉熵、过拟合与 F1/AUC 核心概念", "理解 Transformer、Token、Embedding 与采样原理", "能够搭建并解释基础 RAG 问答与 Prompt 结构化输出"],
    sortOrder: 1,
    stages: [
      { stage: "阶段一 · 数学与 ML 直觉", nodes: ["matrix-svd-linalg", "bayes-mle", "cosine-similarity", "regularization-bias-variance", "roc-auc-f1"] },
      { stage: "阶段二 · 深度学习基石", nodes: ["backprop-activations", "cnn-rnn-seq2seq", "self-attention", "transformer"] },
      { stage: "阶段三 · 大模型与应用初探", nodes: ["tokenizer-bpe", "embedding", "decoding-sampling", "structured-output-prompt", "document-parsing-chunking"] },
    ],
  },
  {
    slug: "ai-app-engineer",
    title: "AI 应用开发工程师",
    targetRole: "全栈 / 后端转 AI 应用",
    difficulty: "intermediate",
    estimatedHours: 45,
    description: "聚焦企业级 LLM 应用落地全栈：Prompt 与上下文工程、生产级 RAG、LangGraph Agent、MCP/Skills、NL2SQL 与安全治理。",
    outcomesJson: ["独立设计并上线带引用溯源与权限隔离的 RAG 平台", "使用 LangGraph/MCP/Skills 构建可控可审批工作流", "掌握结构化输出、NL2SQL 安全防护与 Langfuse 可观测性"],
    sortOrder: 2,
    stages: [
      { stage: "阶段一 · LLM 与提示工程", nodes: ["tokenizer-bpe", "decoding-sampling", "structured-output-prompt", "cot-react-prompt", "context-engineering"] },
      { stage: "阶段二 · RAG 工程链路", nodes: ["document-parsing-chunking", "embedding", "hybrid-retrieval-rrf", "cross-encoder-reranker", "hallucination-mitigation", "ragas-evaluation"] },
      { stage: "阶段三 · Agent 与工具生态", nodes: ["agent-loop-react", "agent-memory-state", "langgraph-frameworks", "mcp-protocol", "agent-skills-md", "nl2sql-architecture"] },
      { stage: "阶段四 · 工程化与安全", nodes: ["observability-langfuse", "guardrails-security", "inference-metrics"] },
    ],
  },
  {
    slug: "rag-engineer",
    title: "RAG 开发工程师",
    targetRole: "RAG / 检索与知识库工程师",
    difficulty: "intermediate",
    estimatedHours: 36,
    description: "专攻企业级检索增强生成：从文档版面解析、5 大切片策略、BM25/Dense/HNSW，到 RRF、Reranker、Query Rewrite、GraphRAG 与 RAGAS。",
    outcomesJson: ["能系统诊断“没召回”与“没生成好”两类 RAG 故障", "精通 pgvector/Qdrant/Milvus 索引与多租户权限过滤", "掌握 GraphRAG、Agentic RAG 与长上下文互补架构"],
    sortOrder: 3,
    stages: [
      { stage: "阶段一 · 向量与解析切片", nodes: ["cosine-similarity", "embedding", "document-parsing-chunking", "pca-dim-reduction"] },
      { stage: "阶段二 · 索引与混合检索", nodes: ["dense-sparse-bm25", "hnsw-vector-index", "hybrid-retrieval-rrf", "query-rewrite-hyde"] },
      { stage: "阶段三 · 精排与高级范式", nodes: ["cross-encoder-reranker", "long-context", "graphrag-agentic-rag", "clip-vit-vlm"] },
      { stage: "阶段四 · 评估与可靠性", nodes: ["hallucination-mitigation", "ragas-evaluation", "guardrails-security"] },
    ],
  },
  {
    slug: "agent-engineer",
    title: "Agent 开发工程师",
    targetRole: "智能体 / 数字员工工程师",
    difficulty: "advanced",
    estimatedHours: 40,
    description: "深入可控多智能体系统：Agent Loop、记忆与 Checkpoint、Supervisor/Router/Swarm、LangGraph、MCP、Skills、A2A 与沙箱 Harness。",
    outcomesJson: ["清晰界定 Chain / Workflow / Agent 边界并避免过度设计", "基于 Checkpoint 实现异步 HITL 人工审批与故障恢复", "协同 MCP、Agent Skills 与 A2A 构建安全可扩展数字员工"],
    sortOrder: 4,
    stages: [
      { stage: "阶段一 · 范式与上下文", nodes: ["structured-output-prompt", "cot-react-prompt", "context-engineering", "agent-loop-react"] },
      { stage: "阶段二 · 状态与多智能体", nodes: ["agent-memory-state", "multi-agent-patterns", "langgraph-frameworks", "graphrag-agentic-rag"] },
      { stage: "阶段三 · 协议与工具生态", nodes: ["mcp-protocol", "agent-skills-md", "a2a-protocol", "nl2sql-architecture"] },
      { stage: "阶段四 · 生产治理", nodes: ["agent-harness-sandbox", "observability-langfuse", "guardrails-security"] },
    ],
  },
  {
    slug: "llm-algorithm-engineer",
    title: "大模型算法工程师",
    targetRole: "LLM Algorithm / Research Engineer",
    difficulty: "advanced",
    estimatedHours: 60,
    description: "直击大模型底层数学与架构源码：SDPA、MHA/GQA/MLA、RoPE、RMSNorm、SwiGLU、MoE、Scaling Laws、RLHF/DPO/GRPO 与 FlashAttention。",
    outcomesJson: ["能从零手写 Multi-Head Attention、RoPE、RMSNorm 与 LoRA", "精准对比 Llama / Qwen / DeepSeek / Gemma / Mistral 架构细节", "理解 RLVR/GRPO 推理模型训练与 FlashAttention IO 感知优化"],
    sortOrder: 5,
    stages: [
      { stage: "阶段一 · 数学与核心算子", nodes: ["matrix-svd-linalg", "cross-entropy-kl", "adam-adamw", "backprop-activations", "residual-dropout"] },
      { stage: "阶段二 · Transformer 与现代架构", nodes: ["transformer", "self-attention", "multi-head-attention", "mha-mqa-gqa-mla", "rope-position-encoding", "rmsnorm", "swiglu-ffn", "moe"] },
      { stage: "阶段三 · 训练对齐与前沿", nodes: ["encoder-decoder-architectures", "mainstream-llm-architectures", "scaling-laws", "long-context", "rlhf-dpo-grpo", "reasoning-test-time-compute"] },
      { stage: "阶段四 · 高效计算与推理", nodes: ["flashattention", "kv-cache", "deepspeed-fsdp", "pytorch-training-loop"] },
    ],
  },
  {
    slug: "llm-finetune-engineer",
    title: "大模型微调工程师",
    targetRole: "Post-training / 微调算法工程师",
    difficulty: "advanced",
    estimatedHours: 42,
    description: "掌握工业级后训练与模型压缩：数据清洗去重、CPT/SFT、LoRA/QLoRA、DPO/GRPO、显存估算、DeepSpeed/FSDP 及量化蒸馏。",
    outcomesJson: ["准确手算 7B~70B 全量与 LoRA/QLoRA 显存并排查 OOM", "规避灾难性遗忘、数据污染与 Chat Template 不一致坑点", "打通「数据清洗 → 微调 → 评估 → 量化 → vLLM 发布」闭环"],
    sortOrder: 6,
    stages: [
      { stage: "阶段一 · 训练底座", nodes: ["pytorch-training-loop", "adam-adamw", "tokenizer-bpe", "vram-estimation"] },
      { stage: "阶段二 · SFT 与 PEFT", nodes: ["sft-pretraining", "lora-qlora", "swiglu-ffn", "deepspeed-fsdp"] },
      { stage: "阶段三 · 对齐与压缩", nodes: ["rlhf-dpo-grpo", "quantization-int4-fp8", "distillation-pruning", "mainstream-llm-architectures"] },
    ],
  },
  {
    slug: "ai-inference-engineer",
    title: "AI 推理部署工程师",
    targetRole: "AI Infra / 推理优化工程师",
    difficulty: "advanced",
    estimatedHours: 40,
    description: "压榨每一分 GPU 算力与带宽：KV Cache、GQA/MLA、PagedAttention、Continuous Batching、FlashAttention、投机解码、vLLM/SGLang 与网关压测。",
    outcomesJson: ["熟练进行 GPU 显存与 Roofline TTFT/TPOT 容量规划", "部署调优 vLLM/SGLang（Prefix Caching / Chunked Prefill / Quant）", "设计多模型网关、前缀亲和路由、熔断降级与 Goodput 压测"],
    sortOrder: 7,
    stages: [
      { stage: "阶段一 · 瓶颈分析", nodes: ["kv-cache", "mha-mqa-gqa-mla", "vram-estimation", "decoding-sampling", "moe"] },
      { stage: "阶段二 · 内核与调度", nodes: ["pagedattention-continuous-batching", "flashattention", "speculative-decoding", "quantization-int4-fp8"] },
      { stage: "阶段三 · 引擎与集群", nodes: ["vllm-sglang", "inference-metrics", "observability-langfuse", "dsa-for-ai"] },
    ],
  },
  {
    slug: "ai-system-architect",
    title: "AI 系统架构师",
    targetRole: "AI 解决方案 / 系统架构师",
    difficulty: "expert",
    estimatedHours: 55,
    description: "从全局业务与成本视角做理性技术选型：贯通 RAG、微调、多 Agent、多模态、推理网关、多租户安全合规与传统 ML 协同。",
    outcomesJson: ["基于 SLA 与 ROI 做出 RAG vs 微调、PG vs Milvus、vLLM vs Ollama 等选型", "设计端到端多租户企业 AI 平台与纵深安全防线", "合理结合传统 GBDT/SQL 与大模型避免过度工程化"],
    sortOrder: 8,
    stages: [
      { stage: "阶段一 · 模型与算法全局观", nodes: ["mainstream-llm-architectures", "scaling-laws", "reasoning-test-time-compute", "gbdt-xgboost-lightgbm", "clip-vit-vlm"] },
      { stage: "阶段二 · 应用与编排架构", nodes: ["hybrid-retrieval-rrf", "graphrag-agentic-rag", "langgraph-frameworks", "multi-agent-patterns", "mcp-protocol", "a2a-protocol", "nl2sql-architecture"] },
      { stage: "阶段三 · 基础设施与治理", nodes: ["vllm-sglang", "inference-metrics", "observability-langfuse", "guardrails-security", "agent-harness-sandbox"] },
    ],
  },
  {
    slug: "ai-interview-sprint",
    title: "AI 技术面试冲刺",
    targetRole: "社招 / 校招求职者",
    difficulty: "intermediate",
    estimatedHours: 28,
    description: "聚焦高频核心面试考点，配合「面试训练」四维递进追问与 6 大企业级项目讲解框架，快速查漏补缺。",
    outcomesJson: ["3 分钟清晰讲透 Transformer、RoPE、GQA/MLA 与 KV Cache 显存", "从容应对 RAG 提准、幻觉控制、Agent 边界与 MCP vs Function Calling", "完整复盘至少 2 个企业级 AI 实战项目的难点与故障排查"],
    sortOrder: 9,
    stages: [
      { stage: "高频一 · LLM 底层必考", nodes: ["transformer", "self-attention", "mha-mqa-gqa-mla", "rope-position-encoding", "kv-cache", "mainstream-llm-architectures"] },
      { stage: "高频二 · 微调与推理必考", nodes: ["lora-qlora", "vram-estimation", "rlhf-dpo-grpo", "quantization-int4-fp8", "pagedattention-continuous-batching", "vllm-sglang"] },
      { stage: "高频三 · RAG 与 Agent 必考", nodes: ["document-parsing-chunking", "hybrid-retrieval-rrf", "cross-encoder-reranker", "ragas-evaluation", "agent-loop-react", "langgraph-frameworks", "mcp-protocol", "agent-skills-md"] },
    ],
  },
];

export const CODE_TEMPLATES_SEED = [
  {
    slug: "py-softmax-attention",
    title: "01. 手写 Scaled Dot-Product Attention",
    language: "python",
    category: "Transformer 底层",
    difficulty: "beginner",
    description: "使用纯 Python / math（兼容浏览器 Pyodide 与极速内置执行）实现数值稳定 Softmax 与因果掩码注意力。",
    nodeSlug: "self-attention",
    sortOrder: 1,
    guideMarkdown: `### 实验目标\n1. 实现减去最大值的数值稳定 \`softmax\`。\n2. 计算 \`QK^T / sqrt(d_k)\` 并施加下三角 Causal Mask。\n3. 验证每行注意力权重之和严格等于 \`1.0\`，且上三角未来位置为 \`0.0\`。`,
    starterCode: `import math

def softmax(row):
    m = max(row)
    exps = [math.exp(x - m) for x in row]
    s = sum(exps)
    return [round(e / s, 4) for e in exps]

def causal_attention(Q, K, V):
    L, d_k = len(Q), len(Q[0])
    scale = math.sqrt(d_k)
    weights = []
    for i in range(L):
        scores = []
        for j in range(L):
            if j > i:
                scores.append(-1e9)  # Causal Mask
            else:
                dot = sum(Q[i][t] * K[j][t] for t in range(d_k))
                scores.append(dot / scale)
        weights.append(softmax(scores))
    out = []
    for i in range(L):
        vec = [round(sum(weights[i][j] * V[j][t] for j in range(L)), 4) for t in range(len(V[0]))]
        out.append(vec)
    return weights, out

Q = [[1.0, 0.0], [0.5, 0.5], [0.0, 1.0]]
K = [[1.0, 0.0], [0.5, 0.5], [0.0, 1.0]]
V = [[10.0, 0.0], [0.0, 10.0], [5.0, 5.0]]

W, O = causal_attention(Q, K, V)
print("Attention Weights:", W)
print("Row 0 upper mask == 0:", W[0][1] == 0.0 and W[0][2] == 0.0)
print("Row 2 sum:", round(sum(W[2]), 3))
print("Output[0]:", O[0])`,
    testCode: `assert W[0][1] == 0.0 and W[0][2] == 0.0, "未来位置必须被 Mask"\nassert abs(sum(W[2]) - 1.0) < 1e-2, "Softmax 行和必须为 1"\nassert O[0] == [10.0, 0.0], "第 0 个 Token 只能看到自己"`,
    expectedOutput: "Row 0 upper mask == 0: True\nRow 2 sum: 1.0\nOutput[0]: [10.0, 0.0]",
    filesJson: [
      { name: "main.py", language: "python", content: "" },
      { name: "README.md", language: "markdown", content: "# Scaled Dot-Product Attention\n参考论文: Attention Is All You Need (2017)。\n尝试把 `j > i` 的 Mask 注释掉，观察双向 BERT 注意力权重变化。" },
    ],
  },
  {
    slug: "py-rope-rotation",
    title: "02. 实现 RoPE 旋转位置编码并验证相对位置性",
    language: "python",
    category: "Transformer 底层",
    difficulty: "intermediate",
    description: "验证 (R_m q)·(R_n k) 仅依赖于相对距离 (m - n)，与绝对位置无关。",
    nodeSlug: "rope-position-encoding",
    sortOrder: 2,
    guideMarkdown: `### 实验目标\n验证 \`m=2, n=5\` 与 \`m=10, n=13\` 具有完全相同的相对距离 \`-3\`，因此 RoPE 旋转后的点积严格相等。`,
    starterCode: `import math

def rope_2d(vec, pos, base=10000.0):
    theta = pos * (base ** 0.0) * 0.25
    c, s = math.cos(theta), math.sin(theta)
    return [vec[0] * c - vec[1] * s, vec[0] * s + vec[1] * c]

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

q, k = [1.2, -0.7], [0.4, 1.5]
d1 = dot(rope_2d(q, 2), rope_2d(k, 5))
d2 = dot(rope_2d(q, 10), rope_2d(k, 13))
diff = abs(d1 - d2)
print("dot(pos 2, 5):", round(d1, 6))
print("dot(pos 10, 13):", round(d2, 6))
print("relative_invariant:", diff < 1e-9)`,
    testCode: `assert abs(d1 - d2) < 1e-9, "相同相对距离点积应相等"`,
    expectedOutput: "relative_invariant: True",
    filesJson: [],
  },
  {
    slug: "py-rrf-fusion",
    title: "03. RAG 多路召回 RRF 倒数排名融合",
    language: "python",
    category: "RAG 检索",
    difficulty: "beginner",
    description: "实现经典 Reciprocal Rank Fusion (k=60)，合并 Dense 与 BM25 排序列表。",
    nodeSlug: "hybrid-retrieval-rrf",
    sortOrder: 3,
    guideMarkdown: `### 实验目标\n实现 \`score(d) = Σ w / (k + rank)\` 并观察同时在两路排名靠前的文档如何胜出。`,
    starterCode: `def rrf_fuse(ranked_lists, weights=None, k=60):
    scores = {}
    weights = weights or [1.0] * len(ranked_lists)
    for lst, w in zip(ranked_lists, weights):
        for rank, doc_id in enumerate(lst, start=1):
            scores[doc_id] = scores.get(doc_id, 0.0) + w / (k + rank)
    return sorted(scores.items(), key=lambda x: x[1], reverse=True)

dense_res = ["chunk_A", "chunk_B", "chunk_C", "chunk_D"]
bm25_res = ["chunk_C", "chunk_B", "chunk_E"]
fused = rrf_fuse([dense_res, bm25_res], weights=[0.6, 0.4], k=60)
for doc, sc in fused:
    print(f"{doc}: {sc:.5f}")
print("Top1:", fused[0][0])`,
    testCode: `assert fused[0][0] == "chunk_B", "两路均排第 2 的 chunk_B 应综合夺冠"`,
    expectedOutput: "Top1: chunk_B",
    filesJson: [],
  },
  {
    slug: "py-bm25-scoring",
    title: "04. Okapi BM25 稀疏检索打分",
    language: "python",
    category: "RAG 检索",
    difficulty: "intermediate",
    description: "手工计算 TF 饱和度、IDF 与文档长度归一化，理解报错码精确检索优势。",
    nodeSlug: "dense-sparse-bm25",
    sortOrder: 4,
    guideMarkdown: `### 实验目标\n验证稀有关键词 \`ERROR_504\` 因高 IDF 获得最高分。`,
    starterCode: `import math

docs = [
    ["rag", "使用", "混合", "检索", "提升", "准确率"],
    ["网关", "报错", "ERROR_504", "排查", "超时"],
    ["rag", "rag", "rag", "rag", "简介"],
]
avgdl = sum(len(d) for d in docs) / len(docs)
N = len(docs)

def bm25(query, doc, k1=1.5, b=0.75):
    score = 0.0
    for q in query:
        tf = doc.count(q)
        if tf == 0: continue
        df = sum(1 for d in docs if q in d)
        idf = math.log((N - df + 0.5) / (df + 0.5) + 1.0)
        score += idf * (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * len(doc) / avgdl))
    return round(score, 4)

scores = [bm25(["ERROR_504"], d) for d in docs]
print("Scores:", scores)
print("Best doc index:", scores.index(max(scores)))`,
    testCode: `assert scores.index(max(scores)) == 1`,
    expectedOutput: "Best doc index: 1",
    filesJson: [],
  },
  {
    slug: "py-lora-params",
    title: "05. LoRA / QLoRA 可训练参数与显存估算",
    language: "python",
    category: "微调与推理",
    difficulty: "beginner",
    description: "精确计算 Llama-3.1-8B 的全量微调静态显存与 LoRA (r=16) 参数压缩比。",
    nodeSlug: "lora-qlora",
    sortOrder: 5,
    guideMarkdown: `### 实验目标\n对比 8B 模型 BF16+FP32 AdamW 全量训练显存与 LoRA 可训练参数占比。`,
    starterCode: `layers, d_model, d_kv, d_ff = 32, 4096, 1024, 14336
total_params = 8.03e9
r = 16
# q, k, v, o, gate, up, down
per_layer = (
    r * (d_model + d_model) * 2 +
    r * (d_model + d_kv) * 2 +
    r * (d_model + d_ff) * 3
)
lora_params = per_layer * layers
ratio_pct = lora_params / total_params * 100
full_static_gb = total_params * 16 / (1024 ** 3)
print("LoRA trainable params:", f"{lora_params:,}")
print("Trainable ratio (%):", round(ratio_pct, 3))
print("Full FT static VRAM (GB):", round(full_static_gb, 1))`,
    testCode: `assert 0.4 < ratio_pct < 0.7`,
    expectedOutput: "Trainable ratio (%): 0.522",
    filesJson: [],
  },
  {
    slug: "py-kv-cache-calc",
    title: "06. KV Cache 显存计算器（MHA vs GQA）",
    language: "python",
    category: "微调与推理",
    difficulty: "beginner",
    description: "用公式计算 32K 上下文、并发 8 下的 KV Cache 显存占用。",
    nodeSlug: "kv-cache",
    sortOrder: 6,
    guideMarkdown: `### 公式\n\`2 * layers * n_kv_heads * d_head * seq_len * batch * bytes_per_elem\``,
    starterCode: `def kv_gb(layers, n_kv, d_head, seq_len, batch, bpe=2):
    return round(2 * layers * n_kv * d_head * seq_len * batch * bpe / (1024 ** 3), 2)

mha = kv_gb(32, 32, 128, 32768, 8)
gqa = kv_gb(32, 8, 128, 32768, 8)
print("MHA KV Cache (GB):", mha)
print("GQA KV Cache (GB):", gqa)
print("Saving (%):", round((1 - gqa / mha) * 100, 1))`,
    testCode: `assert gqa == 32.0 and mha == 128.0`,
    expectedOutput: "Saving (%): 75.0",
    filesJson: [],
  },
  {
    slug: "py-cosine-l2-equiv",
    title: "07. 验证 L2 归一化后余弦、点积与欧氏等价性",
    language: "python",
    category: "数学与向量",
    difficulty: "beginner",
    description: "证明单位球面向量满足 ||a-b||² = 2 - 2(a·b)。",
    nodeSlug: "cosine-similarity",
    sortOrder: 7,
    guideMarkdown: `### 结论\n向量库入库前统一 L2 归一化，查询即可用更快的点积（IP）替代余弦。`,
    starterCode: `import math

def norm(v):
    n = math.sqrt(sum(x * x for x in v))
    return [x / n for x in v]

a = norm([3.0, 4.0, 12.0])
b = norm([1.0, 2.0, 2.0])
dot = sum(x * y for x, y in zip(a, b))
l2_sq = sum((x - y) ** 2 for x, y in zip(a, b))
print("dot (== cosine):", round(dot, 6))
print("2 - 2*dot:", round(2 - 2 * dot, 6))
print("||a-b||^2:", round(l2_sq, 6))
print("equivalent:", abs(l2_sq - (2 - 2 * dot)) < 1e-9)`,
    testCode: `assert abs(l2_sq - (2 - 2 * dot)) < 1e-9`,
    expectedOutput: "equivalent: True",
    filesJson: [],
  },
  {
    slug: "py-grpo-advantage",
    title: "08. GRPO 组内相对优势与 Pass@k 计算",
    language: "python",
    category: "对齐与推理",
    difficulty: "intermediate",
    description: "复现 DeepSeekMath/R1 中 GRPO 省去 Critic 模型的组内归一化优势计算。",
    nodeSlug: "rlhf-dpo-grpo",
    sortOrder: 8,
    guideMarkdown: `### 公式\n\`A_i = (r_i - mean(r)) / (std(r) + eps)\``,
    starterCode: `import math

def grpo_adv(rewards, eps=1e-8):
    mean = sum(rewards) / len(rewards)
    var = sum((r - mean) ** 2 for r in rewards) / len(rewards)
    std = math.sqrt(var)
    return [round((r - mean) / (std + eps), 4) for r in rewards]

adv = grpo_adv([1.0, 0.0, 1.0, 0.0])
print("Advantages:", adv)
print("Sum approx 0:", abs(sum(adv)) < 1e-4)`,
    testCode: `assert adv == [1.0, -1.0, 1.0, -1.0]`,
    expectedOutput: "Advantages: [1.0, -1.0, 1.0, -1.0]",
    filesJson: [],
  },
  {
    slug: "py-react-loop",
    title: "09. 极简 ReAct Agent 循环与熔断保护",
    language: "python",
    category: "Agent 工程",
    difficulty: "intermediate",
    description: "实现带 max_steps 与工具调度的确定性 ReAct 教学循环。",
    nodeSlug: "agent-loop-react",
    sortOrder: 9,
    guideMarkdown: `### 要点\n展示公开计划、工具调用与观察结果，并设置 \`max_steps\` 防死循环。`,
    starterCode: `tools = {
    "lookup_price": lambda sku: {"SKU-1": 19.9, "SKU-2": 49.0}.get(sku, 0),
    "calc_margin": lambda price, cost: round((price - cost) / price * 100, 1),
}

def mock_decide(goal, trace):
    if len(trace) == 0:
        return {"tool": "lookup_price", "args": {"sku": "SKU-2"}}
    if len(trace) == 1:
        return {"tool": "calc_margin", "args": {"price": trace[0]["obs"], "cost": 22.0}}
    return {"finish": f"SKU-2 毛利率为 {trace[1]['obs']}%"}

trace = []
for step in range(1, 6):
    act = mock_decide("计算 SKU-2 毛利率", trace)
    if "finish" in act:
        print("FINAL:", act["finish"])
        break
    obs = tools[act["tool"]](**act["args"])
    trace.append({"step": step, "tool": act["tool"], "obs": obs})
    print(f"Step {step}: {act['tool']} -> {obs}")`,
    testCode: `assert len(trace) == 2 and trace[1]["obs"] == 55.1`,
    expectedOutput: "FINAL: SKU-2 毛利率为 55.1%",
    filesJson: [],
  },
  {
    slug: "json-mcp-schema",
    title: "10. MCP JSON-RPC 2.0 工具定义与调用报文校验",
    language: "json",
    category: "MCP 与协议",
    difficulty: "beginner",
    description: "编辑并校验标准 MCP `tools/list` 响应与 `tools/call` 请求 JSON 结构。",
    nodeSlug: "mcp-protocol",
    sortOrder: 10,
    guideMarkdown: `### 说明\n在右侧运行将执行严格 JSON 语法解析与 MCP 字段校验。`,
    starterCode: `{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "query_pod_errors",
    "arguments": {
      "service": "rag-gateway",
      "minutes": 15,
      "readonly": true
    }
  }
}`,
    testCode: "",
    expectedOutput: "JSON 校验通过 · MCP method=tools/call",
    filesJson: [],
  },
  {
    slug: "yaml-llamafactory-lora",
    title: "11. LLaMA-Factory LoRA 微调 YAML 配置校验",
    language: "yaml",
    category: "微调与推理",
    difficulty: "beginner",
    description: "编写并检查标准 Qwen2.5-7B LoRA SFT 声明式训练配置。",
    nodeSlug: "lora-qlora",
    sortOrder: 11,
    guideMarkdown: `### 检查项\n确认 \`lora_rank\`、\`lora_alpha\`、\`bf16\`、\`gradient_checkpointing\` 与 \`learning_rate\` 键名合法。`,
    starterCode: `model_name_or_path: Qwen/Qwen2.5-7B-Instruct
stage: sft
do_train: true
finetuning_type: lora
lora_rank: 16
lora_alpha: 32
lora_dropout: 0.05
lora_target: all
dataset: domain_sft_clean
cutoff_len: 4096
per_device_train_batch_size: 2
gradient_accumulation_steps: 8
learning_rate: 1.0e-4
num_train_epochs: 3
bf16: true
gradient_checkpointing: true`,
    testCode: "",
    expectedOutput: "YAML 校验通过",
    filesJson: [],
  },
  {
    slug: "sql-nl2sql-readonly",
    title: "12. NL2SQL 安全只读聚合查询",
    language: "sql",
    category: "NL2SQL 与数据",
    difficulty: "beginner",
    description: "编写并测试面向 AI Nexus 内置模拟表的只读 SELECT 查询（自动检测危险写语句）。",
    nodeSlug: "nl2sql-architecture",
    sortOrder: 12,
    guideMarkdown: `### 安全规则\n内置 SQL 沙箱仅允许只读 \`SELECT\`，尝试输入 \`DROP TABLE\` 或 \`DELETE\` 观察 AST/关键词拦截。`,
    starterCode: `SELECT domain, COUNT(*) AS node_count, AVG(estimated_minutes) AS avg_min
FROM demo_knowledge
WHERE difficulty IN ('intermediate', 'advanced')
GROUP BY domain
ORDER BY node_count DESC
LIMIT 10;`,
    testCode: "",
    expectedOutput: "SQL 只读安全校验通过",
    filesJson: [],
  },
];

export const WORKFLOW_TEMPLATES_SEED = [
  {
    slug: "tpl-rag-hitl-support",
    name: "企业 RAG + 路由 + 人工审批客服流",
    category: "客服与审批",
    description: "演示意图 Router、RAG 检索、置信度条件分支以及高风险操作的 Human Approval 暂停与恢复。",
    isTemplate: true,
    nodesJson: [
      { id: "n1", type: "nexusNode", position: { x: 40, y: 140 }, data: { nodeType: "start", label: "Start 用户输入", config: {} } },
      { id: "n2", type: "nexusNode", position: { x: 250, y: 140 }, data: { nodeType: "router", label: "意图路由 Router", config: { strategy: "关键词+语义" } } },
      { id: "n3", type: "nexusNode", position: { x: 490, y: 40 }, data: { nodeType: "rag", label: "混合检索 RAG", config: { topK: 3 } } },
      { id: "n4", type: "nexusNode", position: { x: 490, y: 170 }, data: { nodeType: "sql", label: "只读问数 SQL", config: { schema: "analytics" } } },
      { id: "n5", type: "nexusNode", position: { x: 490, y: 300 }, data: { nodeType: "human_approval", label: "高风险人工审批", config: { approverRole: "admin" } } },
      { id: "n6", type: "nexusNode", position: { x: 750, y: 140 }, data: { nodeType: "llm", label: "LLM 汇总回复", config: { model: "gpt-4o-mini (模拟)" } } },
      { id: "n7", type: "nexusNode", position: { x: 960, y: 140 }, data: { nodeType: "end", label: "End 结束", config: {} } },
    ],
    edgesJson: [
      { id: "e1", source: "n1", target: "n2" },
      { id: "e2", source: "n2", target: "n3", label: "rag" },
      { id: "e3", source: "n2", target: "n4", label: "sql" },
      { id: "e4", source: "n2", target: "n5", label: "approval" },
      { id: "e5", source: "n3", target: "n6" },
      { id: "e6", source: "n4", target: "n6" },
      { id: "e7", source: "n5", target: "n6", label: "approved" },
      { id: "e8", source: "n6", target: "n7" },
    ],
  },
  {
    slug: "tpl-mcp-ops-agent",
    name: "MCP + Skills 运维排障数字员工",
    category: "ITOps",
    description: "按渐进式披露加载 SKILL.md，通过 MCP 查询工单与监控，写操作触发人工审批。",
    isTemplate: true,
    nodesJson: [
      { id: "s", type: "nexusNode", position: { x: 40, y: 140 }, data: { nodeType: "start", label: "Start 告警接入" } },
      { id: "sk", type: "nexusNode", position: { x: 240, y: 140 }, data: { nodeType: "skills", label: "加载排障 Skill", config: { skillName: "oom-incident-triage" } } },
      { id: "mcp", type: "nexusNode", position: { x: 460, y: 140 }, data: { nodeType: "mcp", label: "MCP 查工单监控", config: { server: "ops-monitor", tool: "query_pod_errors" } } },
      { id: "ag", type: "nexusNode", position: { x: 680, y: 140 }, data: { nodeType: "agent", label: "根因诊断 Agent" } },
      { id: "ap", type: "nexusNode", position: { x: 900, y: 140 }, data: { nodeType: "human_approval", label: "重启审批确认" } },
      { id: "e", type: "nexusNode", position: { x: 1110, y: 140 }, data: { nodeType: "end", label: "End 完成" } },
    ],
    edgesJson: [
      { id: "e1", source: "s", target: "sk" },
      { id: "e2", source: "sk", target: "mcp" },
      { id: "e3", source: "mcp", target: "ag" },
      { id: "e4", source: "ag", target: "ap" },
      { id: "e5", source: "ap", target: "e" },
    ],
  },
  {
    slug: "tpl-parallel-ecommerce",
    name: "多 Agent 并行跨境电商选品决策",
    category: "电商决策",
    description: "使用 Parallel 节点同时扇出 Python 利润测算、IP 风险 RAG 与销量查询，汇总给决策 Agent。",
    isTemplate: true,
    nodesJson: [
      { id: "s", type: "nexusNode", position: { x: 30, y: 150 }, data: { nodeType: "start", label: "Start SKU 输入" } },
      { id: "p", type: "nexusNode", position: { x: 220, y: 150 }, data: { nodeType: "parallel", label: "Parallel 并行扇出" } },
      { id: "py", type: "nexusNode", position: { x: 460, y: 30 }, data: { nodeType: "python", label: "Python 利润测算" } },
      { id: "rg", type: "nexusNode", position: { x: 460, y: 150 }, data: { nodeType: "rag", label: "IP 风险 RAG" } },
      { id: "sq", type: "nexusNode", position: { x: 460, y: 270 }, data: { nodeType: "sql", label: "历史销量 SQL" } },
      { id: "ag", type: "nexusNode", position: { x: 720, y: 150 }, data: { nodeType: "llm", label: "决策汇总 LLM" } },
      { id: "e", type: "nexusNode", position: { x: 930, y: 150 }, data: { nodeType: "end", label: "End 输出报告" } },
    ],
    edgesJson: [
      { id: "e1", source: "s", target: "p" },
      { id: "e2", source: "p", target: "py" },
      { id: "e3", source: "p", target: "rg" },
      { id: "e4", source: "p", target: "sq" },
      { id: "e5", source: "py", target: "ag" },
      { id: "e6", source: "rg", target: "ag" },
      { id: "e7", source: "sq", target: "ag" },
      { id: "e8", source: "ag", target: "e" },
    ],
  },
  {
    slug: "tpl-corrective-rag",
    name: "Corrective RAG (CRAG) 自检工作流",
    category: "高级 RAG",
    description: "先读取记忆并检索知识库，通过 Condition 判断得分是否达标，达标直接生成。",
    isTemplate: true,
    nodesJson: [
      { id: "s", type: "nexusNode", position: { x: 30, y: 130 }, data: { nodeType: "start", label: "Start 问题" } },
      { id: "m", type: "nexusNode", position: { x: 220, y: 130 }, data: { nodeType: "memory", label: "读取会话记忆" } },
      { id: "r", type: "nexusNode", position: { x: 430, y: 130 }, data: { nodeType: "rag", label: "混合检索 RAG" } },
      { id: "c", type: "nexusNode", position: { x: 640, y: 130 }, data: { nodeType: "condition", label: "质量达标校验", config: { condition: "retrievalScore >= 0.6" } } },
      { id: "l", type: "nexusNode", position: { x: 870, y: 130 }, data: { nodeType: "llm", label: "带引用生成" } },
      { id: "e", type: "nexusNode", position: { x: 1070, y: 130 }, data: { nodeType: "end", label: "End" } },
    ],
    edgesJson: [
      { id: "e1", source: "s", target: "m" },
      { id: "e2", source: "m", target: "r" },
      { id: "e3", source: "r", target: "c" },
      { id: "e4", source: "c", target: "l", label: "true" },
      { id: "e5", source: "l", target: "e" },
    ],
  },
];

export const EXPERIMENTS_SEED = [
  { slug: "transformer", name: "Transformer 实验室", category: "LLM 底层", description: "从文本分词到 Q/K/V、Attention 热力图、SwiGLU 与采样输出的单步矩阵计算。" },
  { slug: "vector", name: "Embedding 与向量检索实验室", category: "向量与检索", description: "PCA 2D/3D 降维可视化、余弦/欧氏/点积对比、Top-K 检索与 HNSW 分层图搜索。" },
  { slug: "rag", name: "RAG 全链路实验室", category: "RAG 工程", description: "13 阶段 RAG 流水线实操、5 种切片策略、RRF/Rerank 与 Config A/B 并行对比。" },
  { slug: "workflow", name: "Agent 工作流实验室", category: "Agent 编排", description: "17 类节点可视化画布、条件分支、人工审批暂停恢复与 LangGraph 代码生成。" },
  { slug: "finetune", name: "模型微调实验室", category: "训练与压缩", description: "LoRA/QLoRA/Full FT 参数与显存精确计算、低秩矩阵可视化与 Loss/LR 模拟曲线。" },
  { slug: "inference", name: "模型推理实验室", category: "推理与部署", description: "KV Cache 显存计算、MHA/GQA/MLA 对比、Continuous Batching、PagedAttention 与部署配置生成。" },
  { slug: "ml", name: "神经网络与机器学习实验室", category: "ML 与数学", description: "真实 MLP 前向/反向传播决策边界、K-Means 聚类与 SGD/Momentum/AdamW 收敛赛跑。" },
];
