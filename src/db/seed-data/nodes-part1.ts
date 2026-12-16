import { buildNode, type KnowledgeNodeSeed, type CompactNodeInput } from "./node-builder";

const makeEnterprise = (name: string, fn: string, hint: string) => `import logging, time
from pydantic import BaseModel, Field

logger = logging.getLogger("ainexus.${name}")

class ${fn}Request(BaseModel):
    request_id: str = Field(..., min_length=4)
    payload: dict
    timeout_ms: int = Field(default=3000, ge=100, le=30000)

class ${fn}Response(BaseModel):
    ok: bool
    latency_ms: float
    data: dict | None = None
    error: str | None = None

def execute_${name}(req: ${fn}Request, core_fn) -> ${fn}Response:
    t0 = time.perf_counter()
    try:
        # ${hint}
        result = core_fn(req.payload)
        cost = round((time.perf_counter() - t0) * 1000, 2)
        logger.info("event=%s_ok req_id=%s latency_ms=%.2f", "${name}", req.request_id, cost)
        return ${fn}Response(ok=True, latency_ms=cost, data=result)
    except Exception as exc:
        cost = round((time.perf_counter() - t0) * 1000, 2)
        logger.exception("event=%s_err req_id=%s err=%s", "${name}", req.request_id, exc)
        return ${fn}Response(ok=False, latency_ms=cost, error=str(exc))`;

const specs: CompactNodeInput[] = [
  {
    domainSlug: "dl", topicSlug: "dl-attention", slug: "transformer",
    title: "Transformer 架构全景", enTitle: "Transformer Architecture",
    aliases: ["Attention Is All You Need", "变换器"],
    summary: "完全摒弃循环与卷积结构，完全依靠自注意力机制（Self-Attention）与前馈网络实现全局依赖建模与高度并行计算的现代深度学习基石。",
    difficulty: "intermediate", estimatedMinutes: 45, techVersion: "2017 原论文 / 2025 现代演进",
    isCore: true, labRoute: "/labs/transformer",
    tags: ["Transformer", "核心架构", "LLM", "Attention"],
    what: "Transformer 是由 Vaswani 等人在 2017 年论文《Attention Is All You Need》中提出的序列建模神经网络架构。它通过 Multi-Head Self-Attention 捕获序列任意两位置间的直接依赖，再经由 Position-wise FFN 进行非线性特征变换，配合残差连接与归一化堆叠而成。",
    whyCreated: "RNN/LSTM 在时间步上必须串行计算，无法充分利用 GPU 大规模并行算力；同时长序列梯度需经多步反传，极易发生梯度消失与长程信息遗忘。",
    problemSolved: "将任意两个 Token 的最大依赖路径长度从 RNN 的 O(n) 缩短至 O(1)，并支持训练阶段整段序列的完全矩阵并行计算。",
    beforeAlternative: "在 Transformer 之前，NLP 主流依赖 Seq2Seq + LSTM/GRU（辅以 Bahdanau/Luong Attention）或 1D-CNN（如 ConvS2S、WaveNet）。",
    relationsSummary: "上游依赖 Embedding、位置编码、矩阵乘法与 Softmax；内部由 Self-Attention、MHA、FFN、Residual、LayerNorm/RMSNorm 组成；下游衍生出 BERT（Encoder-only）、GPT/Llama/Qwen（Decoder-only）、T5（Encoder-Decoder）与 ViT。",
    architecture: "原始论文采用 6 层 Encoder + 6 层 Decoder 结构；现代大语言模型（如 Llama 3、Qwen2.5、DeepSeek-V3）普遍采用 Pre-Norm Decoder-only 架构，并用 RMSNorm 替代 LayerNorm、用 RoPE 替代正弦位置编码、用 SwiGLU 替代 ReLU FFN、用 GQA/MLA 替代标准 MHA。",
    mechanism: "输入 Token 序列先映射为稠密向量并注入位置信息；在每个 Block 内，先经归一化与多头自注意力完成跨 Token 信息聚合（Token Mixing），加上残差后，再经归一化与 FFN 完成通道维度非线性表达（Channel Mixing）及残差输出；最后经 LM Head 投影至词表空间输出下一个 Token 的 Logits。",
    dataFlow: ["Token IDs [B, L]", "Embedding [B, L, d]", "Pre-Norm + MHA/GQA [B, L, d]", "Residual Add", "Pre-Norm + SwiGLU FFN [B, L, d]", "Residual Add", "LM Head Logits [B, L, V]"],
    input: "Token ID 张量 [B, L]（以及可选 Attention Mask [B, 1, L, L]）",
    output: "隐状态 [B, L, d_model] 或词表 Logits [B, L, V]",
    steps: [
      "Tokenizer 分词并查 Embedding 表得到 X ∈ R^{L×d}",
      "注入位置信息（正弦/绝对位置编码，或现代架构中在 Q/K 上施加 RoPE）",
      "进入 L_layer 个 Block：H' = X + Attn(Norm(X))",
      "前馈变换与残差：H = H' + FFN(Norm(H'))",
      "Decoder 生成时通过 LM Head 得到 Logits 并使用 Temp/Top-K/Top-P 采样",
    ],
    timeComplexity: "O(L² · d + L · d²)",
    spaceComplexity: "O(L² · h + L · d)",
    complexityNote: "当序列长度 L 远大于隐藏维度 d 时（如长上下文），Attention 的 O(L²) 成为主要瓶颈；FlashAttention 可将显存复杂度降至 O(L)。",
    formulas: [
      {
        label: "Scaled Dot-Product Attention",
        latex: "\\mathrm{Attention}(Q, K, V) = \\mathrm{softmax}\\!\\left(\\frac{QK^\\top}{\\sqrt{d_k}} + M\\right) V",
        symbols: [
          { symbol: "Q, K, V", meaning: "查询、键、值矩阵，形状 [L, d_k] / [L, d_v]" },
          { symbol: "d_k", meaning: "单个注意力头的维度，除以 √d_k 抑制点积方差过大" },
          { symbol: "M", meaning: "掩码矩阵（Causal Mask 上三角填 -∞，其余为 0）" },
        ],
        example: "若 L=3, d_k=4，某行 QK^T=[2, 4, 6]，缩放后为 [1, 2, 3]，经 Softmax 得 [0.09, 0.245, 0.665]，再对 V 加权求和。",
        usage: "构成所有 Transformer 与现代 LLM 的核心上下文交互算子。",
      },
      {
        label: "Pre-Norm Block 残差更新",
        latex: "x' = x + \\mathrm{MHA}(\\mathrm{Norm}(x)), \\quad y = x' + \\mathrm{FFN}(\\mathrm{Norm}(x'))",
        symbols: [
          { symbol: "x, y", meaning: "当前 Transformer Block 的输入与输出隐状态" },
          { symbol: "Norm", meaning: "LayerNorm 或 RMSNorm（Pre-Norm 置于子层之前）" },
        ],
        example: "相比 Post-Norm（Norm(x + f(x))），Pre-Norm 保留了一条直通的无缩放残差梯度通道。",
        usage: "保障 32~120+ 层深层 LLM 训练稳定收敛，减少对精细 Warmup 的依赖。",
      },
    ],
    widgetType: "attention_mini",
    visCaption: "点击下方单步推演观察数据形状变化，或进入完整「Transformer 实验室」修改文本、Head 数与采样参数。",
    visSteps: [
      { title: "1. 分词与嵌入", detail: "将输入文本切分为子词 Token 并查表得到稠密向量矩阵。", tensor: "[B, L] → [B, L, d_model]", metric: "Vocab 32K~152K" },
      { title: "2. 位置编码 / RoPE", detail: "为无序的注意力集合运算注入绝对或相对位置关系。", tensor: "[B, L, d_model]", metric: "外推窗口 8K~128K+" },
      { title: "3. 多头自注意力 (MHA/GQA)", detail: "在多个子空间并行计算 QK^T/√d_k、Mask 与 Softmax 加权。", tensor: "[B, h, L, d_k] → [B, h, L, L]", metric: "复杂度 O(L²d)" },
      { title: "4. SwiGLU FFN 与残差", detail: "逐位置升维、门控非线性激活并降维回 d_model。", tensor: "[B, L, d] → [B, L, 8d/3] → [B, L, d]", metric: "约占 2/3 参数" },
      { title: "5. Logits 与采样输出", detail: "取末位隐状态投影至词表，经温度与 Top-K/P 采样输出下一 Token。", tensor: "[B, V]", metric: "Decode 受显存带宽限制" },
    ],
    scratchCode: `import numpy as np

def softmax(x, axis=-1):
    x_shift = x - np.max(x, axis=axis, keepdims=True)
    e = np.exp(x_shift)
    return e / np.sum(e, axis=axis, keepdims=True)

def rms_norm(x, eps=1e-6):
    return x * (1.0 / np.sqrt(np.mean(x ** 2, axis=-1, keepdims=True) + eps))

def transformer_block(x, wq, wk, wv, wo, w1, w2, causal=True):
    # x: [L, d]
    h = rms_norm(x)
    q, k, v = h @ wq, h @ wk, h @ wv
    scores = (q @ k.T) / np.sqrt(q.shape[-1])
    if causal:
        mask = np.triu(np.full_like(scores, -1e9), k=1)
        scores = scores + mask
    attn = softmax(scores) @ v
    x = x + attn @ wo
    # FFN (ReLU 简化版)
    x = x + np.maximum(0, rms_norm(x) @ w1) @ w2
    return x`,
    frameworkCode: `import torch
import torch.nn as nn

# PyTorch 2.4+ 原生支持 FlashAttention / SDPA 后端
encoder_layer = nn.TransformerEncoderLayer(
    d_model=512,
    nhead=8,
    dim_feedforward=2048,
    dropout=0.1,
    activation="gelu",
    batch_first=True,
    norm_first=True,  # Pre-Norm
)
encoder = nn.TransformerEncoder(encoder_layer, num_layers=6)
x = torch.randn(2, 32, 512)
out = encoder(x)  # [2, 32, 512]`,
    enterpriseCode: makeEnterprise("transformer_infer", "TransformerBlock", "生产环境建议使用 torch.inference_mode() 与 vLLM/SDPA"),
    suitable: ["长文本理解、生成与机器翻译等 NLP 任务", "多模态融合（ViT、CLIP、VLM、音频与视频）", "具备 GPU 并行算力的大规模预训练与微调"],
    unsuitable: ["极小样本的结构化表格分类/回归（优先 XGBoost/LightGBM）", "无 GPU 且延迟要求 <1ms 的嵌入式超轻量任务", "超长无压缩序列（如百万级原始信号点）且无法采用稀疏/线性注意力时"],
    selectionCriteria: "若数据为序列化/多模态且样本充足或可借助预训练大模型，优先选择 Transformer 家族；结构化表格数据优先 GBDT。",
    alternatives: ["Mamba / SSM（线性复杂度状态空间模型）", "RWKV（线性注意力 RNN 混合架构）", "XGBoost / LightGBM（表格数据）"],
    pros: ["训练高度并行，易于扩展至百亿/千亿参数", "任意距离依赖一步直达，语义表达能力极强", "生态极度成熟（FlashAttention、vLLM、Transformers）"],
    cons: ["标准注意力计算与显存随序列长度呈 O(L²) 增长", "缺少强归纳偏置，小数据从零训练容易过拟合", "自回归推理 Decode 阶段受 KV Cache 显存带宽限制"],
    bottlenecks: ["长上下文下的 O(L²) Attention 显存与算力开销", "Decode 阶段重复读取权重与 KV Cache 导致的 Memory-bound"],
    troubleshooting: [
      { symptom: "深层训练初期 Loss 剧烈震荡或 NaN", cause: "采用 Post-Norm 且学习率过高、缺少 Warmup 或 FP16 溢出", fix: "切换为 Pre-Norm + RMSNorm，启用 BF16 混合精度与线性 Warmup + Gradient Clipping。" },
      { symptom: "输入长度翻倍后显存暴涨 OOM", cause: "显式物化 [B, h, L, L] 注意力权重矩阵", fix: "启用 PyTorch SDPA / FlashAttention-2，训练期配合 Gradient Checkpointing。" },
    ],
    bestPractices: ["现代 LLM 设计优先 Pre-Norm + RMSNorm + RoPE + SwiGLU + GQA。", "推理部署务必开启 FlashAttention、KV Cache 与 PagedAttention。", "使用 BF16 而非 FP16 进行大模型训练以避免梯度下溢。"],
    whyQ: "为什么 Transformer 能取代 RNN/LSTM 成为大模型时代的主流基石架构？",
    whyA: "核心在于两点：1）并行化能力：RNN 按时间步串行依赖 h_t=f(h_{t-1}, x_t)，无法吃满 GPU 算力；Transformer 用矩阵乘法并行计算全序列。2）长程依赖建模：任意两 Token 路径长度从 O(n) 降到 O(1)，显著缓解梯度消失，使其完美契合 Scaling Laws。",
    whatQ: "请对比原始 Transformer 与现代开源 LLM（如 Llama 3）在 Block 结构上的 4 处关键演进。",
    whatA: "1）架构从 Encoder-Decoder 简化为 Decoder-only；2）归一化从 Post-LayerNorm 改为 Pre-RMSNorm；3）位置编码从正弦绝对编码改为 RoPE 旋转位置编码；4）激活与注意力从 ReLU+MHA 升级为 SwiGLU+GQA（DeepSeek 进一步采用 MLA）。",
    whenQ: "在哪些业务场景下不应盲目使用 Transformer / LLM？",
    whenA: "当任务是纯结构化数值表格预测（如风控评分、CTR，GBDT 往往更快更准）、确定性规则计算、或极低成本/超低延迟（<1ms）端侧边缘推理时，传统树模型、轻量 CNN 或规则引擎更具性价比。",
    howQ: "线上部署 Transformer 模型遇到长文本 OOM 和首字延迟高（TTFT）如何系统性优化？",
    howA: "1）算子层启用 FlashAttention-2/3 消除 O(L²) 显存物化；2）架构层优先选用 GQA/MLA 模型减少 KV Cache；3）调度层使用 vLLM/SGLang 开启 Chunked Prefill、Prefix Caching 与 Continuous Batching；4）必要时采用 FP8/AWQ 量化与张量并行（TP）。",
    projectStory: "在企业知识库问答平台项目中，我们将 32K 长上下文推理服务从 Hugging Face 原生 generate 迁移至 vLLM（启用 Prefix Caching 与 Chunked Prefill），系统提示词与高频文档前缀得到复用，显著改善了高并发下的长文本首字延迟与显存利用率。",
    sources: [
      { title: "Attention Is All You Need (Vaswani et al., 2017)", url: "https://arxiv.org/abs/1706.03762", sourceType: "paper", publishedDate: "2017-06" },
      { title: "PyTorch nn.Transformer Documentation", url: "https://pytorch.org/docs/stable/nn.html#transformer-layers", sourceType: "official_doc", publishedDate: "2025-01" },
    ],
    relatedSlugs: ["self-attention", "multi-head-attention", "rope-position-encoding", "swiglu-ffn", "rmsnorm"],
    alternativeSlugs: ["moe"],
  },
  {
    domainSlug: "dl", topicSlug: "dl-attention", slug: "self-attention",
    title: "Self-Attention 与 Scaled Dot-Product", enTitle: "Self-Attention & SDPA",
    aliases: ["QKV", "自注意力", "缩放点积注意力", "SDPA", "Attention Mask"],
    summary: "通过 Q/K/V 三组线性投影与缩放点积，动态计算序列内部每个 Token 对其他所有 Token 的相关性权重并加权聚合语义。",
    difficulty: "beginner", estimatedMinutes: 35, techVersion: "PyTorch 2.x SDPA",
    isCore: true, labRoute: "/labs/transformer",
    tags: ["Attention", "QKV", "Mask", "Softmax"],
    what: "Self-Attention 让同一序列中的每个 Token 同时扮演查询者（Query）、被检索的键（Key）和内容载体（Value），依据 Q 与 K 的相似度动态决定从哪些 V 中抽取多少信息。",
    whyCreated: "固定卷积核或静态词向量（如 Word2Vec）无法根据上下文动态消歧（例如「苹果发布了新手机」与「吃了一个苹果」）。",
    problemSolved: "实现数据驱动（Input-dependent）的动态上下文加权聚合，使词向量在每一层都能融合全局语境。",
    beforeAlternative: "静态词嵌入（Word2Vec/GloVe）、双向 LSTM 隐状态拼接或固定权重加权平均。",
    relationsSummary: "是 Multi-Head Attention、GQA、MLA 与 Cross-Attention 的最小计算单元；配合 Causal Mask 构成 Decoder-only 自回归语言模型。",
    architecture: "输入 X 经三个独立权重矩阵 W_Q, W_K, W_V 投影后，执行 QK^T、缩放 1/√d_k、Mask 叠加、行级 Softmax 及与 V 的矩阵乘。",
    mechanism: "假设 q, k 分量独立同分布且均值 0 方差 1，则点积 q·k 的均值为 0、方差为 d_k。当 d_k 较大（如 64/128）时，点积绝对值过大，Softmax 会进入梯度趋近 0 的饱和区；除以 √d_k 可将方差拉回 1，保持梯度健康。",
    dataFlow: ["X [L, d]", "W_Q/W_K/W_V 投影", "Scores = QK^T/√d_k [L, L]", "+ Mask", "Weights = Softmax [L, L]", "Out = Weights·V [L, d_v]"],
    input: "Q [B, h, L_q, d_k], K [B, h, L_k, d_k], V [B, h, L_k, d_v]",
    output: "加权输出 [B, h, L_q, d_v] 与注意力权重 [B, h, L_q, L_k]",
    steps: ["计算线性投影 Q=XW_Q, K=XW_K, V=XW_V", "计算缩放点积分数 S=QK^T/√d_k", "施加 Padding Mask 与 Causal Mask（屏蔽位置置 -∞）", "沿 Key 维度做数值稳定 Softmax 得概率分布 A", "计算上下文输出 O=AV"],
    timeComplexity: "O(L² · d_k)", spaceComplexity: "O(L²)",
    complexityNote: "注意力矩阵大小与序列长度平方成正比；Padding Mask 避免关注补齐位，Causal Mask 阻止偷看未来 Token。",
    formulas: [{
      label: "方差缩放证明核心",
      latex: "\\mathrm{Var}(q \\cdot k) = \\sum_{i=1}^{d_k} \\mathrm{Var}(q_i k_i) = d_k \\implies \\mathrm{Var}\\!\\left(\\frac{q \\cdot k}{\\sqrt{d_k}}\\right) = 1",
      symbols: [
        { symbol: "q_i, k_i", meaning: "假设独立、均值 0、方差 1 的投影分量" },
        { symbol: "\\sqrt{d_k}", meaning: "缩放因子，稳定 Softmax 梯度" },
      ],
      example: "d_k=128 时，√128 ≈ 11.31；若不缩放，点积标准差约 11.3，Softmax 输出近乎 one-hot。",
      usage: "解释为何必须使用“缩放”点积而非普通点积或高成本的加性注意力。",
    }],
    widgetType: "attention_mini",
    visCaption: "在「Transformer 实验室」中可切换 Causal Mask 开关，实时观察上三角热力图如何清零。",
    visSteps: [
      { title: "投影 Q/K/V", detail: "同一输入通过三套不同参数矩阵映射到查询/键/值空间，打破对称性。", tensor: "[L, d] → 3×[L, d_k]" },
      { title: "缩放点积", detail: "计算任意两位置相似度并除以 √d_k。", tensor: "[L, L]" },
      { title: "施加 Mask", detail: "Decoder 模式下将 j>i 的未来位置置为 -∞。", tensor: "上三角 masked" },
      { title: "Softmax 与聚合", detail: "每行归一化为概率和 1，再对 V 加权求和。", tensor: "[L, d_v]" },
    ],
    scratchCode: `import numpy as np

def sdpa(Q, K, V, causal=True):
    d_k = Q.shape[-1]
    scores = (Q @ K.swapaxes(-2, -1)) / np.sqrt(d_k)
    if causal:
        L = Q.shape[-2]
        mask = np.triu(np.ones((L, L), dtype=bool), k=1)
        scores = np.where(mask, -1e9, scores)
    scores -= scores.max(axis=-1, keepdims=True)
    weights = np.exp(scores) / np.exp(scores).sum(axis=-1, keepdims=True)
    return weights @ V, weights`,
    frameworkCode: `import torch, torch.nn.functional as F
q = torch.randn(2, 8, 64, 64)
k = torch.randn(2, 8, 64, 64)
v = torch.randn(2, 8, 64, 64)
out = F.scaled_dot_product_attention(q, k, v, is_causal=True)`,
    enterpriseCode: makeEnterprise("sdpa", "Sdpa", "校验 Mask 布尔语义（PyTorch 中 True/False 与 -inf 约定易混淆）"),
    suitable: ["需要动态全局上下文聚合的序列建模", "自回归解码（加 Causal Mask）或双向理解（不加）"],
    unsuitable: ["单次推理超过显存极限且未做分块/稀疏优化的超长序列"],
    selectionCriteria: "点积注意力在 GPU Tensor Core 上远快于加性注意力；生产直接调用 F.scaled_dot_product_attention。",
    alternatives: ["Additive Attention (Bahdanau)", "Linear Attention", "Sliding Window Attention"],
    pros: ["高度并行，表达力强，权重具备一定可解释性"],
    cons: ["不具备位置感知（必须配位置编码）", "O(L²) 复杂度"],
    bottlenecks: ["大 L 下的 HBM 读写带宽（FlashAttention 通过 SRAM Tiling 解决）"],
    troubleshooting: [
      { symptom: "全行被 Mask 后出现 NaN", cause: "softmax([-inf, -inf]) = 0/0", fix: "确保每行至少一个有效位，或对 masked 输出显式 nan_to_num。" },
    ],
    bestPractices: ["始终使用 F.scaled_dot_product_attention 让框架自动调度 FlashAttention。", "推理阶段用 -inf 或 torch.finfo(dtype).min 替代硬编码 -1e9（避免 FP16 溢出）。"],
    whyQ: "为什么 Self-Attention 中要分成 Q、K、V 三个不同矩阵，而不是直接用 X·X^T？",
    whyA: "若直接用 X·X^T，矩阵必然对称且自身内积最大，模型只能给每个词自己分配最高权重；引入独立 W_Q, W_K 打破对称性，让“谁关注谁”具有方向性；独立 W_V 则将“匹配特征”与“传递内容”解耦。",
    whatQ: "为什么点积后必须除以 √d_k？在 FP16 下 Mask 应该填什么值？",
    whatA: "除以 √d_k 使点积方差维持在 1，避免 Softmax 饱和梯度消失。FP16 最大值仅 65504，填 -1e9 会溢出，应使用 float('-inf') 或 torch.finfo(dtype).min。",
    whenQ: "Causal Mask 与 Padding Mask 分别在何时使用？",
    whenA: "Padding Mask 用于变长 batch 对齐，屏蔽补零位置；Causal Mask 用于 Decoder 自回归训练，防止当前位置看到右侧未来 Token 导致信息泄露。",
    howQ: "在 PyTorch 中如何避免手写 SDPA 带来的显存膨胀？",
    howA: "调用 torch.nn.functional.scaled_dot_product_attention(..., is_causal=True)，在 Ampere+ GPU 且满足头维度与 dtype 条件时自动走 FlashAttention 内核，不再物化 L×L 矩阵。",
    projectStory: "在微调 8K 上下文代码补全模型时，因旧版手写注意力在 FP16 下使用 -1e9 导致部分长样本产生 NaN，替换为原生 SDPA 并改用 BF16 后彻底消除异常且训练速度显著提升。",
    sources: [{ title: "Attention Is All You Need", url: "https://arxiv.org/abs/1706.03762", sourceType: "paper", publishedDate: "2017-06" }],
    relatedSlugs: ["transformer", "multi-head-attention", "flashattention"],
  },
  {
    domainSlug: "dl", topicSlug: "dl-attention", slug: "multi-head-attention",
    title: "Multi-Head Attention 多头注意力", enTitle: "Multi-Head Attention (MHA)",
    aliases: ["MHA", "多头注意力"],
    summary: "将隐藏维度拆分为 h 个独立子空间并行执行注意力计算，使模型同时捕获语法指代、语义关联与位置局部模式。",
    difficulty: "beginner", estimatedMinutes: 25, techVersion: "Transformer 标准",
    labRoute: "/labs/transformer",
    tags: ["MHA", "Attention", "Transformer"],
    what: "MHA 把 d_model 维拆成 h 个 d_k = d_model / h 维的子空间，各自独立计算 SDPA 后拼接，再经输出矩阵 W_O 融合。",
    whyCreated: "单头注意力经 Softmax 平均后往往只聚焦单一关系（如相邻词），难以同时建模主谓一致、指代消解和远距离语义。",
    problemSolved: "在不显著增加总参数量和计算量的前提下，增强模型在多个表示子空间并行捕获异质关系的能力。",
    beforeAlternative: "单头注意力（Single-Head Attention）或多尺度 CNN 卷积核拼接。",
    relationsSummary: "扩展自 Self-Attention；为降低推理期 KV Cache 显存，后续演进为 MQA、GQA 与 MLA。",
    architecture: "4 个投影矩阵 W_Q, W_K, W_V, W_O ∈ R^{d×d}，实现上通过 reshape + transpose 合并为单次大矩阵乘法。",
    mechanism: "总参数量约为 4 d_model²，与头数 h 无关（只要 h·d_k = d_model）；W_O 负责跨头信息交互。",
    dataFlow: ["[B, L, d]", "Linear → [B, L, 3d]", "Reshape [B, h, L, d_k]", "Parallel SDPA", "Concat [B, L, d]", "W_O → [B, L, d]"],
    input: "X [B, L, d_model]", output: "Y [B, L, d_model]",
    steps: ["计算 Q/K/V 并拆分为 h 个头", "各头独立执行缩放点积注意力", "拼接所有头输出为 [B, L, d_model]", "通过 W_O 线性映射融合"],
    timeComplexity: "O(L·d² + L²·d)", spaceComplexity: "O(h·L² + L·d)",
    complexityNote: "头数 h 增加会等比例增加注意力矩阵元素总数 h·L²，但 d_k 缩小，总 FLOPs 近似不变。",
    formulas: [{
      label: "多头注意力定义",
      latex: "\\mathrm{MHA}(X) = \\mathrm{Concat}(\\mathrm{head}_1, \\dots, \\mathrm{head}_h) W^O, \\quad \\mathrm{head}_i = \\mathrm{Attn}(XW_i^Q, XW_i^K, XW_i^V)",
      symbols: [
        { symbol: "h", meaning: "注意力头数，通常取 8/16/32/64" },
        { symbol: "W^O", meaning: "输出融合投影矩阵 [h·d_v, d_model]" },
      ],
      example: "Llama-3-8B 中 d_model=4096, h=32, d_k=128（并采用 8 个 KV 头的 GQA 变体）。",
      usage: "Transformer 每一层的核心多视角特征提取模块。",
    }],
    widgetType: "attention_mini",
    visCaption: "在 Transformer 实验室中切换 Head=1/2/4，观察不同头的热力图分布差异。",
    visSteps: [
      { title: "单次大投影", detail: "工程上合并 W_Q/W_K/W_V 为一次 GEMM 提升 GPU 利用率。", tensor: "[B, L, d] → [B, L, 3d]" },
      { title: "分头并行", detail: "按 d_k 切分并交换 head 与 seq 维度。", tensor: "[B, h, L, d_k]" },
      { title: "拼接与 W_O", detail: "将各子空间输出拼回并通过 W_O 混合。", tensor: "[B, L, d]" },
    ],
    scratchCode: `import numpy as np
def split_heads(x, h):
    B, L, D = x.shape
    return x.reshape(B, L, h, D // h).transpose(0, 2, 1, 3)

def merge_heads(x):
    B, h, L, dk = x.shape
    return x.transpose(0, 2, 1, 3).reshape(B, L, h * dk)`,
    frameworkCode: `import torch, torch.nn as nn
mha = nn.MultiheadAttention(embed_dim=512, num_heads=8, batch_first=True)
x = torch.randn(2, 16, 512)
out, weights = mha(x, x, x, need_weights=True)`,
    enterpriseCode: makeEnterprise("mha", "Mha", "确保 embed_dim 可被 num_heads 整除，且 d_head 为 64/128 以匹配 Tensor Core"),
    suitable: ["BERT/ViT 等中小型编码器与通用 Transformer 任务"],
    unsuitable: ["百亿级高并发长上下文 Decoder-only 推理（优先 GQA 或 MLA 省 KV Cache）"],
    selectionCriteria: "现代 LLM 中普遍保持 d_head=128，并根据显存预算选择 MHA（小模型）或 GQA/MLA（大模型）。",
    alternatives: ["GQA", "MQA", "MLA"],
    pros: ["多子空间并行表达", "参数量 4d² 不随 h 增长"],
    cons: ["推理期每个头都需缓存独立 KV，高并发显存开销大"],
    bottlenecks: ["Decode 阶段 KV Cache 带宽压力"],
    troubleshooting: [{ symptom: "张量并行切分头数报错", cause: "num_heads 不能被 TP size 整除", fix: "调整 TP 规模为头数约数。" }],
    bestPractices: ["单头维度优先设为 64 或 128 以契合 FlashAttention 优化。", "高并发推理场景优先 GQA/MLA 模型。"],
    whyQ: "为什么增加多头数量不会增加 MHA 的总参数量？",
    whyA: "因为每个头的维度 d_k = d_model / h，所有头投影矩阵拼接起来正好仍是三个 d_model × d_model 矩阵加一个 W_O，总参数恒为 4 d_model²。",
    whatQ: "W_O 矩阵的作用是什么？能否直接去掉？",
    whatA: "不能轻易去掉。若无 W_O，拼接后的各头维度相互孤立，无法在线性组合层面交互；W_O 实现跨子空间信息重加权与融合。",
    whenQ: "什么时候应该从 MHA 切换到 GQA？",
    whenA: "当模型规模达到 7B+ 且面向高并发/长上下文在线生成服务时，KV Cache 成为显存与带宽瓶颈，应切换为 GQA 或 MLA。",
    howQ: "张量并行（TP）中如何切分 MHA 以减少通信？",
    howA: "按 Megatron-LM 方案，对 Q/K/V 采用列并行（每个 GPU 负责部分完整头），对 W_O 采用行并行，每层只需 1 次 All-Reduce。",
    projectStory: "在评估 7B 模型多卡推理切分时，我们核验了 num_kv_heads 与 TP=4/8 的整除关系，避免了因 KV 头数不足导致的显存复制浪费。",
    sources: [{ title: "Attention Is All You Need", url: "https://arxiv.org/abs/1706.03762", sourceType: "paper", publishedDate: "2017-06" }],
    relatedSlugs: ["self-attention", "mha-mqa-gqa-mla"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-architecture", slug: "mha-mqa-gqa-mla",
    title: "MHA / MQA / GQA / MLA 注意力演进", enTitle: "MHA, MQA, GQA & MLA",
    aliases: ["GQA", "MQA", "MLA", "Grouped-Query Attention", "Multi-Head Latent Attention"],
    summary: "从多头独立 KV（MHA）到单 KV 共享（MQA）、分组共享（GQA）与 DeepSeek 低秩潜在压缩（MLA），系统解决推理期 KV Cache 瓶颈。",
    difficulty: "advanced", estimatedMinutes: 40, techVersion: "DeepSeek-V2/V3 & Llama 3",
    isCore: true, labRoute: "/labs/inference",
    tags: ["GQA", "MQA", "MLA", "KV Cache", "DeepSeek"],
    what: "四种多头注意力变体分别代表不同的 Key/Value 投影共享与压缩策略：MHA 为每个 Q 头配独立 KV；MQA 所有 Q 头共享 1 组 KV；GQA 将 Q 头分为 G 组共享 G 组 KV；MLA（DeepSeek-V2/V3 提出）将 K/V 联合投影压缩到低秩潜向量 c^{KV} 进行缓存。",
    whyCreated: "Decode 阶段生成每个 Token 都要从显存读取所有历史 KV Cache；当并发 batch=64、长度=32K 时，MHA 的 KV Cache 可轻松超过百 GB，直接限制吞吐量。",
    problemSolved: "在几乎不损失模型精度（MLA 甚至优于 MHA）的前提下，将 KV Cache 显存占用压缩 4 倍至数十倍。",
    beforeAlternative: "标准 MHA 搭配激进的序列截断或减小 batch size。",
    relationsSummary: "直接决定 KV Cache 显存计算公式；Llama 3、Qwen2.5、Mistral、Gemma 2 广泛采用 GQA；DeepSeek-V2/V3/R1 采用 MLA + 解耦 RoPE。",
    architecture: "MHA: n_kv = n_q；GQA: 1 < n_kv < n_q；MQA: n_kv = 1；MLA: 缓存低秩潜向量 c_t^{KV} 与解耦的旋转位置键 k_t^R，推理期通过矩阵吸收（Weight Absorption）避免显式展开完整 K/V。",
    mechanism: "MLA 的精妙之处在于：若直接对压缩后的 K 施加 RoPE，位置矩阵 R_m 会阻断 W_Q 与 W_UK 的离线合并；因此 DeepSeek 提出 Decoupled RoPE，额外用少量维度携带位置信息，使主体部分得以通过矩阵结合律吸收进权重中。",
    dataFlow: ["h_t [d]", "压缩 c_t^KV = W^DKV h_t [d_c]", "缓存 c_t^KV & k_t^R", "上投影 / 矩阵吸收", "Attention 输出"],
    input: "隐状态 h_t 与历史 KV 缓存", output: "多头注意力输出 [B, L, d]",
    steps: ["根据架构选择 n_kv 或低秩维度 d_c", "Prefill 计算并仅缓存压缩后的 KV 状态", "Decode 读取缓存（MLA 使用矩阵吸收减少访存）", "与 Q 计算注意力并输出"],
    timeComplexity: "Attention 仍为 O(L²·d)，MLA 投影开销略增但带宽大降",
    spaceComplexity: "MHA: O(n_q·d_h) | GQA: O(G·d_h) | MLA: O(d_c + d_h^R)",
    complexityNote: "以 Llama-3.1-8B（32 Q 头 / 8 KV 头）为例，GQA 直接节省 75% KV Cache；DeepSeek-V2（d_c=512, d_h^R=64）将 KV Cache 压缩超 93%（据 DeepSeek-V2 论文报告）。",
    formulas: [{
      label: "GQA 每 Token KV Cache 字节数",
      latex: "\\mathrm{Bytes}_{\\text{KV}} = 2 \\times n_{\\text{layers}} \\times n_{\\text{kv}} \\times d_{\\text{head}} \\times \\mathrm{bytes}(\\text{dtype})",
      symbols: [
        { symbol: "2", meaning: "同时存储 Key 和 Value 两份张量" },
        { symbol: "n_{\\text{kv}}", meaning: "KV 头数（MHA 等于 n_q，GQA 为组数 G，MQA 为 1）" },
      ],
      example: "Llama-3.1-8B (32层, 8 KV头, 128维, BF16): 2×32×8×128×2 = 131,072 B = 128 KB/token。",
      usage: "推理集群显存容量规划与最大并发 batch size 估算。",
    }],
    widgetType: "kv_cache",
    visCaption: "可在「模型推理实验室」实时对比 MHA / GQA / MQA / MLA 在不同并发与序列长度下的显存占用。",
    visSteps: [
      { title: "MHA (1x 基线)", detail: "每个 Q 头独享 K/V，表达力强但 KV Cache 最昂贵。", metric: "节省 0%" },
      { title: "GQA (4x~8x 压缩)", detail: "分组共享 K/V，几乎无损精度，成 Llama3/Qwen2.5 标配。", metric: "节省 75%~87.5%" },
      { title: "MQA (极端压缩)", detail: "全部 Q 头共享 1 组 K/V，省显存但训练稳定性略弱。", metric: "节省 ~96%" },
      { title: "MLA (低秩潜向量)", detail: "联合低秩压缩 + 解耦 RoPE + 矩阵吸收，兼顾精度与极致压缩。", metric: "DeepSeek-V2 报告节省 >90%" },
    ],
    scratchCode: `import numpy as np
def kv_cache_gb(layers, n_kv, d_head, seq_len, batch, bytes_per_elem=2):
    total_bytes = 2 * layers * n_kv * d_head * seq_len * batch * bytes_per_elem
    return total_bytes / (1024 ** 3)

# Llama-3.1-8B, 32K context, batch=8
print("MHA:", round(kv_cache_gb(32, 32, 128, 32768, 8), 2), "GB")
print("GQA:", round(kv_cache_gb(32, 8, 128, 32768, 8), 2), "GB")`,
    frameworkCode: `import torch
def repeat_kv(hidden_states: torch.Tensor, n_rep: int) -> torch.Tensor:
    # [B, n_kv, L, d] -> [B, n_kv * n_rep, L, d]
    if n_rep == 1:
        return hidden_states
    B, n_kv, L, d = hidden_states.shape
    return hidden_states[:, :, None, :, :].expand(B, n_kv, n_rep, L, d).reshape(B, n_kv * n_rep, L, d)`,
    enterpriseCode: makeEnterprise("kv_calc", "KvCalc", "上线前根据最大上下文与并发 SLA 校验 GPU 显存上限"),
    suitable: ["GQA：通用 7B~70B+ 生产部署首选", "MLA：超大规模长上下文低成本推理"],
    unsuitable: ["小模型（<500M）离线编码任务没必要强行改造 MLA 算子"],
    selectionCriteria: "关注推理引擎支持度（vLLM/SGLang 均已支持 GQA 与 MLA 吸收内核）以及 TP 并行度与 n_kv 的整除关系。",
    alternatives: ["KV Cache FP8/INT4 量化", "Sliding Window Attention"],
    pros: ["大幅降低 Decode 阶段显存占用与访存带宽压力", "支持更大并发 batch，提高单卡 TPS"],
    cons: ["MLA 实现复杂度高，依赖专用融合内核（如 FlashMLA）"],
    bottlenecks: ["TP > n_kv 时 GQA 需在卡间复制 KV 缓存"],
    troubleshooting: [{ symptom: "部署 Qwen2.5-7B (n_kv=4) 在 8 卡 TP 时报错或效率低", cause: "n_kv 小于 TP 数量", fix: "使用 TP=2 或 TP=4，必要时用多副本 DP 扩容。" }],
    bestPractices: ["7B 级模型优先单卡或多副本 DP 部署而非盲目 TP。", "结合 FP8 KV Cache 量化进一步释放并发空间。"],
    whyQ: "为什么 DeepSeek 要提出 MLA 而不是继续用 GQA？",
    whyA: "GQA 通过直接减少 KV 头数来省显存，压缩到极限（MQA）时模型表达能力会下降；MLA 通过低秩矩阵联合压缩 K 和 V，保留了全部 Q 头的独立上投影表达力，在更高压缩率下仍能保持甚至超越 MHA 的效果。",
    whatQ: "MLA 中的 Decoupled RoPE 解决了什么数学问题？",
    whatA: "如果对恢复后的 K 直接乘以依赖位置的 RoPE 旋转矩阵 R_m，则 q^T R_m W_UK c_m 无法提前将 W_Q 与 W_UK 合并（因 R_m 与位置 m 相关）。解耦出少量维度单独携带 RoPE 后，主体内容向量即可完成权重吸收。",
    whenQ: "GQA 与 MQA 之间如何权衡？",
    whenA: "MQA 虽然压缩率最高，但容易出现质量损失和训练不稳定；GQA（如 4:1 或 8:1 比例）在质量接近 MHA 与速度接近 MQA 之间取得最佳折中，且支持从 MHA 经少量 uptraining 平滑转换。",
    howQ: "线上规划 70B GQA 模型推理集群时，如何用 KV Cache 公式反推单机最大并发？",
    howA: "先扣除模型权重与约 10% 激活/框架预留显存，得到可用 KV 显存池；再除以单请求最大长度对应的 KV 大小（2·L·n_kv·d_h·bytes·seq_len），并叠加 Prefix Caching 复用率估算安全并发。",
    projectStory: "在企业模型推理网关规划中，我们使用该公式对比了 Llama-3.3-70B（GQA）与早期 MHA 模型在 16K 上下文、并发 16 下的 KV 需求，确认 4×A100 80GB 即可稳健承载。",
    sources: [
      { title: "GQA: Training Generalized Multi-Query Transformer Models (2023)", url: "https://arxiv.org/abs/2305.13245", sourceType: "paper", publishedDate: "2023-05" },
      { title: "DeepSeek-V2 Technical Report (2024)", url: "https://arxiv.org/abs/2405.04434", sourceType: "paper", publishedDate: "2024-05" },
    ],
    relatedSlugs: ["multi-head-attention", "kv-cache", "mainstream-llm-architectures"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-representation", slug: "rope-position-encoding",
    title: "位置编码、RoPE 与 ALiBi", enTitle: "Positional Encoding, RoPE & ALiBi",
    aliases: ["RoPE", "旋转位置编码", "ALiBi", "YaRN", "PI"],
    summary: "解决 Self-Attention 置换不变性：从正弦绝对编码到现代 LLM 标配的旋转位置编码 RoPE（及 YaRN 外推）与 ALiBi 线性偏置。",
    difficulty: "intermediate", estimatedMinutes: 35, techVersion: "RoFormer / YaRN",
    isCore: true, labRoute: "/labs/transformer",
    tags: ["RoPE", "ALiBi", "位置编码", "长上下文"],
    what: "由于自注意力本质上是集合运算（打乱输入顺序不改变输出），必须显式注入位置信息。RoPE 通过对 Q、K 向量的每两个相邻维度施加与位置 m 成正比的二维旋转变换，使内积仅依赖相对位置 (m - n)。",
    whyCreated: "绝对位置编码（正弦/可学习）难以泛化到超越训练长度的序列；ALiBi 虽然外推好，但在部分长距离精确召回任务中衰减偏强。",
    problemSolved: "以绝对位置的旋转形式编码相对位置关系，兼容线性注意力与 KV Cache，且配合基频缩放（NTK/YaRN）支持 128K+ 长上下文。",
    beforeAlternative: "正弦余弦绝对位置编码、可学习位置 Embedding（BERT/GPT-2）、T5 相对位置偏置。",
    relationsSummary: "作用于 Self-Attention 的 Q 与 K 投影之后、点积之前；是长上下文扩展（PI、NTK-aware、YaRN、ABF）的核心抓手。",
    architecture: "将 d_head 维划分为 d_head/2 组复数对，每组按 θ_i = base^{-2i/d} 旋转 mθ_i 弧度；现代长上下文模型常将 base 从 10000 提升至 500000 或 1000000（如 Llama 3 / Qwen2.5）。",
    mechanism: "复数乘法满足 (q e^{imθ})* (k e^{inθ}) = q* k e^{i(n-m)θ}，因此旋转后的点积自然只与相对距离 (m - n) 有关，且具备远程衰减特性。ALiBi 则不改 Q/K，直接在 Attention Score 上减去 m_h · |i - j| 的固定斜率惩罚。",
    dataFlow: ["Q_m, K_n [d_h]", "按偶/奇维配对", "乘旋转矩阵 R(mθ), R(nθ)", "点积得相对位置 (m-n) 依赖"],
    input: "Q, K 张量与位置索引 m", output: "旋转后的 Q', K'",
    steps: ["预计算各维度频率 θ_i = base^{-2i/d}", "计算 cos(mθ_i) 与 sin(mθ_i) 缓存表", "执行 q_rot = q * cos + rotate_half(q) * sin", "同理对 K 施加旋转后送入 SDPA"],
    timeComplexity: "O(L · d)", spaceComplexity: "O(L · d)（cos/sin 缓存）",
    complexityNote: "相比矩阵乘法开销极小，且可完全融合进 FlashAttention/vLLM 内核。",
    formulas: [{
      label: "二维 RoPE 旋转矩阵与相对位置性",
      latex: "\\begin{pmatrix} \\cos m\\theta & -\\sin m\\theta \\\\ \\sin m\\theta & \\cos m\\theta \\end{pmatrix}, \\quad (R_m q)^\\top (R_n k) = q^\\top R_{n-m} k",
      symbols: [
        { symbol: "m, n", meaning: "Query 与 Key 的 Token 绝对位置索引" },
        { symbol: "\\theta_i", meaning: "base^{-2i/d}，低维高频捕捉局部，高维低频捕捉全局" },
      ],
      example: "当 m=10, n=7 时，R_10^T R_7 = R_{-3}，只取决于相对偏移 -3。",
      usage: "Llama、Qwen、Mistral、Gemma、DeepSeek（解耦）等几乎所有现代开源 LLM。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "在 Transformer 实验室中可切换 Sinusoidal 与 RoPE 模式查看 Q/K 旋转与注意力变化。",
    visSteps: [
      { title: "频率分配", detail: "低维对应高频快速旋转（刻画近邻），高维对应低频（刻画远距）。" },
      { title: "旋转 Q 与 K", detail: "仅作用于 Q/K，不对 V 做旋转（避免破坏语义内容）。" },
      { title: "内积消去绝对位置", detail: "利用正交矩阵性质 R_m^T R_n = R_{n-m} 得到相对距离。" },
      { title: "长窗口外推 (YaRN)", detail: "对高频维保持原样、对低频维插值，扩展至 128K+。" },
    ],
    scratchCode: `import numpy as np
def apply_rope(x, base=10000.0):
    # x: [L, d] (d even)
    L, d = x.shape
    inv_freq = 1.0 / (base ** (np.arange(0, d, 2) / d))
    pos = np.arange(L)[:, None]
    angles = pos * inv_freq[None, :]
    cos, sin = np.cos(angles), np.sin(angles)
    x1, x2 = x[:, 0::2], x[:, 1::2]
    out = np.empty_like(x)
    out[:, 0::2] = x1 * cos - x2 * sin
    out[:, 1::2] = x1 * sin + x2 * cos
    return out`,
    frameworkCode: `# 在 Hugging Face Transformers 中，长上下文扩展通过 rope_scaling 配置
config_patch = {
    "rope_theta": 1000000.0,
    "rope_scaling": {"rope_type": "yarn", "factor": 4.0, "original_max_position_embeddings": 32768},
}`,
    enterpriseCode: makeEnterprise("rope", "Rope", "注意 KV Cache 中缓存的是已施加 RoPE 后的 K，续写时必须传入正确的绝对 position_ids"),
    suitable: ["几乎所有现代 LLM 训练与长上下文扩展（YaRN / ABF）"],
    unsuitable: ["无需顺序信息的集合任务（如纯特征表）"],
    selectionCriteria: "新训模型直接用 RoPE；需要零样本强外推且结构简单时可考虑 ALiBi。",
    alternatives: ["ALiBi（Bloom、MPT）", "NoPE（无显式位置编码）"],
    pros: ["无额外可学习参数", "兼得绝对编码实现简洁性与相对编码泛化性"],
    cons: ["超过预训练长度直接推理仍会性能骤降（需插值/YaRN/继续训练）"],
    bottlenecks: ["Prefix Caching 若拼接不同前缀偏移需注意重新编码位置"],
    troubleshooting: [{ symptom: "推理超出 4K 后输出乱码重复", cause: "未启用 rope_scaling 或超出训练 base 周期", fix: "调大 max_model_len 同时开启 YaRN 配置，或换用原生 32K/128K 模型。" }],
    bestPractices: ["扩大上下文训练时优先调大 rope_theta（ABF）。", "不要随意把 RoPE 施加到 V 矩阵上。"],
    whyQ: "为什么 RoPE 只施加在 Q 和 K 上，而不施加在 V 上？",
    whyA: "Q 和 K 决定“关注谁”（需要相对位置相关性），而 V 承载“传递什么语义信息”；若旋转 V 会让同一语义在不同位置发生空间畸变且增加下游解码负担。",
    whatQ: "为什么增大 rope_theta（从 10000 到 500000）有助于长上下文建模？",
    whatA: "增大基频会放慢各维度旋转角速度，延长旋转周期，减弱远程衰减斜率，使相距数万 Token 的 Q/K 仍能保持有效注意力分数。",
    whenQ: "RoPE 与 ALiBi 各自适用什么场景？",
    whenA: "RoPE 综合精度与长距检索能力更优，是当前绝对主流；ALiBi 实现极简（仅在分数矩阵加偏置），在严格零样本长度外推场景有一定优势。",
    howQ: "如果已有 8K 预训练模型需要快速支持 32K，工程上如何做？",
    howA: "采用 YaRN 或 NTK-aware RoPE 缩放，并准备少量高质量 32K 长文本（含合成大海捞针数据）做 Continued Pre-training 与长上下文 SFT。",
    projectStory: "在长合同审阅场景，我们直接选用原生支持 128K 的 Qwen2.5 模型，并通过 Needle-in-a-Haystack 测试验证了 32K~64K 区间的召回稳定性。",
    sources: [
      { title: "RoFormer: Enhanced Transformer with Rotary Position Embedding", url: "https://arxiv.org/abs/2104.09864", sourceType: "paper", publishedDate: "2021-04" },
      { title: "YaRN: Efficient Context Window Extension of LLMs", url: "https://arxiv.org/abs/2309.00071", sourceType: "paper", publishedDate: "2023-09" },
    ],
    relatedSlugs: ["transformer", "long-context", "mha-mqa-gqa-mla"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-representation", slug: "tokenizer-bpe",
    title: "Tokenizer 与 BPE / SentencePiece", enTitle: "Tokenizer, BPE & SentencePiece",
    aliases: ["Token", "BPE", "WordPiece", "SentencePiece", "分词器", "Vocab"],
    summary: "大模型的文本入口：通过 BPE、WordPiece、SentencePiece 等子词算法平衡词表大小、OOV 问题与中英文压缩率。",
    difficulty: "beginner", estimatedMinutes: 30, techVersion: "tiktoken / SentencePiece",
    isCore: true, labRoute: "/labs/transformer",
    tags: ["Tokenizer", "BPE", "SentencePiece", "Token"],
    what: "Tokenizer 将原始字符串切分为离散整数序列（Token IDs）。现代 LLM 普遍采用子词（Subword）算法：常见词保留完整 Token，生僻词拆为高频字根/字节，彻底消除未登录词（OOV）。",
    whyCreated: "按词切分词表过大（百万级）且无法处理新词；按字符切分序列过长，导致 Attention 的 O(L²) 计算爆炸且语义稀疏。",
    problemSolved: "用 32K~152K 规模的紧凑词表，高效覆盖多语言文本、代码、数学符号与表情符号。",
    beforeAlternative: "空格分词、jieba 中文分词 + 固定词表 + `<UNK>` 占位符。",
    relationsSummary: "直接决定 Embedding 矩阵与 LM Head 的参数量（V × d_model）、中文推理成本及上下文实际容纳字数。",
    architecture: "包含归一化（Normalization）、预分词（Pre-tokenization，如按空格/正则切分）、子词模型（BPE/Unigram/WordPiece）与后处理（添加 BOS/EOS）。",
    mechanism: "Byte-level BPE 从 256 个基础字节出发，统计语料中相邻字节对出现频次，不断将最高频 pair 合并为新 Token，直到达到目标词表大小 V；WordPiece 则按最大化语言模型似然增益合并；SentencePiece 直接把原始文本（含空格 ▁）作为字符流，语言无关。",
    dataFlow: ["原始字符串", "Pre-tokenization", "BPE Merge 规则匹配", "Token IDs", "Embedding 查表"],
    input: "UTF-8 文本字符串", output: "int[] Token ID 序列",
    steps: ["执行 Unicode 规范化与正则预切分", "按训练得到的合并优先级迭代合并相邻符号", "查词表映射为整数 ID，并拼接特殊 Token（如 <|im_start|>）", "解码时将 ID 还原为字节并 UTF-8 解码"],
    timeComplexity: "O(N)（Trie/正则加速）", spaceComplexity: "O(V)",
    complexityNote: "中文在早期的 32K 英文为主词表下常需 2~3 Token/字，而在 Qwen2.5/DeepSeek 等大词表（128K~152K）下压缩率提升至约 0.6~0.8 字/Token 级别，直接影响计费与速度。",
    formulas: [{
      label: "词表 Embedding 参数占比",
      latex: "N_{\\text{emb}} = V \\times d_{\\text{model}} \\times (1 \\text{ 或 } 2)",
      symbols: [
        { symbol: "V", meaning: "词表大小（如 Llama 3 为 128,256；Qwen2.5 为 152,064）" },
        { symbol: "1 \\text{ 或 } 2", meaning: "若输入 Embedding 与 LM Head 权重绑定则为 1，否则为 2" },
      ],
      example: "Qwen2.5-7B (V=152K, d=3584) 不绑定时，仅词表与输出头就占约 1.09B 参数。",
      usage: "评估多语言扩词表对小模型显存与吞吐的开销。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "在 Transformer 实验室输入中英文混合文本，实时查看子词切分与 Token ID。",
    visSteps: [
      { title: "字节级初始化", detail: "将所有文本表示为 UTF-8 字节，杜绝 <UNK>。" },
      { title: "统计高频 Pair", detail: "遍历语料找出相邻共现次数最多的符号对。" },
      { title: "迭代合并", detail: "生成新 Token 并更新 merge 规则表直至达到词表上限 V。" },
      { title: "Chat Template 注入", detail: "在多轮对话中包裹 system/user/assistant 特殊控制符。" },
    ],
    scratchCode: `from collections import Counter

def train_mini_bpe(words, num_merges=5):
    vocab = Counter({" ".join(list(w)) + " </w>": c for w, c in words.items()})
    merges = []
    for _ in range(num_merges):
        pairs = Counter()
        for word, freq in vocab.items():
            syms = word.split()
            for a, b in zip(syms, syms[1:]):
                pairs[(a, b)] += freq
        if not pairs: break
        best = pairs.most_common(1)[0][0]
        merges.append(best)
        bigram, repl = " ".join(best), "".join(best)
        vocab = Counter({w.replace(bigram, repl): f for w, f in vocab.items()})
    return merges`,
    frameworkCode: `from transformers import AutoTokenizer
tok = AutoTokenizer.from_pretrained("Qwen/Qwen2.5-7B-Instruct")
ids = tok.encode("AI Nexus 平台", add_special_tokens=False)
print(ids, tok.decode(ids))`,
    enterpriseCode: makeEnterprise("tokenize", "Tokenize", "始终在服务端做真实 Token 计数以精确控制 Prompt 截断与计费限流"),
    suitable: ["所有 LLM 训练、微调、RAG 切片长度估算与网关计费"],
    unsuitable: ["严禁混用 A 模型的 Tokenizer 去编码给 B 模型推理"],
    selectionCriteria: "中文/代码业务优先选择词表 100K+ 且针对中文与数字单切优化的 Tokenizer。",
    alternatives: ["Byte-level 无分词模型（如 ByT5、BLT 研究方向）"],
    pros: ["消除 OOV，兼顾压缩率与泛化能力"],
    cons: ["导致大模型不擅长拼写反转、数字符个数等细粒度字符任务"],
    bottlenecks: ["超大词表使小模型 LM Head Softmax 占比升高"],
    troubleshooting: [
      { symptom: "模型反复输出乱码或停不下来", cause: "Chat Template 或 EOS stop token ID 配置错误", fix: "始终使用 tokenizer.apply_chat_template 与模型官方 eos_token_id。" },
    ],
    bestPractices: ["RAG 切片按目标模型 Token 数估算而非单纯按字符数。", "微调时对齐官方 Chat Template，避免格式漂移。"],
    whyQ: "为什么大语言模型经常算错「strawberry 里有几个 r」或做不好字符串反转？",
    whyA: "因为模型看到的不是单个字母，而是 BPE 合并后的整数 Token ID（例如 straw + berry），无法直接像人类一样逐字符索引计数。",
    whatQ: "BPE、WordPiece 与 Unigram（SentencePiece）的核心区别是什么？",
    whatA: "BPE 按频次自底向上贪心合并；WordPiece 按互信息/似然增益自底向上合并；Unigram 从超大词表出发，按 EM 算法自顶向下逐步裁剪对似然影响最小的 Token。",
    whenQ: "为什么 Llama 3 将词表从 32K 扩大到 128K？",
    whenA: "为了显著提升多语言（含中文）与代码的 Token 压缩率，使相同语义占用更少 Token，从而等效扩大上下文窗口并降低推理生成步数。",
    howQ: "在流式 SSE 输出中文时，如何避免多字节 UTF-8 字符被拆断成乱码 ``？",
    howA: "在服务端使用增量解码器（如 Hugging Face TextIteratorStreamer 或缓存未完整 UTF-8 字节序列），仅在凑齐完整字符后再 flush 推送。",
    projectStory: "在网关计费模块中，早期用 len(text)/4 粗算 Token 导致中文请求频繁超长截断；改为按模型对应的 tiktoken/tokenizer 精确计数后，截断报错清零且成本核算误差大幅收窄。",
    sources: [
      { title: "Neural Machine Translation of Rare Words with Subword Units (BPE)", url: "https://arxiv.org/abs/1508.07909", sourceType: "paper", publishedDate: "2015-08" },
      { title: "SentencePiece GitHub Repository", url: "https://github.com/google/sentencepiece", sourceType: "github", publishedDate: "2024-01" },
    ],
    relatedSlugs: ["embedding", "transformer", "long-context"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-representation", slug: "embedding",
    title: "Embedding 词向量与语义表示", enTitle: "Embeddings & Vector Representations",
    aliases: ["词嵌入", "句向量", "Dense Embedding"],
    summary: "将离散符号（Token、句子、文档、图像）映射至连续低维稠密向量空间，使语义相近的对象在几何空间彼此靠近。",
    difficulty: "beginner", estimatedMinutes: 25, techVersion: "2025 多语言向量模型",
    isCore: true, labRoute: "/labs/vector",
    tags: ["Embedding", "向量", "RAG", "对比学习"],
    what: "Embedding 是将高维稀疏离散对象（如 One-Hot ID）转换为稠密实数向量（如 768/1024/1536 维）的映射函数。在 LLM 中它是一个可学习的查找表；在 RAG 中它指由双向编码器/对比学习训练的句向量模型。",
    whyCreated: "One-Hot 向量维度等于词表大小且任意两词正交（余弦相似度恒为 0），无法表达「猫」与「狗」比「猫」与「汽车」更相似。",
    problemSolved: "构建可计算的连续语义空间，支撑神经网络端到端训练与毫秒级向量相似度检索。",
    beforeAlternative: "One-Hot、TF-IDF、BM25 稀疏词袋向量。",
    relationsSummary: "承接 Tokenizer 输出，驱动 Transformer 第一层输入；在 RAG 中作为 Dense Retrieval 的核心基础，与 HNSW 向量索引配合。",
    architecture: "Token Embedding：E ∈ R^{V×d} 查表；Text Embedding（如 BGE-M3、text-embedding-3）：Encoder 提取隐状态后经 Mean Pooling / [CLS] 池化 + L2 归一化，常以 InfoNCE 对比学习训练。",
    mechanism: "对比学习拉近 (Query, Positive Doc) 的余弦相似度，推远 (Query, Hard Negative / In-batch Negative)。部分现代模型支持 Matryoshka (MRL) 弹性维度截断。",
    dataFlow: ["Text / Token ID", "Encoder / Lookup", "Pooling (CLS/Mean)", "L2 Normalize", "单位球面向量 [d]"],
    input: "文本字符串或 Token ID", output: "稠密浮点向量（如 float32[1024]）",
    steps: ["分词并送入向量模型", "提取各 Token 隐状态并做 Pooling", "执行 L2 归一化使模长为 1（此时点积等价于余弦）", "写入向量库或送入下一层网络"],
    timeComplexity: "查表 O(1)；句向量编码 O(L²·d)", spaceComplexity: "O(d × bytes)",
    complexityNote: "100 万条 1024 维 float32 向量原始存储约 4 GB；启用 HNSW 索引与开销后通常需 6~8 GB 内存，可通过 int8/binary 量化压缩。",
    formulas: [{
      label: "InfoNCE 对比学习损失",
      latex: "\\mathcal{L} = -\\log \\frac{\\exp(\\mathrm{sim}(q, d^+)/\\tau)}{\\exp(\\mathrm{sim}(q, d^+)/\\tau) + \\sum_{j=1}^{N} \\exp(\\mathrm{sim}(q, d_j^-)/\\tau)}",
      symbols: [
        { symbol: "d^+, d_j^-", meaning: "正样本相关文档与负样本（含难负例）" },
        { symbol: "\\tau", meaning: "温度系数（常取 0.02~0.05），控制分布尖锐度" },
      ],
      example: "若 sim(q, d^+)=0.8，其余负例 0.2，τ=0.05，则正例指数项占绝对主导，损失趋近 0。",
      usage: "训练高质量 RAG 检索 Embedding 模型（如 BGE、E5、GTE）。",
    }],
    widgetType: "vector_sim",
    visCaption: "进入「Embedding 与向量检索实验室」输入多段文本，实时查看 PCA 降维散点图、余弦/欧氏对比与 HNSW 图搜索。",
    visSteps: [
      { title: "离散映射", detail: "把语义文本转化为固定长度实数向量。" },
      { title: "L2 归一化", detail: "将向量投影到单位超球面，消除长度偏差。" },
      { title: "几何聚类", detail: "同主题文本在 PCA/UMAP 投影中自然聚拢。" },
      { title: "近邻检索", detail: "计算 Query 与文档库的相似度并取 Top-K。" },
    ],
    scratchCode: `import numpy as np
def cosine_sim(a, b):
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))

# L2 归一化后，点积 == 余弦相似度
v1 = np.array([0.6, 0.8]); v2 = np.array([0.8, 0.6])
print("cos:", round(cosine_sim(v1, v2), 4), "dot:", round(float(v1 @ v2), 4))`,
    frameworkCode: `# sentence-transformers>=3.0
from sentence_transformers import SentenceTransformer
model = SentenceTransformer("BAAI/bge-m3")
embs = model.encode(["什么是 RAG？", "检索增强生成原理"], normalize_embeddings=True)
print((embs[0] @ embs[1]).item())`,
    enterpriseCode: makeEnterprise("embed", "Embed", "批量请求分片（batch=32~64），对相同文本哈希做 Redis 缓存降低调用费"),
    suitable: ["语义检索、RAG、重复文档检测、聚类与推荐召回"],
    unsuitable: ["精确订单号、报错码、专有名词缩写匹配（需配合 BM25）"],
    selectionCriteria: "参考 MTEB/C-MTEB 中文榜单、最大长度（如 BGE-M3 支持 8192）、多语言能力、是否支持本地私有化部署及维度成本。",
    alternatives: ["BM25", "SPLADE / BGE-M3 Sparse"],
    pros: ["支持跨同义词、跨语言的语义匹配"],
    cons: ["对数字、否定词和罕见专有名词不敏感", "更换模型必须全量重建向量索引"],
    bottlenecks: ["海量文档向量内存占用与离线全量重刷耗时"],
    troubleshooting: [{ symptom: "检索相似度全都很高（0.8+）但结果不相关", cause: "向量各向异性（Anisotropy）或缺少模型要求的 query instruction 前缀", fix: "核对官方模型前缀要求（如 E5 需加 'query: '），并引入混合检索与 Reranker。" }],
    bestPractices: ["切勿将不同版本/不同模型的向量写入同一索引空间。", "入库前统一 L2 归一化，并与检索端距离度量（Cosine/IP）保持一致。"],
    whyQ: "为什么很多 Embedding 模型（如 BGE、E5）要求给 Query 加特定指令前缀？",
    whyA: "检索是不对称任务（短问句 vs 长段落）。训练时加入了如 'query: '/'passage: ' 或任务描述前缀，让模型区分查询角色与文档角色，推理时必须保持一致以防分布偏移。",
    whatQ: "向量做完 L2 归一化后，余弦相似度、点积和欧氏距离有什么关系？",
    whatA: "点积严格等于余弦相似度；欧氏距离平方 ||a-b||² = 2 - 2(a·b)，与余弦相似度呈严格单调递减关系，排序结果完全等价。",
    whenQ: "什么情况下需要微调企业专属 Embedding 模型？",
    whenA: "当垂直领域存在大量专有术语、内部简称或特殊相关性定义（如医疗、法律、芯片工艺），且混合检索 + Reranker 后召回率仍不达标时，可用 (query, pos, hard_neg) 数据做对比学习微调。",
    howQ: "线上知识库需要升级 Embedding 模型，如何实现零停机切换？",
    howA: "采用双索引蓝绿切换：新建带模型版本号后缀的 Collection（如 kb_v2_bgem3），后台异步回灌存量切片并双写增量，校验召回无回归后切换读取路由，最后下线旧索引。",
    projectStory: "在企业知识库平台中，我们为索引命名绑定了模型与维度标识，并通过双写队列实现了从 768 维旧模型到 1024 维多语言模型的平滑升级。",
    sources: [
      { title: "BGE-M3 Embedding Technical Report", url: "https://arxiv.org/abs/2402.03216", sourceType: "paper", publishedDate: "2024-02" },
      { title: "MTEB Leaderboard (Hugging Face)", url: "https://huggingface.co/spaces/mteb/leaderboard", sourceType: "benchmark", publishedDate: "2025-01" },
    ],
    relatedSlugs: ["tokenizer-bpe", "hybrid-retrieval-rrf", "hnsw-vector-index", "cosine-similarity"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-architecture", slug: "rmsnorm",
    title: "LayerNorm / RMSNorm / BatchNorm", enTitle: "Normalization (BN / LN / RMSNorm)",
    aliases: ["RMSNorm", "LayerNorm", "BatchNorm", "Pre-Norm", "Post-Norm"],
    summary: "稳定深层神经网络梯度与激活分布的归一化技术；RMSNorm 去除均值中心化，成为现代 LLM 的高效标配。",
    difficulty: "beginner", estimatedMinutes: 20, techVersion: "PyTorch 2.4 nn.RMSNorm",
    tags: ["Normalization", "RMSNorm", "LayerNorm"],
    what: "归一化层将激活张量缩放至稳定数值范围。BN 沿 batch 维统计；LN 沿单样本特征维 d 减均值除标准差；RMSNorm 仅除以均方根（省去均值计算）。",
    whyCreated: "深层网络中激活尺度随层数累积放大或缩小，导致梯度爆炸/消失与训练困难。",
    problemSolved: "加速收敛、稳定深层 Transformer 训练；RMSNorm 减少约一次全维度归约访存，提升推理与训练速度。",
    beforeAlternative: "精细的权重初始化（Xavier/Kaiming）与极低学习率。",
    relationsSummary: "位于 Transformer 每个子层（Attention 与 FFN）之前（Pre-Norm）；PyTorch 2.4 已内置 nn.RMSNorm。",
    architecture: "仅含一个可学习缩放向量 γ ∈ R^d（无偏置 β，相比 LN 省去一半仿射参数与均值归约）。",
    mechanism: "RMSNorm 假设 LayerNorm 的核心收益来自重缩放不变性（Re-scaling invariance）而非重中心化（Re-centering）。",
    dataFlow: ["x [B, L, d]", "求 rms = √(mean(x²)+ε)", "y = (x / rms) * γ"],
    input: "张量 [..., d]", output: "同形状归一化张量",
    steps: ["计算末维平方均值", "加 ε 开方得 RMS", "逐元素相除并乘可学习权重 γ"],
    timeComplexity: "O(N)", spaceComplexity: "O(d) 参数",
    complexityNote: "属于 Memory-bound 逐元素算子，生产上通常用 Triton/CUDA 融合进残差加操作中。",
    formulas: [{
      label: "RMSNorm 公式",
      latex: "\\bar{x}_i = \\frac{x_i}{\\mathrm{RMS}(x)} \\cdot \\gamma_i, \\quad \\mathrm{RMS}(x) = \\sqrt{\\frac{1}{d}\\sum_{j=1}^d x_j^2 + \\varepsilon}",
      symbols: [{ symbol: "\\gamma_i", meaning: "可学习增益参数，初始化为 1" }, { symbol: "\\varepsilon", meaning: "防除零常数，常取 1e-5 或 1e-6" }],
      example: "若 x=[3, 4], rms=√12.5≈3.536，归一化后 [0.849, 1.131]。",
      usage: "Llama、Qwen、DeepSeek、Mistral、Gemma 等主流 LLM。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "对比 BN（跨样本）、LN（单 Token 特征去均值）与 RMSNorm（仅均方根缩放）。",
    visSteps: [
      { title: "BatchNorm", detail: "沿 Batch 统计，受变长序列和小 batch 影响大，多用于 CNN。" },
      { title: "LayerNorm", detail: "沿特征维减均值除方差，适配变长 NLP，用于 BERT/GPT-2。" },
      { title: "RMSNorm", detail: "省去均值计算，减少归约开销，成现代 LLM 标配。" },
    ],
    scratchCode: `import numpy as np
def rmsnorm(x, weight, eps=1e-6):
    rms = np.sqrt(np.mean(x ** 2, axis=-1, keepdims=True) + eps)
    return (x / rms) * weight`,
    frameworkCode: `import torch, torch.nn as nn
norm = nn.RMSNorm(normalized_shape=4096, eps=1e-6)
y = norm(torch.randn(2, 16, 4096))`,
    enterpriseCode: makeEnterprise("norm", "Norm", "低精度训练时务必在 FP32 下累加方差/平方和再转回 BF16/FP16"),
    suitable: ["LLM、Transformer 与变长序列网络"],
    unsuitable: ["需要 Batch 级统计正则化效应的传统卷积视觉网络（优先 BN）"],
    selectionCriteria: "新训 Transformer 直接用 Pre-RMSNorm；注意 FP32 内部累加。",
    alternatives: ["LayerNorm", "GroupNorm", "Dynamic Tanh (DyT 研究)"],
    pros: ["数值稳定，计算比 LN 更省访存，不依赖 batch size"],
    cons: ["作为独立 kernel 会有访存开销，建议算子融合"],
    bottlenecks: ["HBM 内存读写（用 fused residual add + RMSNorm 解决）"],
    troubleshooting: [{ symptom: "BF16 训练出现 NaN", cause: "平方累加精度不足", fix: "先 x.float() 计算 RMS 再 .type_as(x)。" }],
    bestPractices: ["使用 Pre-Norm 结构。", "在推理框架中开启 fused RMSNorm（Triton / FlashInfer）。"],
    whyQ: "为什么 Transformer 不使用 BatchNorm 而使用 LayerNorm/RMSNorm？",
    whyA: "NLP 序列长度不一、存在 Padding，且大模型训练单卡 micro-batch 往往很小（甚至为 1），BatchNorm 统计量噪声极大且训练/推理不一致；LN/RMSNorm 在单 Token 特征维独立计算，不受 batch 与长度影响。",
    whatQ: "Pre-Norm 相比 Post-Norm 有什么优缺点？",
    whatA: "Pre-Norm 保持直通残差路径，极易训练深层网络；缺点是深层激活方差会逐渐变大，因此最后输出层前需再加一层 Final RMSNorm，且部分研究指出极端深层下 Pre-Norm 的表征多样性略弱于 Post-Norm。",
    whenQ: "RMSNorm 能替代 LayerNorm 吗？",
    whenA: "在现代 LLM 预训练中几乎完全替代，质量相当且有约 7%~15% 左右的归一化算子开销节省（视具体内核实现而定）。",
    howQ: "手写混合精度 RMSNorm 时最重要的细节是什么？",
    howA: "必须在 FP32 精度下执行平方、求均值与开方倒数，避免 FP16/BF16 上溢或有效位截断。",
    projectStory: "在自定义 LoRA 训练内核优化中，我们引入了 Liger-Kernel 的融合 RMSNorm + CrossEntropy，有效降低了显存峰值并加快了吞吐。",
    sources: [{ title: "Root Mean Square Layer Normalization (Zhang & Sennrich, 2019)", url: "https://arxiv.org/abs/1910.07467", sourceType: "paper", publishedDate: "2019-10" }],
    relatedSlugs: ["transformer", "swiglu-ffn"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-architecture", slug: "swiglu-ffn",
    title: "FFN、GLU 与 SwiGLU 前馈网络", enTitle: "FFN & SwiGLU",
    aliases: ["SwiGLU", "FFN", "MLP", "SiLU", "GLU"],
    summary: "Transformer 中承载约 2/3 参数的逐位置前馈网络；SwiGLU 通过门控机制与 SiLU 激活显著提升语言模型表达能力。",
    difficulty: "intermediate", estimatedMinutes: 20, techVersion: "PaLM / Llama / Qwen",
    tags: ["SwiGLU", "FFN", "激活函数"],
    what: "FFN 对每个 Token 的隐向量独立做升维-非线性激活-降维变换（不跨 Token 交互）。SwiGLU 是门控线性单元 GLU 使用 Swish/SiLU 激活的变体。",
    whyCreated: "传统 ReLU FFN 存在神经元死亡区，GELU 虽平滑但缺少动态门控筛选通道特征的能力。",
    problemSolved: "以几乎相同的参数量和计算量，持续在语言模型困惑度（PPL）与下游基准上优于 ReLU/GELU FFN。",
    beforeAlternative: "两层矩阵（4d 隐藏维）的 ReLU 或 GELU FFN。",
    relationsSummary: "与 Attention 共同构成 Transformer Block；在 MoE 架构中，多个并行的 SwiGLU FFN 组成专家池。",
    architecture: "含三个矩阵：W_gate, W_up ∈ R^{d × d_ff} 与 W_down ∈ R^{d_ff × d}。为保持与传统 2 个 4d 矩阵（8d²）相同的总参数量，通常取 d_ff ≈ (8/3)d 并对齐至 128/256 倍数。",
    mechanism: "SiLU(x W_gate) 充当数据相关的软门控，逐元素调控线性分支 (x W_up) 的信息通过率。",
    dataFlow: ["x [B, L, d]", "gate=SiLU(xW_gate), up=xW_up", "gate ⊙ up [B, L, d_ff]", "W_down → [B, L, d]"],
    input: "X [B, L, d]", output: "Y [B, L, d]",
    steps: ["并行计算 gate 与 up 两个投影（可融合为一次 GEMM）", "对 gate 施加 SiLU 并与 up 逐元素相乘", "通过 W_down 投影回 d 维"],
    timeComplexity: "O(3 · L · d · d_ff) ≈ O(8 · L · d²)", spaceComplexity: "O(L · d_ff)",
    complexityNote: "很多研究表明 FFN 充当了 LLM 的键值记忆库（存储事实知识）。",
    formulas: [{
      label: "SwiGLU 计算公式",
      latex: "\\mathrm{SwiGLU}(x) = \\big(\\mathrm{SiLU}(x W_{\\text{gate}}) \\odot (x W_{\\text{up}})\\big) W_{\\text{down}}, \\quad \\mathrm{SiLU}(z) = z \\cdot \\sigma(z)",
      symbols: [{ symbol: "\\odot", meaning: "逐元素哈达玛积" }, { symbol: "\\sigma", meaning: "Sigmoid 函数" }],
      example: "d=4096 时，(8/3)d ≈ 10922，对齐至 256 倍数得 11008（Llama-2-7B）；Llama-3-8B 进一步扩至 14336。",
      usage: "Llama、Qwen、Mistral、DeepSeek 等现代大模型标准 FFN。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "SwiGLU 用 3 个较窄矩阵（8/3 d）替换传统 2 个较宽矩阵（4d），维持 8d² 总参数量。",
    visSteps: [
      { title: "合并 Gate/Up 投影", detail: "一次大矩阵乘法输出 2·d_ff 再 chunk 拆开，提升吞吐。" },
      { title: "SiLU 门控相乘", detail: "保留微弱负值梯度，动态抑制无关通道。" },
      { title: "Down 降维", detail: "映射回 d_model 并汇入残差流。" },
    ],
    scratchCode: `import numpy as np
def silu(x): return x / (1.0 + np.exp(-x))
def swiglu(x, w_gate, w_up, w_down):
    return (silu(x @ w_gate) * (x @ w_up)) @ w_down`,
    frameworkCode: `import torch.nn as nn, torch.nn.functional as F
class SwiGLU(nn.Module):
    def __init__(self, d, d_ff):
        super().__init__()
        self.gate_proj = nn.Linear(d, d_ff, bias=False)
        self.up_proj = nn.Linear(d, d_ff, bias=False)
        self.down_proj = nn.Linear(d_ff, d, bias=False)
    def forward(self, x):
        return self.down_proj(F.silu(self.gate_proj(x)) * self.up_proj(x))`,
    enterpriseCode: makeEnterprise("swiglu", "Swiglu", "LoRA 微调若预算充足，建议同时覆盖 gate/up/down 投影层以获得更佳效果"),
    suitable: ["几乎所有现代 LLM 与 MoE 专家层"],
    unsuitable: ["极度受限于算子支持的老旧端侧 NPU（仅支持 ReLU）"],
    selectionCriteria: "优先 SwiGLU；LoRA 微调时若仅加 q/v 效果不足，可扩展至 gate/up/down（all-linear）。",
    alternatives: ["GeGLU（Gemma 2 采用）", "GELU FFN（GPT-2/BERT）"],
    pros: ["门控表达力强，收敛更优"],
    cons: ["三个线性层引入额外中间激活显存"],
    bottlenecks: ["FFN 权重占全模型约 2/3，主导 Decode 访存"],
    troubleshooting: [{ symptom: "d_ff 未对齐导致 Tensor Core 慢", cause: "非 64/128/256 倍数", fix: "按 256 向上取整对齐。" }],
    bestPractices: ["LLM 线性层普遍去掉 bias=False 以节省开销并提升稳定性。", "LoRA 微调全线性层（含 FFN）通常显著优于仅微调 Q/V。"],
    whyQ: "为什么 SwiGLU 的隐藏维通常是 8/3 d 而不是 4d？",
    whyA: "传统 FFN 有 2 个矩阵（d×4d 和 4d×d），总参数 8d²；SwiGLU 有 3 个矩阵，设为 (8/3)d 时 3 × d × (8/3)d = 8d²，确保在等参数量下公平替代。",
    whatQ: "SiLU 相比 ReLU 有什么优势？",
    whatA: "SiLU 处处平滑可导、无零点硬截断，在负半轴保留小幅非单调响应，避免神经元死亡。",
    whenQ: "LoRA 微调时为什么要把 gate/up/down 也加入 target_modules？",
    whenA: "FFN 占据模型约 2/3 参数并承载大量领域知识映射，QLoRA 等论文实验表明对所有线性层加 LoRA 效果最接近全量微调。",
    howQ: "张量并行如何切分 SwiGLU？",
    howA: "gate_proj 与 up_proj 采用列并行，激活后直接本地逐元素相乘，down_proj 采用行并行，最后仅需一次 All-Reduce。",
    projectStory: "在垂类金融微调中，我们将 LoRA target 从仅 q_proj,v_proj 扩展为 all-linear（含 SwiGLU 三矩阵），在保持相同显存等级下明显提升了专业术语遵循度。",
    sources: [{ title: "GLU Variants Improve Transformer (Shazeer, 2020)", url: "https://arxiv.org/abs/2002.05202", sourceType: "paper", publishedDate: "2020-02" }],
    relatedSlugs: ["transformer", "moe", "lora-qlora"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-generation", slug: "kv-cache",
    title: "KV Cache 键值缓存与 Prefill/Decode", enTitle: "KV Cache, Prefill & Decode",
    aliases: ["KV Cache", "Prefill", "Decode", "预填充", "解码"],
    summary: "通过缓存历史 Token 的 Key 与 Value 向量，将自回归生成每步复杂度从 O(L²) 降至 O(L)，并将推理划分为计算密集的 Prefill 与带宽密集的 Decode。",
    difficulty: "intermediate", estimatedMinutes: 35, techVersion: "LLM 推理核心",
    isCore: true, labRoute: "/labs/inference",
    tags: ["KV Cache", "Prefill", "Decode", "推理加速"],
    what: "自回归 Decoder 每次生成 1 个新 Token。因 Causal Mask 限制，历史 Token 的 K、V 不会受未来 Token 影响，因此将其缓存在 GPU 显存中，后续每步只需计算最新 Token 的 q_t, k_t, v_t 并与缓存拼接。",
    whyCreated: "如果不缓存，每生成第 t 个 Token 都要对前 t 个 Token 重算全部层的 K、V，总计算量呈 O(L³) 暴涨。",
    problemSolved: "以空间（显存）换时间（算力），让大模型自回归生成达到可用延迟。",
    beforeAlternative: "无缓存的全序列重复前向传播（仅用于训练期并行 Teacher Forcing）。",
    relationsSummary: "直接催生 GQA/MLA 压缩、PagedAttention 分页管理、Prefix Caching 前缀复用与 PD 分离架构。",
    architecture: "Prefill 阶段并行处理全部 Prompt，算出首字（TTFT）并填充 KV Cache；Decode 阶段逐 Token 循环，读取全部权重与 KV Cache，决定单字速度（TPOT）。",
    mechanism: "Prefill 算术强度高（Compute-bound，看 GPU TFLOPS）；Decode 每次仅算 1 个 Token 向量（GEMV）却要搬运数十 GB 权重与 KV（Memory-bandwidth-bound，看 HBM GB/s）。",
    dataFlow: ["Prompt [B, L_p]", "Prefill (Parallel GEMM) → 首字 TTFT", "写入 KV Cache", "Decode Loop (1 token) → 读 KV → 追加 KV → TPOT"],
    input: "Prompt 序列 / 单个新 Token + 历史 KV Cache", output: "下一 Token 与更新后的 KV Cache",
    steps: ["Prefill：整段 Prompt 一次前向，写入各层 K/V 缓存", "Decode：输入上一步生成的单个 Token", "计算新 q_t, k_t, v_t，拼接至 K/V 缓存末尾", "q_t 与完整 K 缓存做注意力并加权 V 缓存", "输出新 Token 直至 EOS 或 max_tokens"],
    timeComplexity: "Prefill O(L_p²·d)；单步 Decode O(L·d)", spaceComplexity: "O(B · n_layers · n_kv · d_h · L)",
    complexityNote: "注意：不需要缓存 Query，因为每步只有最新 Token 的 q_t 参与查询历史。",
    formulas: [{
      label: "Decode 阶段理论 TPOT 下界",
      latex: "\\mathrm{TPOT} \\ge \\frac{\\mathrm{Size}(\\text{Weights}) + \\mathrm{Size}(\\text{KV Cache})}{\\mathrm{HBM\\ Bandwidth}}",
      symbols: [
        { symbol: "Weights", meaning: "当前精度下模型权重总字节数" },
        { symbol: "HBM\\ Bandwidth", meaning: "GPU 显存带宽（如 A100 ≈ 2 TB/s，H100 ≈ 3.35 TB/s）" },
      ],
      example: "70B BF16 权重约 140GB，在单卡等效 2TB/s 带宽下，仅读权重就需 ~70ms/token（≈14 tok/s）。",
      usage: "判断推理加速瓶颈并指导量化与并发批处理决策。",
    }],
    widgetType: "kv_cache",
    visCaption: "打开「模型推理实验室」交互调节模型、精度、序列长度与并发数，查看显存、TTFT/TPOT 与 PagedAttention。",
    visSteps: [
      { title: "Prefill 预填充", detail: "整段 Prompt 并行过网，计算密集，决定首字延迟 TTFT。", metric: "Compute-bound" },
      { title: "写入 KV Cache", detail: "保存所有层的历史 K/V 矩阵；Q 无需缓存。", metric: "2·L·n_kv·d_h·bytes" },
      { title: "Decode 逐字解码", detail: "每次仅算新 Token，带宽密集，决定 TPOT。", metric: "Memory-bound" },
      { title: "增大 Batch 提升吞吐", detail: "同一批请求共用一次权重读取，摊薄显存带宽成本。", metric: "TPS 随 Batch 上升" },
    ],
    scratchCode: `import numpy as np
# 单层 Decode 步骤示意
def decode_attn_step(q_t, k_t, v_t, k_cache, v_cache):
    k_all = np.concatenate([k_cache, k_t], axis=1)  # [B, L+1, d]
    v_all = np.concatenate([v_cache, v_t], axis=1)
    scores = (q_t @ k_all.swapaxes(-1, -2)) / np.sqrt(q_t.shape[-1])
    w = np.exp(scores - scores.max(-1, keepdims=True))
    w /= w.sum(-1, keepdims=True)
    return w @ v_all, (k_all, v_all)`,
    frameworkCode: `# Hugging Face Transformers 默认推理开启 use_cache=True
out = model.generate(**inputs, max_new_tokens=128, use_cache=True)
# 注意：训练开启 gradient_checkpointing 时必须关闭 use_cache=False`,
    enterpriseCode: makeEnterprise("kv_budget", "KvBudget", "超长多轮对话在接近 max_model_len 前主动做上下文摘要压缩"),
    suitable: ["所有自回归 LLM 在线与离线推理"],
    unsuitable: ["反向传播训练阶段（训练并行一次计算全部位置，无需 KV Cache）"],
    selectionCriteria: "线上必开 KV Cache，并搭配 PagedAttention 与 Prefix Caching。",
    alternatives: ["滑动窗口 KV 驱逐（StreamingLLM）", "KV 量化（FP8/INT4）"],
    pros: ["大幅降低自回归生成总计算量"],
    cons: ["随序列长度与并发线性增长，易成显存瓶颈"],
    bottlenecks: ["显存碎片（PagedAttention 解决）与长 Prefill 阻塞 Decode（Chunked Prefill / PD 分离解决）"],
    troubleshooting: [{ symptom: "并发高时 TPOT 突然尖刺抖动", cause: "新到达的长 Prompt Prefill 抢占了正在 Decode 的 batch", fix: "开启 vLLM --enable-chunked-prefill，超大规模集群采用 PD 分离。" }],
    bestPractices: ["多轮对话与 RAG 固定系统提示词放在最前面，最大化 Prefix Caching 命中率。", "量化权重优先用 AWQ/FP8 以直接降低 Decode 读权重时间。"],
    whyQ: "为什么 KV Cache 只缓存 K 和 V，不缓存 Q？",
    whyA: "在单向 Causal Attention 中，生成第 t 个 Token 时只需要计算 q_t 对历史 k_1..k_t 的相似度，历史的 q_1..q_{t-1} 永远不会再被复用。",
    whatQ: "Prefill 和 Decode 的硬件瓶颈分别是什么？为什么提高 batch size 能显著提高 TPS？",
    whatA: "Prefill 是计算密集型（算力瓶颈），Decode 是访存密集型（HBM 带宽瓶颈）。Decode 时同一份模型权重读进计算单元后可同时服务整个 batch，因此增大 batch 能大幅摊薄权重读取耗时、提升系统总吞吐 TPS。",
    whenQ: "什么时候需要引入 PD（Prefill-Decode）分离部署？",
    whenA: "当业务同时包含超长输入（如 16K~64K 文档分析）与严格交互 SLA（要求低 TTFT 且平滑 TPOT），单机混布导致长 Prefill 持续阻塞 Decode 时。",
    howQ: "如何避免多轮对话中 Prefix Caching 频繁失效？",
    howA: "保持 Prompt 前缀字节级完全一致：把动态时间戳、用户随机 ID 和每次变化的检索结果放到 System Prompt 之后，而不是插在最开头。",
    projectStory: "在 Agent 客服工作流中，我们把原本插在 System Prompt 第一行的「当前精确到秒的时间」移到了最后一条用户消息中，Prefix Caching 命中率大幅提升。",
    sources: [{ title: "vLLM: Efficient Memory Management with PagedAttention", url: "https://arxiv.org/abs/2309.06180", sourceType: "paper", publishedDate: "2023-09" }],
    relatedSlugs: ["mha-mqa-gqa-mla", "pagedattention-continuous-batching", "inference-metrics"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-generation", slug: "decoding-sampling",
    title: "Decoding 采样：Temperature / Top-K / Top-P", enTitle: "Decoding & Sampling Strategies",
    aliases: ["Temperature", "Top-K", "Top-P", "Nucleus Sampling", "Beam Search", "Greedy"],
    summary: "将词表 Logits 转化为最终输出文本的解码策略：精确控制确定性、创造力、重复惩罚与结构化输出可靠性。",
    difficulty: "beginner", estimatedMinutes: 25, techVersion: "LLM 推理通用",
    labRoute: "/labs/transformer",
    tags: ["Sampling", "Temperature", "Top-K", "Top-P", "Beam Search"],
    what: "模型输出的是词表维度的未归一化打分（Logits）。解码策略决定如何从 Logits 中选出下一个 Token：包括贪心（Greedy）、束搜索（Beam Search）以及随机采样（Temperature + Top-K + Top-P）。",
    whyCreated: "纯贪心搜索容易陷入平庸或死循环重复；直接按原始 Softmax 采样又可能抽到极低概率的荒谬长尾词。",
    problemSolved: "在事实准确性（低随机性）与表达多样性（高随机性）之间提供连续可控的调节旋钮。",
    beforeAlternative: "传统机器翻译中以 Beam Search 为主。",
    relationsSummary: "位于 Transformer LM Head 之后；配合 Guided Decoding（JSON Schema/FSM）可强制合法结构化输出。",
    architecture: "标准流水线：Logits → Repetition/Presence Penalty → ÷ Temperature → Softmax → Top-K 截断 → Top-P 核采样截断 → 重归一化 → 多项式抽样。",
    mechanism: "Temperature T 越小（→0），分布越尖锐接近 Greedy；T 越大（>1），分布越平坦越随机。Top-P（Nucleus）动态保留累计概率刚好达到 p 的最小候选集，相比固定数量的 Top-K 更能自适应分布形态。",
    dataFlow: ["Logits [V]", "÷ Temperature", "Softmax → Probs", "Top-K / Top-P Filter", "Renormalize", "Sample Token"],
    input: "Logits [V] 与采样超参", output: "单个选中 Token ID",
    steps: ["应用重复惩罚（可选）", "将 Logits 除以 Temperature T", "Softmax 转为概率分布", "截断排名 >K 或累计概率超过 P 的尾部 Token", "对剩余概率重归一化并按概率抽样"],
    timeComplexity: "O(V log V)（排序/Top-K）", spaceComplexity: "O(V)",
    complexityNote: "Greedy 等价于 argmax(logits)，无需随机抽样（注意浮点并行仍可能带来极微小非确定性）。",
    formulas: [{
      label: "带温度的 Softmax",
      latex: "p_i = \\frac{\\exp(z_i / T)}{\\sum_{j=1}^V \\exp(z_j / T)}",
      symbols: [{ symbol: "z_i", meaning: "第 i 个 Token 的原始 Logit" }, { symbol: "T > 0", meaning: "温度参数，控制概率分布熵" }],
      example: "Logits=[2, 1]：T=1 时概率 [0.73, 0.27]；T=0.2 时 [0.993, 0.007]；T=2 时 [0.62, 0.38]。",
      usage: "代码/SQL/JSON 抽取常用 T=0~0.2；创意写作常用 T=0.7~0.9。",
    }],
    widgetType: "softmax_temp",
    visCaption: "可在「Transformer 实验室」实时拖动 Temperature、Top-K、Top-P 滑块观察每个候选 Token 的概率与截断原因。",
    visSteps: [
      { title: "温度缩放", detail: "T<1 尖锐聚焦高概率词，T>1 平滑鼓励探索。" },
      { title: "Top-K 截断", detail: "只保留概率最高的前 K 个候选。" },
      { title: "Top-P 核采样", detail: "按累计概率动态截断尾部噪音。" },
      { title: "重归一化采样", detail: "确保保留集合概率和重新为 1 后抽样。" },
    ],
    scratchCode: `import numpy as np
def sample_token(logits, temperature=0.8, top_k=5, top_p=0.9):
    scaled = logits / max(temperature, 1e-5)
    probs = np.exp(scaled - scaled.max())
    probs /= probs.sum()
    idx = np.argsort(probs)[::-1]
    keep = idx[:top_k]
    cum = np.cumsum(probs[keep])
    cutoff = np.searchsorted(cum, top_p) + 1
    keep = keep[:max(1, cutoff)]
    p_keep = probs[keep] / probs[keep].sum()
    return int(np.random.choice(keep, p=p_keep))`,
    frameworkCode: `# OpenAI 兼容 API 调用示例
# client.chat.completions.create(model="...", messages=..., temperature=0.1, top_p=0.95, seed=42)`,
    enterpriseCode: makeEnterprise("sample", "Sample", "SQL/JSON/Tool Calling 强制使用低温（0~0.1）+ 约束解码（response_format）"),
    suitable: ["全部文本生成与结构化输出场景"],
    unsuitable: ["开放式对话中盲目使用大束宽 Beam Search（易生成枯燥重复句且显存翻倍）"],
    selectionCriteria: "官方通常建议只重点调节 Temperature 或 Top-P 之一；事实/代码/Agent 路由用低温，创意/头脑风暴用中高温。",
    alternatives: ["Min-P Sampling", "Speculative Decoding（保持分布不变的加速方法）"],
    pros: ["无需重训即可灵活调控生成风格与风险"],
    cons: ["高温会显著增加幻觉与格式错误概率"],
    bottlenecks: ["超大词表下全量排序耗时（GPU 用 radix select 优化）"],
    troubleshooting: [{ symptom: "T=0 但两次结果偶尔不同", cause: "GPU 浮点加法非结合律、动态 Batching 与 MoE 路由微差", fix: "固定 seed 并在业务逻辑层做幂等容错。" }],
    bestPractices: ["RAG 问答与 NL2SQL 将 temperature 设为 0~0.15。", "配合 JSON Schema 约束解码保障字段完整。"],
    whyQ: "Top-P 相比 Top-K 有什么核心优势？",
    whatA: "Temperature 缩放 Logits 控制分布熵；Top-K 截断固定数量；Top-P 截取累计概率达 p 的动态集合。当分布极尖锐（如填空题）时 Top-P 自动只留 1~2 个词防止选错；当分布平坦时自动放宽候选保持多样性。",
    whyA: "Top-K 无论模型确定与否都强行保留 K 个词：确定时容易引入低概率垃圾词，不确定时又可能切掉合理词；Top-P 按概率质量自适应调整候选集大小。",
    whatQ: "请简述 logits 经过 Temperature、Top-K、Top-P 的完整处理顺序。",
    whenQ: "为什么现代大模型对话很少用 Beam Search？",
    whenA: "Beam Search 偏好高全局似然但缺乏信息量的通用短句（且显存随 beam_size 倍增）；它更适合机器翻译、ASR 等目标空间受限任务。",
    howQ: "线上如何确保 Agent 输出严格合法的 JSON？",
    howA: "组合三层保障：1）低温（0~0.1）；2）启用原生 Structured Outputs / Outlines / vLLM guided_json 状态机掩码；3）后端 Pydantic 校验 + 带错误反馈的有限次重试。",
    projectStory: "在简历解析 Agent 中，通过将 temperature 从 0.7 降至 0.0 并启用 JSON Schema 约束，格式解析失败率几乎归零。",
    sources: [{ title: "The Curious Case of Neural Text Degeneration (Top-P, 2019)", url: "https://arxiv.org/abs/1904.09751", sourceType: "paper", publishedDate: "2019-04" }],
    relatedSlugs: ["transformer", "structured-output-prompt", "speculative-decoding"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-architecture", slug: "moe",
    title: "MoE 混合专家架构", enTitle: "Mixture of Experts (MoE)",
    aliases: ["MoE", "Sparse MoE", "DeepSeekMoE", "Mixtral"],
    summary: "用多个并行 FFN 专家替代单一稠密 FFN，每次前向仅由路由器激活少量专家（Top-K），实现总参数与计算量的解耦。",
    difficulty: "advanced", estimatedMinutes: 35, techVersion: "Mixtral / DeepSeek-V3",
    tags: ["MoE", "稀疏激活", "DeepSeek", "Mixtral"],
    what: "MoE 将 Transformer 的 FFN 层替换为 N 个独立专家网络 + 一个轻量门控路由器（Router）。每个 Token 仅路由到 Top-K（如 K=2 或 8）个专家计算并加权求和。",
    whyCreated: "Dense 模型每扩大参数量，训练和推理的 FLOPs 就同步线性暴涨，算力成本难以承受。",
    problemSolved: "用近似小模型的推理/训练算力，获得接近超大总参数模型的知识容量与性能。",
    beforeAlternative: "纯粹增大 d_model 与层数的 Dense 模型。",
    relationsSummary: "替换 SwiGLU FFN；DeepSeek-V2/V3/R1 结合 MLA + 细粒度专家 + 共享专家（Shared Experts）+ 无辅助损失负载均衡。",
    architecture: "Router(x) = Softmax(TopK(x W_g))；DeepSeekMoE 引入细粒度切分与常驻共享专家捕获通用知识。",
    mechanism: "若不加干预，Router 会把所有 Token 集中派给少数几个“明星专家”（路由坍缩）。传统做法加 Auxiliary Load Balancing Loss；DeepSeek-V3 引入动态偏置（Auxiliary-loss-free balancing）避免干扰语言模型主损失。",
    dataFlow: ["x [B, L, d]", "Router 打分", "选 Top-K 专家", "Dispatch / All-to-All", "专家计算 & 加权汇总"],
    input: "隐状态 X", output: "加权汇总后的 FFN 输出",
    steps: ["Router 计算每个 Token 对 N 个专家的门控分数", "选取 Top-K 专家并归一化权重", "（多卡 EP 时）通过 All-to-All 分发 Token 到对应专家", "加权合并各激活专家输出（及共享专家输出）"],
    timeComplexity: "按激活参数量计算（如 DeepSeek-V3 总 671B / 激活 37B）",
    spaceComplexity: "显存仍需装载全部总参数（含未激活专家）",
    complexityNote: "注意：MoE 省的是算力（FLOPs），不是显存（VRAM）！",
    formulas: [{
      label: "稀疏 MoE 输出",
      latex: "y = \\sum_{i \\in \\mathrm{TopK}(G(x))} G(x)_i \\cdot E_i(x)",
      symbols: [{ symbol: "G(x)", meaning: "门控路由网络输出的归一化权重" }, { symbol: "E_i", meaning: "第 i 个 SwiGLU 专家网络" }],
      example: "Mixtral 8×7B 总参数约 46.7B，每 Token 激活 2 个专家（约 12.9B 激活参数）。",
      usage: "前沿超大开源模型（DeepSeek-V3/R1、Mixtral、Qwen2.5-MoE 等）。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "MoE 实现「大知识容量 + 低单步激活算力」，但部署仍需容纳全量权重显存。",
    visSteps: [
      { title: "Router 打分", detail: "轻量线性层为每个 Token 计算各专家亲和度。" },
      { title: "Top-K 稀疏选择", detail: "仅激活得分最高的少数专家，其余跳过计算。" },
      { title: "共享专家（DeepSeekMoE）", detail: "少量专家始终激活，防止通用知识在各路由专家间冗余复制。" },
      { title: "负载均衡", detail: "确保各卡专家负载均匀，避免长尾木桶效应。" },
    ],
    scratchCode: `import numpy as np
def router_topk(x, w_gate, k=2):
    logits = x @ w_gate  # [L, N_experts]
    idx = np.argpartition(logits, -k, axis=-1)[:, -k:]
    vals = np.take_along_axis(logits, idx, axis=-1)
    w = np.exp(vals - vals.max(-1, keepdims=True))
    w /= w.sum(-1, keepdims=True)
    return idx, w`,
    frameworkCode: `# 在推理框架（vLLM / SGLang）中，MoE 支持 Expert Parallel (EP) + FP8 权重
# vllm serve deepseek-ai/DeepSeek-V3 --enable-expert-parallel --tensor-parallel-size 8`,
    enterpriseCode: makeEnterprise("moe_route", "MoeRoute", "监控各专家 Token 命中分布，排查微调后的路由偏移与负载倾斜"),
    suitable: ["高吞吐大集群云端推理、追求极致预训练性价比的超大模型"],
    unsuitable: ["显存受限的端侧设备（装不下全量参数）或极小数据全量微调（易过拟合）"],
    selectionCriteria: "显存充足且追求高性价比/低延迟生成选 MoE；单卡小显存环境选同显存级别的 Dense 模型。",
    alternatives: ["Dense 模型", "多模型路由（应用层 Router）"],
    pros: ["同等算力下性能显著超越 Dense 模型", "训练成本与推理延迟更低"],
    cons: ["静态显存占用依然庞大", "多卡训练/推理需高速互联支撑 All-to-All 通信"],
    bottlenecks: ["Expert Parallel 跨节点 All-to-All 通信与显存容量"],
    troubleshooting: [{ symptom: "MoE 微调后通用能力下降明显", cause: "小样本导致路由分布坍缩", fix: "优先冻结 Router 或加大正则/Dropout，增加通用回放数据。" }],
    bestPractices: ["使用 FP8/INT4 量化显著降低 MoE 总显存门槛。", "大并发场景结合 EP+DP 部署提升单专家矩阵利用率。"],
    whyQ: "为什么说 MoE 省算力但不省显存？",
    whyA: "虽然每个 Token 只经过 Top-K 个专家，但因为一个 batch 内不同 Token 可能命中任意专家，GPU 显存必须常驻全部 N 个专家的权重（例如 Mixtral 8×7B 需加载 46.7B 权重而非 12.9B）。",
    whatQ: "DeepSeek-V3 的 MoE 架构有哪些关键创新？",
    whatA: "1）细粒度专家划分 + 共享专家（Shared Experts）；2）Auxiliary-loss-free 无辅助损失负载均衡（通过动态调整路由偏置）；3）配合 FP8 混合精度训练与 DualPipe 流水线通信重叠。",
    whenQ: "同样是 40B~70B 显存预算，如何比较 Dense 与 MoE？",
    whenA: "在低并发场景两者都受限于显存带宽（MoE 需读权重少但 batch 增大后会趋近全读）；在足够显存与高算力下，MoE 通常以更少 FLOPs 达到更高能力上限。",
    howQ: "微调 MoE 模型时有哪些特别需要注意的工程坑？",
    howA: "控制学习率更保守、注意是否冻结门控 Router、保证单卡 batch 足以覆盖各专家避免通信空转、使用最新 PEFT/Megatron-Core 版本。",
    projectStory: "在私有化选型评审中，团队排除了因单机显存不足无法承载的大型 MoE，转而部署 32B Dense 量化模型并通过 API 路由将复杂任务分发至云端旗舰 MoE。",
    sources: [
      { title: "Mixtral of Experts (Mistral AI, 2024)", url: "https://arxiv.org/abs/2401.04088", sourceType: "paper", publishedDate: "2024-01" },
      { title: "DeepSeek-V3 Technical Report (2024)", url: "https://arxiv.org/abs/2412.19437", sourceType: "paper", publishedDate: "2024-12" },
    ],
    relatedSlugs: ["swiglu-ffn", "mainstream-llm-architectures", "vllm-sglang"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-architecture", slug: "mainstream-llm-architectures",
    title: "主流开源 LLM 架构对比（Llama/Qwen/DeepSeek/Gemma/Mistral）",
    enTitle: "Mainstream LLM Architectures",
    aliases: ["Llama", "Qwen", "DeepSeek", "Gemma", "Mistral"],
    summary: "基于官方发布报告，精准梳理 Llama 3.1/3.3、Qwen2.5、DeepSeek-V3/R1、Gemma 2、Mistral 的参数规模、注意力机制、词表与架构特色。",
    difficulty: "intermediate", estimatedMinutes: 40, techVersion: "2024–2025 官方公开版",
    isCore: true, labRoute: "/compare",
    tags: ["Llama", "Qwen", "DeepSeek", "Gemma", "Mistral", "选型"],
    what: "汇总五大代表性开源权重/开放架构模型家族的核心技术规格（严格依据官方技术报告，标注具体版本，杜绝编造）。",
    whyCreated: "企业选型与算法面试频繁考察主流模型的架构差异、许可证与中文/代码/推理侧重。",
    problemSolved: "建立清晰的横向架构坐标系，避免仅凭榜单热度盲目选型。",
    beforeAlternative: "零散查阅各家博客与 Hugging Face config.json。",
    relationsSummary: "综合应用了 GQA、MLA、RoPE、RMSNorm、SwiGLU/GeGLU、MoE、GRPO 等底层模块；详见「技术选型中心」。",
    architecture: "除 DeepSeek-V3 采用 MLA + MoE 外，其余四大主力家族（Llama 3.1、Qwen2.5、Gemma 2、Mistral）均以 Pre-Norm Decoder-only + GQA + RoPE 为主骨架，在词表、归一化与窗口上各有创新。",
    mechanism: "关键官方版本核对：\n• Llama-3.1 (2024-07): 8B/70B/405B Dense，GQA，128K 上下文，词表 128K，RoPE base 500K。\n• Llama-3.3-70B (2024-12): 同为 70B Dense GQA，重点优化指令跟随与推理性价比。\n• Qwen2.5 (2024-09): 0.5B~72B Dense，GQA，SwiGLU，QKV 含 bias，128K 上下文，词表 ~152K，中文与代码/数学突出（多数尺寸 Apache 2.0）。\n• DeepSeek-V3 (2024-12) & R1 (2025-01): 671B 总参 / 37B 激活 MoE，MLA，128K 上下文，FP8 训练，MTP 多 Token 预测，MIT 许可。\n• Gemma 2 (2024-06): 2B/9B/27B Dense，GQA，交替使用局部滑动窗口与全局注意力，GeGLU，Logit Soft-capping。\n• Mistral-7B-v0.3 (2024-05) / Mixtral 8×7B (2023-12): GQA，32K 上下文，Apache 2.0。",
    dataFlow: ["业务约束（显存/语言/合规）", "比对架构与许可", "固定评测集打分", "压测 TTFT/TPS", "确定主/备模型"],
    input: "业务需求与硬件资源", output: "合规且高性价比的基础模型清单",
    steps: ["明确数据合规与开源许可证（MIT/Apache 2.0 vs 自定义协议）", "核对中文/代码/多模态/长文本需求", "核对单卡/多卡显存与 GQA/MLA 推理开销", "在自有业务评测集跑真实盲测与压测"],
    timeComplexity: "选型评估 O(1) 次基准", spaceComplexity: "视所选模型参数与量化精度",
    complexityNote: "开源模型迭代极快，具体参数请始终以 Hugging Face 对应仓库的 config.json 与 LICENSE 文件为准。",
    formulas: [{
      label: "权重加载显存快速估算",
      latex: "\\mathrm{VRAM}_{\\text{weights}} \\approx \\text{Params(B)} \\times \\text{bytes}(\\text{precision})",
      symbols: [{ symbol: "bytes", meaning: "BF16=2, FP8/INT8≈1, INT4≈0.55（含缩放因子）" }],
      example: "Qwen2.5-32B BF16 约 65GB；AWQ INT4 约 18GB（可装入单卡 4090 24GB）。",
      usage: "快速初筛可落地的模型尺寸。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "前往「技术选型中心」查看完整横向对比矩阵与交互式业务决策树。",
    visSteps: [
      { title: "Llama 3.1 / 3.3", detail: "8B/70B/405B · GQA · 128K · 英文与工具生态极强（Llama 3 社区许可）。" },
      { title: "Qwen2.5", detail: "0.5B~72B · GQA · 152K 词表 · 中文/代码强（主力 Apache 2.0）。" },
      { title: "DeepSeek-V3 / R1", detail: "671B/37B MoE · MLA · MTP · R1 引入 GRPO 强推理（MIT 许可）。" },
      { title: "Gemma 2 & Mistral", detail: "Gemma 2 交替局部/全局注意力；Mistral 轻量高效与 Mixtral MoE。" },
    ],
    scratchCode: `# 快速查看 HF config.json 关键架构字段
sample_configs = [
    {"name": "Llama-3.1-8B", "layers": 32, "heads": 32, "kv": 8, "vocab": 128256},
    {"name": "Qwen2.5-7B", "layers": 28, "heads": 28, "kv": 4, "vocab": 152064},
]
for c in sample_configs:
    print(c["name"], "GQA ratio:", c["heads"] // c["kv"])`,
    frameworkCode: `from transformers import AutoConfig
cfg = AutoConfig.from_pretrained("Qwen/Qwen2.5-7B-Instruct")
print(cfg.architectures, cfg.num_hidden_layers, cfg.num_key_value_heads, cfg.vocab_size)`,
    enterpriseCode: makeEnterprise("model_router", "ModelRouter", "在网关层抽象 OpenAI 协议，实现主模型与备用模型零代码切换"),
    suitable: ["企业私有化部署选型、微调基座评估与面试架构对比"],
    unsuitable: ["直接拿未校验的过时排行榜截图做采购决策"],
    selectionCriteria: "综合评估：中文/英文能力、工具调用可靠性、许可证商用限制、显存预算与微调/推理生态。",
    alternatives: ["闭源托管模型 API（配合多模型路由）"],
    pros: ["数据完全私有可控，支持深度垂类微调与成本锁定"],
    cons: ["需自行承担 GPU 运维、升级与安全护栏责任"],
    bottlenecks: ["超大模型（70B+/671B）对多卡互联与显存成本要求高"],
    troubleshooting: [{ symptom: "更换模型后 Tool Calling 格式失效", cause: "不同模型工具调用模板差异大", fix: "在 vLLM 启动参数中指定对应 --tool-call-parser（如 hermes/llama3_json）。" }],
    bestPractices: ["中文企业应用优先在 Qwen2.5 与 DeepSeek 系列间建立基准。", "永远维护至少两家模型供应商/基座防止锁定。"],
    whyQ: "为什么中文企业场景往往优先评估 Qwen 与 DeepSeek 家族？",
    whyA: "两者在预训练语料中中文占比高、词表对中文压缩率更优（更省 Token 与更快解码），且主力版本采用对商用友好的 Apache 2.0 / MIT 开源许可。",
    whatQ: "Qwen2.5 与 Llama-3.1 在细节架构上有哪些差异？",
    whatA: "例如 Qwen2.5 在 Q/K/V 线性投影中保留了 bias（Llama 无 bias），词表更大（~152K vs 128K），且提供了更细密的尺寸梯度（0.5B/1.5B/3B/7B/14B/32B/72B）。",
    whenQ: "什么时候选择 DeepSeek-R1 这类推理模型，什么时候选择通用指令模型？",
    whenA: "数学推导、复杂代码、架构设计与多步规划优先推理模型；简单意图分类、信息抽取、低延迟客服对话则选常规指令模型（成本更低、TTFT/总延迟更短）。",
    howQ: "如何在企业内建立客观的模型升级评测机制？",
    howA: "沉淀 200~500 条脱敏真实业务 Golden Set（含边界与安全用例），使用 LLM-as-a-Judge + 规则校验 + 人工抽检，同时记录成本与延迟回归。",
    projectStory: "在跨境电商平台中，我们采用分层路由：简单商品标签归类走 Qwen2.5-7B/14B，复杂利润与合规风险推理走 DeepSeek 推理模型，兼顾质量与总成本。",
    sources: [
      { title: "The Llama 3 Herd of Models (Meta, 2024)", url: "https://arxiv.org/abs/2407.21783", sourceType: "paper", publishedDate: "2024-07" },
      { title: "Qwen2.5 Technical Report (2024)", url: "https://arxiv.org/abs/2412.15115", sourceType: "paper", publishedDate: "2024-12" },
      { title: "DeepSeek-V3 Technical Report (2024)", url: "https://arxiv.org/abs/2412.19437", sourceType: "paper", publishedDate: "2024-12" },
    ],
    relatedSlugs: ["transformer", "mha-mqa-gqa-mla", "moe", "reasoning-test-time-compute"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-architecture", slug: "encoder-decoder-architectures",
    title: "BERT / GPT / T5 三大架构路线", enTitle: "Encoder-only, Decoder-only & Enc-Dec",
    aliases: ["BERT", "GPT", "T5", "Causal LM", "Masked LM", "Prefix LM"],
    summary: "系统对比 Encoder-only（BERT）、Decoder-only（GPT/Llama）与 Encoder-Decoder（T5）的注意力掩码、预训练目标与演进分水岭。",
    difficulty: "beginner", estimatedMinutes: 25, techVersion: "NLP 经典演进",
    tags: ["BERT", "GPT", "T5", "MLM", "CLM"],
    what: "基于 Transformer 的三大架构分支：Encoder-only（双向注意力 + MLM）、Decoder-only（单向因果掩码 + Next Token Prediction）、Encoder-Decoder（双向编码 + 交叉注意力解码 + Span Corruption）。",
    whyCreated: "早期研究者认为理解任务需要双向语境（BERT），生成任务需要单向解码（GPT），翻译/摘要需要编码-解码（T5）。",
    problemSolved: "揭示了为何在大规模预训练与统一对话范式下，Decoder-only 凭借更高的训练效率与涌现能力成为通用大模型赢家，而 Encoder 依然统治 Embedding/Reranker。",
    beforeAlternative: "针对每个 NLP 子任务单独设计专用 RNN/CNN 架构。",
    relationsSummary: "均源自 Transformer；Embedding 与 Cross-Encoder Reranker 仍大量基于 Encoder-only（BERT/XLM-RoBERTa）。",
    architecture: "核心区别仅在于 Attention Mask 形态与是否包含 Cross-Attention。",
    mechanism: "Causal LM 对序列中 100% 的 Token 都计算预测损失（样本利用率高），且天然兼容 KV Cache 与 In-Context Learning；MLM 每次仅对约 15% 被遮蔽的 Token 计算损失。",
    dataFlow: ["BERT: 双向全连接 Mask", "GPT: 下三角 Causal Mask", "T5: 编码双向 + 解码下三角 + CrossAttn"],
    input: "Token 序列与对应 Mask", output: "上下文表示（Encoder）或生成序列（Decoder）",
    steps: ["根据任务确定双向或因果掩码", "选择对应预训练目标（MLM/CLM/Span）", "微调或直接指令提示推理"],
    timeComplexity: "均含 O(L²·d) 注意力", spaceComplexity: "Decoder-only 参数最紧凑统一",
    complexityNote: "现代 Embedding 模型（如 E5-Mistral、BGE-EN-ICL）也开始探索基于 Decoder 修改为双向注意力。",
    formulas: [{
      label: "Causal LM 自回归似然",
      latex: "P(x_1, \\dots, x_T) = \\prod_{t=1}^{T} P(x_t \\mid x_1, \\dots, x_{t-1})",
      symbols: [{ symbol: "x_t", meaning: "第 t 个位置的 Token" }],
      example: "将分类、翻译、问答、代码全部统一为「给定前缀预测下一个 Token」。",
      usage: "所有现代生成式大语言模型的预训练与 SFT 目标。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "三种架构的本质差异集中在 Attention Mask 形状与 Cross-Attention。",
    visSteps: [
      { title: "Encoder-only (BERT)", detail: "双向可见，擅长分类、NER、Embedding 与 Reranker。" },
      { title: "Decoder-only (GPT)", detail: "下三角因果掩码，100% Token 参与损失，成通用 LLM 主流。" },
      { title: "Encoder-Decoder (T5)", detail: "双向编码+自回归解码，擅长翻译、摘要与低参数 seq2seq。" },
    ],
    scratchCode: `import numpy as np
L = 4
bert_mask = np.ones((L, L), dtype=int)
gpt_mask = np.tril(np.ones((L, L), dtype=int))
print("BERT:\\n", bert_mask, "\\nGPT:\\n", gpt_mask)`,
    frameworkCode: `# BERT 用于 Embedding/Rerank，GPT/Llama/Qwen 用于生成
# AutoModel / AutoModelForSequenceClassification / AutoModelForCausalLM`,
    enterpriseCode: makeEnterprise("arch_select", "ArchSelect", "RAG 系统中典型组合：Encoder 做检索/重排 + Decoder 做最终生成"),
    suitable: ["Encoder：Embedding/Reranker/分类/安全审核", "Decoder：通用生成/对话/Agent"],
    unsuitable: ["用 70B Decoder 去做毫秒级敏感词二分类（应用轻量 Encoder/DeBERTa）"],
    selectionCriteria: "判别与表示任务优先 Encoder；生成与多任务泛化优先 Decoder-only。",
    alternatives: ["Prefix LM（如 GLM-130B / UniLM）"],
    pros: ["分工明确，组合使用性价比极高"],
    cons: ["维护多套架构增加部署复杂度"],
    bottlenecks: ["Encoder 长度受限（传统 BERT 512，ModernBERT/BGE-M3 已扩至 8192）"],
    troubleshooting: [{ symptom: "RAG 重排延迟太高", cause: "误用大模型 Decoder 逐条打分", fix: "改用 300M~560M Cross-Encoder Reranker。" }],
    bestPractices: ["工业级 AI 系统常采用「小 Encoder 路由/检索/护栏 + 大 Decoder 生成」混合架构。"],
    whyQ: "为什么现在通用大模型几乎全是 Decoder-only，而不是 Encoder-Decoder？",
    whyA: "1）Causal LM 所有 Token 都参与梯度更新，训练效率高于仅 15% 的 MLM；2）在超大参数与 Zero-shot/Few-shot 泛化上，Decoder-only 表现更稳健；3）单塔结构统一简洁，天然适配 KV Cache 增量解码与多轮对话。",
    whatQ: "BERT 在今天的 RAG 架构中是否已经过时？",
    whatA: "完全没有。几乎所有主流 Dense Embedding（BGE、E5）和 Cross-Encoder Reranker 以及轻量级 Guardrails 分类器，依然基于双向 Encoder 架构。",
    whenQ: "什么时候还会选择 Encoder-Decoder（如 T5 / Whisper / Flan-T5）？",
    whenA: "专用机器翻译、语音转文本（Whisper）、或小参数（<1B）定向文本摘要/纠错任务中，Encoder-Decoder 依然非常高效。",
    howQ: "如何在实际项目中协同使用三类模型降低 80% 推理成本？",
    howA: "用轻量 Encoder 完成意图分类、敏感词检测、向量召回与重排，只把最核心的 3~5 段上下文交给 Decoder-only 大模型生成。",
    projectStory: "在客服质检系统中，我们先用微调后的小型 Encoder 过滤掉 85% 常规无风险会话，仅将 15% 疑似违规会话交给大语言模型做细粒度归因。",
    sources: [
      { title: "BERT: Pre-training of Deep Bidirectional Transformers", url: "https://arxiv.org/abs/1810.04805", sourceType: "paper", publishedDate: "2018-10" },
      { title: "T5: Exploring the Limits of Transfer Learning", url: "https://arxiv.org/abs/1910.10683", sourceType: "paper", publishedDate: "2019-10" },
    ],
    relatedSlugs: ["transformer", "embedding", "cross-encoder-reranker"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-generation", slug: "scaling-laws",
    title: "Scaling Laws 缩放定律", enTitle: "Scaling Laws (Kaplan & Chinchilla)",
    aliases: ["Chinchilla", "缩放定律", "幂律"],
    summary: "揭示模型测试损失与参数量 N、数据量 D、算力预算 C 之间的幂律关系，以及 Chinchilla 计算最优与推理最优权衡。",
    difficulty: "intermediate", estimatedMinutes: 25, techVersion: "Chinchilla & Over-training",
    tags: ["Scaling Laws", "Chinchilla", "预训练"],
    what: "Scaling Laws 指出，在不受另外两项瓶颈制约时，语言模型的交叉熵损失随模型参数 N、训练 Token 数 D 和总算力 C 呈平滑幂律下降。",
    whyCreated: "千亿模型训练耗资数千万美元，需要通过小模型实验精准外推最优参数与数据配比。",
    problemSolved: "避免“模型过大但训练数据严重不足”（如早期 175B GPT-3 仅训 300B tokens），指导算力预算分配。",
    beforeAlternative: "凭经验试错或盲目堆大参数量。",
    relationsSummary: "直接驱动现代「过训练（Over-training）」策略（如 Llama 3 8B 训 15T tokens）；最新延伸为 Test-time Compute Scaling。",
    architecture: "经验公式 C ≈ 6 N D（Dense Transformer 前向 2ND + 反向 4ND）。",
    mechanism: "Chinchilla（Hoffmann et al., 2022）发现：在固定训练算力下，N 与 D 应等比例放大，最优配比约为每 1 个参数对应 20 个 Token（D ≈ 20N）。但考虑**推理部署成本**后，工业界刻意选择过训练小模型（如 8B 训 15T ≈ 1875N），以大幅降低线上单次推理成本。",
    dataFlow: ["固定算力 C", "训练最优 D ≈ 20N", "推理最优 → 缩小 N、猛增 D (Over-training)"],
    input: "算力预算 C（FLOPs）", output: "最优 N 与 D 配比",
    steps: ["确定总训练 FLOPs 与预期线上推理总量", "用 6ND 估算不同 (N, D) 组合训练成本", "若追求推理性价比，显著提高 D/N 比率并提升数据质量"],
    timeComplexity: "C ≈ 6 · N · D FLOPs", spaceComplexity: "O(N)",
    complexityNote: "数据质量与去重率会显著改变幂律截距与斜率，高质量合成数据正在突破纯自然语料上限。",
    formulas: [{
      label: "Chinchilla 经验损失与算力近似",
      latex: "L(N, D) = E + \\frac{A}{N^\\alpha} + \\frac{B}{D^\\beta}, \\quad C \\approx 6ND",
      symbols: [
        { symbol: "E", meaning: "自然语言不可约熵下界（约 1.69）" },
        { symbol: "N, D", meaning: "非嵌入参数量与训练 Token 数" },
      ],
      example: "Llama-3-8B 在 15T tokens 上训练：C ≈ 6 × 8e9 × 15e12 = 7.2e23 FLOPs。",
      usage: "估算预训练与 Continued Pre-training 所需 GPU 卡时。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "从训练最优（Chinchilla 20:1）演进至推理最优（Over-training >1000:1）。",
    visSteps: [
      { title: "Kaplan (2020)", detail: "建议优先放大参数量 N，导致早期模型欠训练。" },
      { title: "Chinchilla (2022)", detail: "修正为 N 与 D 同步放大，约 20 tokens/param。" },
      { title: "Inference-Optimal", detail: "计入全生命周期推理成本，如 Llama 3 8B 训 15T tokens。" },
      { title: "Test-time Scaling", detail: "推理阶段用更多思考 Token 换取更强复杂问题准确率。" },
    ],
    scratchCode: `def estimate_h100_days(params_b, tokens_t, mfu=0.40):
    flops = 6 * (params_b * 1e9) * (tokens_t * 1e12)
    h100_bf16_flops = 989e12 * mfu  # 单卡有效算力
    return flops / (h100_bf16_flops * 86400)
print("7B 训 1T tokens 约需 H100 卡·天:", round(estimate_h100_days(7, 1), 1))`,
    frameworkCode: `# 实际预训练中常用 isoFLOPs 曲线在小规模（50M~1B）拟合最优超参（μP）`,
    enterpriseCode: makeEnterprise("flops_est", "FlopsEst", "在评估是否自研预训练前先用 6ND + 云卡单价核算 ROI"),
    suitable: ["预训练算力规划、CPT 预算估算与小模型过训练决策"],
    unsuitable: ["直接套用到千条样本的 SFT/LoRA 微调"],
    selectionCriteria: "绝大多数企业应避免从零预训练，优先基于过训练开源基座做 RAG + SFT。",
    alternatives: ["数据质量配比优化", "推理期扩展（Test-time Compute）"],
    pros: ["极强的跨数量级可预测性"],
    cons: ["高质量公开人类文本面临耗尽瓶颈"],
    bottlenecks: ["高质量多模态/推理语料与电力/算力集群"],
    troubleshooting: [{ symptom: "增加数据量但 Loss 停滞", cause: "数据重复度高或学习率调度未同步延长", fix: "执行 MinHash 去重并按总步数重新设置 Cosine LR 衰减。" }],
    bestPractices: ["记住 6ND 公式，面试与预算评审随时可用。"],
    whyQ: "为什么 Llama 3 8B 要在 15T tokens 上训练，远超 Chinchilla 建议的 160B？",
    whyA: "Chinchilla 只优化“单次训练成本”；Llama 3 要被全球部署推理数万亿次。通过过训练让 8B 小模型逼近更大模型的能力，能极大节省全生命周期的推理 GPU 成本。",
    whatQ: "6ND 公式中的系数 6 是怎么来的？",
    whatA: "每个参数做一次乘加（MAC）算 2 FLOPs：前向传播约 2ND，反向传播需同时计算对输入激活的梯度（2ND）和对权重的梯度（2ND），合计约 6ND（若开启重计算约为 8ND）。",
    whenQ: "什么时候训练期 Scaling 会转向推理期 Scaling？",
    whenA: "当单次前向难以解决的复杂数学、编程、规划任务，可以通过在推理期生成长思维链、多次采样验证与自我纠错获得更高收益时。",
    howQ: "如何在小预算下估算继续预训练（CPT）的 GPU 成本？",
    howA: "用 6ND ÷ (GPU 峰值算力 × MFU 0.35~0.45) 算出卡·秒，再换算卡·小时乘以单价，并预留 20% 故障重跑与评估冗余。",
    projectStory: "在立项评审中，我们用 6ND 快速测算出从零预训练 7B 的高昂算力账单，说服管理层改用 Qwen2.5 基座 + 行业语料 CPT + LoRA 方案。",
    sources: [{ title: "Training Compute-Optimal Large Language Models (Chinchilla)", url: "https://arxiv.org/abs/2203.15556", sourceType: "paper", publishedDate: "2022-03" }],
    relatedSlugs: ["reasoning-test-time-compute", "mainstream-llm-architectures", "sft-pretraining"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-generation", slug: "long-context",
    title: "长上下文处理与外推技术", enTitle: "Long Context & Extrapolation",
    aliases: ["128K", "长文本", "Lost in the Middle", "Ring Attention", "大海捞针"],
    summary: "突破 4K/8K 窗口限制：涵盖 RoPE 扩展（YaRN）、稀疏/滑动窗口注意力、Ring Attention、Lost in the Middle 现象及与 RAG 的权衡。",
    difficulty: "advanced", estimatedMinutes: 30, techVersion: "2025 (128K~1M)",
    tags: ["长上下文", "YaRN", "Lost in the Middle", "RAG"],
    what: "使 LLM 能够有效输入并利用 32K、128K 乃至 1M Token 上下文的一系列位置编码、训练、并行与注意力优化技术。",
    whyCreated: "整本财报、代码仓库、多份法律合同与长程 Agent 轨迹动辄数万 Token。",
    problemSolved: "扩大模型单次可见工作记忆，减少碎片化切片带来的跨段落语义割裂。",
    beforeAlternative: "硬截断、Map-Reduce 分段摘要或仅依赖 RAG 召回少数片段。",
    relationsSummary: "依赖 RoPE 基频扩展、FlashAttention 与 GQA/MLA；与 RAG 并非简单替代，而是「长上下文 + RAG」互补。",
    architecture: "四大支柱：位置外推（YaRN/ABF）、KV 压缩（GQA/MLA）、序列并行（Ring Attention / Ulysses）、高质长文数据与评测（NIAH/RULER）。",
    mechanism: "Stanford《Lost in the Middle》研究表明，即便模型宣称支持超长窗口，其对上下文**开头和结尾**信息的利用率远高于**中间**部分；因此有效上下文往往小于标称上下文。",
    dataFlow: ["超长文档", "Prefill (Chunked / RingAttn)", "关键信息重排至首尾", "生成回复"],
    input: "32K~1M Token 上下文", output: "全局综合答案",
    steps: ["确认模型原生有效窗口（参考 RULER 评测）", "开启 Prefix Caching 复用重复长文档", "对多段检索结果按相关性高低呈 U 型排布（最相关放首尾）", "超过百万级跨库检索仍交给 RAG"],
    timeComplexity: "Attention O(L²·d)", spaceComplexity: "KV Cache O(L)",
    complexityNote: "每次把 100K 文档塞进 Prompt，即使有缓存，TTFT 与 Token 费用仍远高于只塞 3K 的 RAG。",
    formulas: [{
      label: "位置插值 (PI) 缩放",
      latex: "m' = m \\cdot \\frac{L_{\\text{train}}}{L_{\\text{target}}}",
      symbols: [{ symbol: "L_{\\text{train}}, L_{\\text{target}}", meaning: "原始训练窗口与目标扩展窗口" }],
      example: "4K 扩至 32K 时缩放因子为 1/8；YaRN 则按频率分维度差异化插值。",
      usage: "低成本扩展开源模型上下文长度。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "宣称窗口 ≠ 有效窗口；生产需兼顾 Lost in the Middle、TTFT 与成本。",
    visSteps: [
      { title: "RoPE 扩展", detail: "调整 base 或应用 YaRN 插值避免频率越界。" },
      { title: "长文持续训练", detail: "用真实长文档与多跳合成数据恢复长距注意力。" },
      { title: "Ring Attention", detail: "沿序列维切分到多卡环形传递 KV 块，突破单卡显存。" },
      { title: "NIAH / RULER 验证", detail: "不仅测单针检索，还测多针聚合与追踪。" },
    ],
    scratchCode: `def reorder_lost_in_middle(items_desc):
    # 将相关性最高的结果交替放首尾，弱相关放中间
    left, right = [], []
    for i, item in enumerate(items_desc):
        (left if i % 2 == 0 else right).append(item)
    return left + right[::-1]
print(reorder_lost_in_middle(["Top1", "Top2", "Top3", "Top4", "Top5"]))`,
    frameworkCode: `# 生产推荐：RAG 粗筛 + 长上下文整章/父块送入 + Prompt Caching`,
    enterpriseCode: makeEnterprise("ctx_guard", "CtxGuard", "设置 Token 预算上限，按优先级保留 System > 当前问题 > 高分证据 > 历史摘要"),
    suitable: ["单份财报/合同全文审阅、小型代码库全局理解、多文档深度对比"],
    unsuitable: ["海量企业知识库（百万文档）直塞、高频低成本 FAQ"],
    selectionCriteria: "单文档 <64K 且需要全局理解可直接长上下文 + Caching；海量/动态/需权限隔离知识库必用 RAG。",
    alternatives: ["RAG", "层次化 Map-Reduce 摘要", "KV Cache 驱逐"],
    pros: ["保留完整叙事与跨页推理能力，减少切片边界丢失"],
    cons: ["TTFT 慢、Token 费用高、存在中间遗忘"],
    bottlenecks: ["Prefill 算力与 KV Cache 显存"],
    troubleshooting: [{ symptom: "128K 模型漏掉文档第 60 页条款", cause: "Lost in the Middle 注意力稀释", fix: "改用父子切片 RAG + Rerank，或把关键片段重排到首尾。" }],
    bestPractices: ["长上下文不会杀死 RAG，而是让 RAG 可以把切片做得更大、召回 Top-K 设得更宽。", "善用 Prefix Caching 降低重复长文成本。"],
    whyQ: "有了 128K 甚至 1M 上下文，RAG 是不是不再需要了？",
    whyA: "不是。第一，企业知识库动辄 GB/TB 级（数亿 Token）远超窗口；第二，每轮直塞 100K 的延迟与算力成本极高；第三，Lost in the Middle 会随无关噪音增加拉低准确率；第四，RAG 天然支持文档/切片级 RBAC 权限过滤与实时增量更新。",
    whatQ: "什么是 Lost in the Middle？如何缓解？",
    whatA: "模型对位于 Prompt 极开头和极结尾的信息召回准确率高，对中间位置明显下降的 U 型曲线现象。可通过 LongContextReorder 将高相关文档排至首尾、精简无关噪音或分步提取缓解。",
    whenQ: "如何区分「大海捞针（NIAH）」与真实长上下文能力？",
    whenA: "单针检索只是浅层匹配，现代模型很容易刷满分；应使用 RULER、LongBench 等包含多针聚合、变量追踪和跨段问答的基准评估真实有效窗口。",
    howQ: "上线 32K 文档问答服务时如何兼顾体验与成本？",
    howA: "先做文档解析与章节级索引；用户首次上传走 Prefill 并开启 Prefix Caching，后续多轮追问复用缓存；同时限制最大单次 Token 并对超长文档自动降级为混合 RAG。",
    projectStory: "在合同审查需求中，我们对 <20 页合同直接启用全文 + Prefix Caching，对 >20 页招标书自动切换父子切片 RAG，在准确率与成本间取得平衡。",
    sources: [{ title: "Lost in the Middle (Liu et al., 2023)", url: "https://arxiv.org/abs/2307.03172", sourceType: "paper", publishedDate: "2023-07" }],
    relatedSlugs: ["rope-position-encoding", "kv-cache", "chunking-strategies"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-generation", slug: "hallucination-mitigation",
    title: "幻觉产生机制与缓解体系", enTitle: "Hallucination & Mitigation",
    aliases: ["幻觉", "Hallucination", "Faithfulness", "事实性", "引用溯源"],
    summary: "剖析 LLM 幻觉的根源（数据/训练/解码），构建覆盖检索增强、引用校验、拒答阈值、低温解码与 RAGAS/人工评估的全链路防线。",
    difficulty: "intermediate", estimatedMinutes: 25, techVersion: "企业级可靠性",
    tags: ["幻觉", "RAG", "引用溯源", "安全"],
    what: "幻觉指模型生成看似流畅自信、但与客观事实不符（Factuality Hallucination）或与给定输入上下文矛盾/无依据（Faithfulness Hallucination）的内容。",
    whyCreated: "LLM 本质上是在最大化下一个 Token 的条件概率分布，而非查询事实数据库；SFT/RLHF 往往还无意中奖励“自信作答”而惩罚“承认不知道”。",
    problemSolved: "通过系统化工程防线将企业级问答（金融、医疗、法务、政务）的虚构风险压降至可控区间。",
    beforeAlternative: "仅靠 Prompt 写一句「请不要胡说八道」。",
    relationsSummary: "是 RAG、引用溯源、RAGAS Faithfulness、Self-RAG 与 AI Guardrails 的核心存在意义。",
    architecture: "五道防线：输入源头（高质 RAG + Rerank）→ 拒答门控（相似度阈值）→ 生成约束（低温 + 严格引用模板）→ 事后校验（NLI / LLM Judge / 引用回查）→ 线上反馈与评测。",
    mechanism: "将「事实性问题」转化为「基于证据的忠实度问题」，让模型无需凭记忆背诵数字/法条，只需总结已验证片段并给出 `[1][2]` 可点击溯源。",
    dataFlow: ["Query", "RAG 检索", "低于阈值 → 安全拒答", "带证据生成 + [ref]", "Faithfulness 校验", "可溯源输出"],
    input: "问题 + 检索上下文", output: "带引用编号的忠实答案或明确拒答",
    steps: ["检索并过滤低分噪音片段", "在 Prompt 强制要求仅基于上下文并标注引用编号", "低温采样（T≤0.2）", "高敏场景增加声明拆解与 NLI/Judge 忠实度复核"],
    timeComplexity: "视是否启用二次校验模型而定", spaceComplexity: "O(1)",
    complexityNote: "不可能 100% 根除开放生成幻觉，关键是让“不确定性可见、可拒答、可追溯、可兜底”。",
    formulas: [{
      label: "忠实度 (Faithfulness) 代理定义",
      latex: "\\mathrm{Faithfulness} = \\frac{|\\text{被检索上下文直接支持的陈述数}|}{|\\text{模型生成回答中的总陈述数}|}",
      symbols: [{ symbol: "陈述 (Claim)", meaning: "从回答中拆解出的原子事实句" }],
      example: "回答含 5 条陈述，其中 4 条能在参考片段找到依据，Faithfulness = 0.80。",
      usage: "RAGAS 自动化评估与上线门禁指标。",
    }],
    widgetType: "rag_flow",
    visCaption: "在「RAG 实验室」调高相似度阈值，即可观察系统如何自动触发“证据不足安全拒答”。",
    visSteps: [
      { title: "数据与训练根因", detail: "长尾知识缺失、知识过时、激励猜测而非拒答。" },
      { title: "事前约束 (RAG)", detail: "注入权威最新文档，把记忆问题转为阅读理解。" },
      { title: "事中门控", detail: "低温解码 + 阈值拒答 + 强制内联引用。" },
      { title: "事后核验", detail: "校验数字/引用编号真实存在，高风险场景加 NLI 复核。" },
    ],
    scratchCode: `import re
def verify_citations(answer: str, max_ref: int) -> list[int]:
    refs = [int(m) for m in re.findall(r"\\[(\\d+)\\]", answer)]
    return [r for r in refs if r < 1 or r > max_ref]
print("非法引用:", verify_citations("根据[1]与[9]...", max_ref=3))`,
    frameworkCode: `# RAGAS Faithfulness 评估（离线 CI 门禁）
# from ragas.metrics import faithfulness`,
    enterpriseCode: makeEnterprise("hallucination_check", "HallucinationCheck", "高风险行业（医疗/金融）强制二次校验且在 UI 明确展示原文高亮溯源"),
    suitable: ["所有企业级问答、报告生成、合规审查与客服系统"],
    unsuitable: ["刻意鼓励虚构想象的文学创作/游戏剧情"],
    selectionCriteria: "根据业务容错率分级：低风险用 RAG+引用；高风险叠加阈值拒答 + 二次校验 + 人工复核。",
    alternatives: ["纯规则模板输出", "确定性数据库查询（NL2SQL）"],
    pros: ["显著提升用户信任度与审计合规性"],
    cons: ["二次校验增加额外延迟与 Token 成本", "阈值过严会提高误拒率"],
    bottlenecks: ["忠实度校验模型自身的延迟"],
    troubleshooting: [{ symptom: "模型编造了看似真实的 [4] 号引用", cause: "仅返回 3 条文档但未做正则后校验", fix: "后端强校验引用编号并渲染可点击原文卡片。" }],
    bestPractices: ["永远给用户提供「查看引用原文」的交互。", "在评测集中专门加入 10%~20%「知识库无答案」的拒答测试题。"],
    whyQ: "为什么即使使用了 RAG，大模型依然可能产生幻觉？",
    whyA: "1）检索召回了错误或过时片段（Garbage in, garbage out）；2）模型先验参数记忆压过了上下文；3）过度外推或错误合并了多段信息；4）Prompt 约束不足未允许拒答。",
    whatQ: "Factuality Hallucination 与 Faithfulness Hallucination 有何区别？",
    whatA: "前者指违背真实世界客观事实；后者指违背用户本次提供的上下文（哪怕上下文是假设场景）。企业 RAG 首要管控后者。",
    whenQ: "何时应该触发拒答而非强行回答？",
    whenA: "当 Reranker 最高分低于经验阈值、或召回片段之间存在直接矛盾、或涉及未授权数据时，应明确拒答并引导转人工/提供相关入口。",
    howQ: "线上如何低成本监控幻觉率？",
    howA: "对 100% 请求做低开销规则校验（引用合法性、数字一致性）；对 5%~10% 抽样流量异步运行 LLM-as-a-Judge 忠实度打分；同时收集用户点踩反馈回流 Golden Set。",
    projectStory: "在企业知识库问答平台中，我们加入了 15% 不可回答问题集进行阈值标定，并实现前端引用角标点击定位原文片段，显著降低了人工客服二次核实成本。",
    sources: [{ title: "A Survey on Hallucination in LLMs", url: "https://arxiv.org/abs/2311.05232", sourceType: "paper", publishedDate: "2023-11" }],
    relatedSlugs: ["ragas-evaluation", "decoding-sampling", "guardrails-security"],
  },
  {
    domainSlug: "llm", topicSlug: "llm-generation", slug: "reasoning-test-time-compute",
    title: "推理模型与 Test-time Compute", enTitle: "Reasoning Models & Test-time Compute",
    aliases: ["Test-time Compute", "推理模型", "DeepSeek-R1", "o1", "GRPO"],
    summary: "通过大规模强化学习训练模型在推理阶段动态投入更多思考 Token（规划、验证、回溯），开辟超越预训练的新 Scaling 维度。",
    difficulty: "advanced", estimatedMinutes: 30, techVersion: "2024–2025 (o1 / R1)",
    tags: ["推理模型", "Test-time Compute", "GRPO", "RL"],
    what: "推理模型（如 OpenAI o1/o3、DeepSeek-R1）在给出最终回答前，先通过延长内部推理/思考步骤完成拆解、验算与自我纠错；Test-time Compute 指在推理期用更多算力换取更高解题准确率。",
    whyCreated: "数学证明、竞赛编程与复杂系统规划难以靠单次前向直觉一次答对，且预训练高质量语料增速放缓。",
    problemSolved: "显著突破复杂逻辑、数学与代码推理瓶颈，让中小规模蒸馏模型也能继承强推理能力。",
    beforeAlternative: "人工编写 Few-shot CoT Prompt、Self-Consistency 多次投票或 Tree-of-Thoughts 外部搜索。",
    relationsSummary: "底层依赖大规模 RLVR（基于可验证奖励的强化学习，如 DeepSeek-R1 的 GRPO）与知识蒸馏。",
    architecture: "两条路径：1）隐式/内化搜索（RL 训练长 CoT 自我反思与回溯）；2）显式外部搜索（Best-of-N、PRM 过程奖励模型 + 束搜索/MCTS）。",
    mechanism: "DeepSeek-R1-Zero 展示了仅凭准确度与格式等可验证规则奖励（RLVR）与 GRPO 算法，模型即可自发涌现出自我校验与反思行为；R1 再加入冷启动高质量数据提升可读性与多语言一致性。",
    dataFlow: ["复杂问题", "生成推理思考轨迹", "自我检验/回溯", "输出精炼最终答案"],
    input: "复杂逻辑/代码/架构问题", output: "高质量最终结论（耗时与 Token 更高）",
    steps: ["评估任务是否真的需要深度推理", "路由至推理模型并设置合理 max_tokens / reasoning_effort", "在产品层展示可公开的阶段性任务进展与最终结论", "记录思考 Token 成本并做超时控制"],
    timeComplexity: "随思考 Token 长度线性/平方增长", spaceComplexity: "KV Cache 随思考长度增长",
    complexityNote: "简单问题使用推理模型会产生「过度思考（Overthinking）」，徒增延迟与费用。",
    formulas: [{
      label: "Best-of-N / Pass@k 采样增益",
      latex: "\\mathrm{pass@}k = 1 - \\frac{\\binom{n-c}{k}}{\\binom{n}{k}}",
      symbols: [{ symbol: "n", meaning: "总采样次数" }, { symbol: "c", meaning: "通过单元测试/验证的正确样本数" }],
      example: "n=10 中 c=2 正确，pass@1=0.20，pass@5 升至 ~0.78。",
      usage: "代码生成与数学验证场景评估推理期多采样收益。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "推理模型将算力投资从预训练延伸到推理阶段，需通过路由避免简单任务过度思考。",
    visSteps: [
      { title: "可验证奖励 (RLVR)", detail: "利用数学答案与代码单测提供低噪音奖励信号。" },
      { title: "GRPO 训练", detail: "组内相对打分省去 Critic 价值网络，大幅降显存。" },
      { title: "蒸馏赋能小模型", detail: "DeepSeek-R1 证明将强推理轨迹蒸馏给 Qwen/Llama 小模型效果优异。" },
      { title: "工程路由", detail: "简单任务走快模型，复杂任务走推理模型。" },
    ],
    scratchCode: `import math
def pass_at_k(n, c, k):
    if n - c < k: return 1.0
    return 1.0 - math.comb(n - c, k) / math.comb(n, k)
print("pass@1:", round(pass_at_k(10, 2, 1), 3), "pass@5:", round(pass_at_k(10, 2, 5), 3))`,
    frameworkCode: `# 生产网关中按意图复杂度动态选择模型与 max_completion_tokens`,
    enterpriseCode: makeEnterprise("reasoning_route", "ReasoningRoute", "不依赖模型隐藏推理过程，业务逻辑仅解析公开结构化结论并设严格超时"),
    suitable: ["复杂代码重构、算法调试、金融/法务多条件分析、架构评审、Agent 规划"],
    unsuitable: ["简单分类、摘要、翻译、低延迟（<500ms）实时语音问答"],
    selectionCriteria: "按任务复杂度与延迟/成本预算分流；提示词应直接描述目标与约束，避免强行手写繁琐步骤限制模型。",
    alternatives: ["普通指令模型 + 确定性工作流编排"],
    pros: ["复杂推理准确率大幅跃升", "可蒸馏至 7B/32B 本地部署"],
    cons: ["生成 Token 数高出数倍，延迟与成本显著上升"],
    bottlenecks: ["超长输出导致 Decode 耗时与 SSE 连接保活压力"],
    troubleshooting: [{ symptom: "推理模型输出半分钟被截断", cause: "max_tokens 设置过小且思考占满配额", fix: "调大 max_completion_tokens 并调优网关/Nginx SSE 读超时。" }],
    bestPractices: ["切勿把推理模型当成所有接口的默认模型。", "使用简洁明确的约束型 Prompt，避免叠加冗余 Few-shot CoT。"],
    whyQ: "为什么 DeepSeek-R1 采用规则奖励而不是纯神经奖励模型（RM）？",
    whyA: "在数学和代码等可客观验证领域，规则/编译器奖励精准且几乎不存在 Reward Hacking（奖励作弊），同时避免了训练和维护大型神经奖励模型的高昂成本。",
    whatQ: "什么是 Overthinking（过度思考）？",
    whatA: "推理模型面对“1+1 等于几”等极简问题时仍消耗数百 Token 反复验证，浪费延迟与费用。工程上通过意图路由或 reasoning_effort 参数解决。",
    whenQ: "推理模型适合放进 Agent 的每个节点吗？",
    whenA: "不适合。建议仅在 Planner / 复杂决策 / 异常排障节点使用推理模型，而 Router、信息抽取与格式化节点使用轻量快速模型。",
    howQ: "企业在私有化算力有限时如何获得推理能力？",
    howA: "可选用官方发布的蒸馏推理模型（如 7B/14B/32B），或在垂类可验证任务上使用 GRPO 轻量微调。",
    projectStory: "在跨境电商智能决策平台中，我们仅在“最终补货与定价策略评审”节点调用推理模型，商品清洗与初筛全部使用快速小模型，总成本下降显著。",
    sources: [{ title: "DeepSeek-R1 Technical Report (2025)", url: "https://arxiv.org/abs/2501.12948", sourceType: "paper", publishedDate: "2025-01" }],
    relatedSlugs: ["rlhf-dpo-grpo", "scaling-laws", "mainstream-llm-architectures"],
  },
  {
    domainSlug: "dl", topicSlug: "dl-core", slug: "backprop-activations",
    title: "反向传播、激活函数与梯度问题", enTitle: "Backpropagation & Activations",
    aliases: ["反向传播", "ReLU", "GELU", "SiLU", "梯度消失", "梯度爆炸", "Residual"],
    summary: "深度学习可训练性的三大基石：链式法则反向传播、非线性激活函数、残差连接与梯度消失/爆炸治理。",
    difficulty: "beginner", estimatedMinutes: 30, techVersion: "Deep Learning 基础",
    labRoute: "/labs/ml",
    tags: ["反向传播", "激活函数", "梯度消失", "残差连接"],
    what: "反向传播利用微积分链式法则，从损失函数出发自后向前高效计算损失对每个参数的偏导数；激活函数引入非线性；残差连接 y = x + F(x) 为梯度提供直通高速路。",
    whyCreated: "没有非线性激活，多层线性网络等价于单层线性变换；没有反向传播与残差连接，深层网络参数无法高效更新。",
    problemSolved: "使千万至千亿参数神经网络可通过自动微分（Autograd）端到端训练。",
    beforeAlternative: "数值微分（对每个参数微扰一次，复杂度不可接受）或手工特征工程。",
    relationsSummary: "是 PyTorch Autograd、AdamW 优化器、RMSNorm 与 Transformer 残差流的底层数学依据。",
    architecture: "前向构建动态计算图并缓存必要中间激活；反向按拓扑逆序累加局部梯度。",
    mechanism: "Sigmoid 导数最大仅 0.25，连乘 20 层后 0.25^20 ≈ 1e-12（梯度消失）；ReLU/GELU/SiLU 在正区导数近 1，残差连接求导 ∂y/∂x = 1 + ∂F/∂x 保证梯度至少有 1 的直通项。",
    dataFlow: ["Forward: 输入 → 逐层激活 → Loss", "Backward: dL/dLoss=1 → 链式法则 → dL/dW", "Step: 优化器更新 W"],
    input: "输入样本 X、标签 Y", output: "各参数梯度 ∇W",
    steps: ["前向传播计算预测值与标量 Loss", "清空上一轮残留梯度 zero_grad()", "调用 loss.backward() 反向传播", "执行梯度裁剪 clip_grad_norm_ 防止爆炸", "optimizer.step() 更新权重"],
    timeComplexity: "反向 ≈ 前向的 2 倍 FLOPs", spaceComplexity: "需保存前向中间激活用于求导",
    complexityNote: "Gradient Checkpointing 通过丢弃部分激活并在反向时重算，以 ~33% 算力换取大幅显存下降。",
    formulas: [{
      label: "残差连接梯度直通",
      latex: "x_{l+1} = x_l + F(x_l, W_l) \\implies \\frac{\\partial \\mathcal{L}}{\\partial x_l} = \\frac{\\partial \\mathcal{L}}{\\partial x_{l+1}} \\left(1 + \\frac{\\partial F}{\\partial x_l}\\right)",
      symbols: [{ symbol: "1", meaning: "恒等映射梯度项，防止梯度随深度指数衰减" }],
      example: "即使 ∂F/∂x_l 很小，梯度仍能无损传回浅层。",
      usage: "ResNet 与所有 Transformer 层的核心稳定机制。",
    }],
    widgetType: "gradient_step",
    visCaption: "打开「神经网络与 ML 实验室」手动调整层数、神经元与激活函数（ReLU/Tanh/Sigmoid），实时观察真实反向传播与决策边界。",
    visSteps: [
      { title: "前向计算", detail: "逐层矩阵乘 + 偏置 + 激活函数，记录中间值。" },
      { title: "损失度量", detail: "用交叉熵或 MSE 量化预测与标签差距。" },
      { title: "链式反传", detail: "上游梯度 × 局部梯度，逐层回传至每个权重。" },
      { title: "裁剪与更新", detail: "防梯度爆炸后交给 SGD/AdamW 更新参数。" },
    ],
    scratchCode: `import numpy as np
# 单隐层 MLP 反向传播核心片段 (BCE + Sigmoid)
def backward_step(x, y, a1, p, w2):
    dz2 = p - y                      # [B, 1]
    dw2 = a1.T @ dz2 / len(x)
    da1 = dz2 @ w2.T
    dz1 = da1 * (1 - a1 ** 2)        # tanh 导数
    dw1 = x.T @ dz1 / len(x)
    return dw1, dw2`,
    frameworkCode: `import torch
x = torch.tensor([2.0], requires_grad=True)
y = (x ** 2 + 3 * x).sum()
y.backward()
print("dy/dx =", x.grad.item())  # 2*2 + 3 = 7.0`,
    enterpriseCode: makeEnterprise("grad_check", "GradCheck", "训练循环中务必监控 global grad_norm，异常飙升时跳过该 step 或回滚 checkpoint"),
    suitable: ["全部深度学习模型训练"],
    unsuitable: ["不可微离散操作（需用 Gumbel-Softmax、STE 或 RL 策略梯度）"],
    selectionCriteria: "隐藏层激活优先 GELU/SiLU/ReLU，避免深层隐藏层使用 Sigmoid。",
    alternatives: ["零阶优化（MeZO，无反向传播省显存研究）"],
    pros: ["一次前向+反向即可算出全部亿级参数梯度"],
    cons: ["需保存中间激活，显存随深度与序列长度增长"],
    bottlenecks: ["激活显存（用 Gradient Checkpointing + FlashAttention 缓解）"],
    troubleshooting: [{ symptom: "Loss 变为 NaN", cause: "梯度爆炸或 log(0)", fix: "加 clip_grad_norm_(1.0)、降低 LR、检查输入与 Loss 数值稳定。" }],
    bestPractices: ["牢记 zero_grad(set_to_none=True)。", "大模型训练标配梯度裁剪 + BF16 + Checkpointing。"],
    whyQ: "为什么 PyTorch 中每个 batch 都要调用 optimizer.zero_grad()？",
    whyA: "PyTorch 默认对梯度做累加而非覆盖，这是为了原生支持梯度累积（Gradient Accumulation）与多分支共享参数；不清空会把前一个 batch 的梯度混入当前更新。",
    whatQ: "梯度消失与梯度爆炸的常见解决手段有哪些？",
    whatA: "梯度消失：ReLU/GELU/SiLU、残差连接、LN/RMSNorm、合理初始化；梯度爆炸：梯度裁剪、降低学习率、Pre-Norm、BF16。",
    whenQ: "为什么 Gradient Checkpointing 能大幅节省显存？",
    whenA: "它只保留部分关键节点激活，其余层在反向传播需要时临时重新前向计算，将激活显存从 O(N) 降至 O(√N) 级别，代价约多 30% 计算时间。",
    howQ: "训练过程中如何第一时间发现死神经元或梯度异常？",
    howA: "在日志工具中记录每层的 grad_norm、激活均值/方差以及 ReLU 零激活比例。",
    projectStory: "在单卡微调长序列模型时，开启 gradient_checkpointing 并配合梯度累积步数=8，在有限显存下复现了大 batch 训练效果。",
    sources: [{ title: "PyTorch Autograd Mechanics", url: "https://pytorch.org/docs/stable/notes/autograd.html", sourceType: "official_doc", publishedDate: "2025-01" }],
    relatedSlugs: ["transformer", "rmsnorm", "adam-adamw", "pytorch-training-loop"],
  },
  {
    domainSlug: "dl", topicSlug: "dl-pytorch", slug: "pytorch-training-loop",
    title: "PyTorch 模型开发与工程训练循环", enTitle: "PyTorch Training Loop",
    aliases: ["PyTorch", "AMP", "DataLoader", "Gradient Accumulation", "DDP"],
    summary: "掌握标准工业级 PyTorch 训练骨架：Dataset/DataLoader、自动混合精度 AMP、梯度累积、梯度裁剪、Checkpoint 与 eval/inference_mode。",
    difficulty: "beginner", estimatedMinutes: 30, techVersion: "PyTorch 2.4+",
    labRoute: "/code",
    tags: ["PyTorch", "AMP", "工程实践", "训练"],
    what: "PyTorch 是当前 AI 学术与工业界最主流的动态图深度学习框架。规范的训练循环负责数据流水线、精度管理、反传更新、验证评估与断点续训。",
    whyCreated: "从 Notebook 原型走向可复现、高性能、可中断恢复的工程训练，需要规避大量细节坑。",
    problemSolved: "最大化 GPU 利用率、避免 OOM 与数据泄露、保证实验可复现。",
    beforeAlternative: "静态计算图（早期 TF 1.x）或裸写 CUDA/NumPy。",
    relationsSummary: "上游依赖反向传播与优化器；下游是 Hugging Face Transformers、PEFT、TRL、DeepSpeed、FSDP 的共同底座。",
    architecture: "DataLoader（多进程预取 + pin_memory）→ model.train() → autocast(bf16) → loss/accum → backward → clip → step → model.eval() + inference_mode。",
    mechanism: "AMP 自动把矩阵乘放到 BF16/FP16 Tensor Core 加速，同时把 Softmax/Norm/Loss 保留在 FP32；梯度累积通过累加 K 个 micro-batch 模拟大 global batch。",
    dataFlow: ["Dataset", "DataLoader (num_workers, pin_memory)", "H2D non_blocking", "AMP Forward/Backward", "Accum & Step", "Save Checkpoint"],
    input: "标注数据集与超参配置", output: "模型权重与训练指标日志",
    steps: ["固定随机种子（可复现）", "构建多进程 DataLoader", "执行 AMP + 梯度累积训练步", "验证期切换 model.eval() + torch.inference_mode()", "保存含 model/optimizer/scheduler/epoch 的完整 checkpoint"],
    timeComplexity: "受模型 FLOPs 与 IO 吞吐决定", spaceComplexity: "权重 + 梯度 + 优化器状态 + 激活",
    complexityNote: "使用 BF16 时通常无需 GradScaler；FP16 必须使用 GradScaler 防梯度下溢。",
    formulas: [{
      label: "全局有效 Batch Size",
      latex: "\\mathrm{GBS} = \\text{micro\\_batch} \\times \\text{grad\\_accum} \\times \\text{world\\_size}",
      symbols: [{ symbol: "world\\_size", meaning: "数据并行 GPU 数量" }],
      example: "4 × 8 × 8 卡 = 256 全局 batch size。",
      usage: "跨不同 GPU 数量保持一致的训练动力学。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "规范训练循环是避免 GPU 空转与数值 Bug 的第一道防线。",
    visSteps: [
      { title: "数据加载", detail: "pin_memory=True + non_blocking=True 重叠数据搬运与计算。" },
      { title: "混合精度", detail: "Ampere+ GPU 优先 torch.bfloat16。" },
      { title: "梯度累积", detail: "loss /= accum_steps，满步后统一裁剪并 step。" },
      { title: "验证与保存", detail: "eval() 关闭 Dropout/BN 更新，只保存最佳/最新断点。" },
    ],
    scratchCode: `# 梯度累积核心伪逻辑
accum = 4
for step in range(1, 9):
    loss = 1.0 / step
    scaled_loss = loss / accum
    if step % accum == 0:
        print(f"Step {step}: optimizer.step() & zero_grad()")`,
    frameworkCode: `import torch
from torch.amp import autocast

def train_step(model, batch, optimizer, accum=4, step=1):
    x, y = batch
    with autocast("cuda", dtype=torch.bfloat16):
        loss = model(x, labels=y).loss / accum
    loss.backward()
    if step % accum == 0:
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        optimizer.zero_grad(set_to_none=True)`,
    enterpriseCode: makeEnterprise("ckpt_save", "CkptSave", "写 checkpoint 先写临时文件再原子 rename，防止断电损坏权重"),
    suitable: ["所有自定义神经网络与大模型训练任务"],
    unsuitable: ["无须改动训练细节的标准 SFT（可直接用 LLaMA-Factory/TRL）"],
    selectionCriteria: "探索新架构手写 PyTorch；标准大模型微调用 Accelerate/TRL/LLaMA-Factory。",
    alternatives: ["JAX / Flax", "Lightning"],
    pros: ["生态霸主、调试直观、torch.compile 加速成熟"],
    cons: ["大规模分布式需借助 DDP/FSDP/DeepSpeed"],
    bottlenecks: ["DataLoader CPU 瓶颈导致 GPU 利用率锯齿抖动"],
    troubleshooting: [{ symptom: "验证阶段显存比训练还高或慢", cause: "忘记加 torch.no_grad()/inference_mode()", fix: "验证与推理全部包裹 with torch.inference_mode():。" }],
    bestPractices: ["使用 model.eval() + torch.inference_mode()。", "优先 safetensors 格式保存权重（防 pickle 反序列化安全风险）。"],
    whyQ: "torch.no_grad()、torch.inference_mode() 和 model.eval() 有何区别？",
    whyA: "model.eval() 只改变 Dropout 和 BatchNorm 的行为，不会停止构建计算图；no_grad/inference_mode 禁用梯度追踪省显存，其中 inference_mode 进一步关闭版本计数开销，速度更快。",
    whatQ: "为什么优先用 safetensors 而不是 torch.save(.pt/.bin) 分发权重？",
    whatA: "传统 .pt 底层依赖 Python pickle，加载不可信文件可能执行任意恶意代码；safetensors 纯零拷贝张量存储，安全且支持 mmap 快速加载。",
    whenQ: "什么时候必须使用 GradScaler？",
    whenA: "仅在使用 FP16 混合精度训练时（防小梯度下溢为 0）；BF16 指数位与 FP32 相同（8 位），动态范围广，无需 GradScaler。",
    howQ: "如何排查 GPU 利用率只有 20% 的数据瓶颈？",
    howA: "使用 PyTorch Profiler 查看 DataLoader 耗时占比；增大 num_workers、开启 persistent_workers 与 pin_memory，将预处理离线化或转为 Parquet/WebDataset 顺序读。",
    projectStory: "在垂类微调平台中，我们将所有导出权重强制改为 safetensors 并记录 SHA256，消除加载安全隐患并缩短了 vLLM 冷启动时间。",
    sources: [{ title: "PyTorch Performance Tuning Guide", url: "https://pytorch.org/tutorials/recipes/recipes/tuning_guide.html", sourceType: "official_doc", publishedDate: "2025-01" }],
    relatedSlugs: ["backprop-activations", "deepspeed-fsdp", "lora-qlora"],
  },
  {
    domainSlug: "dl", topicSlug: "dl-core", slug: "cnn-rnn-seq2seq",
    title: "CNN、RNN、LSTM 与 Seq2Seq 演进", enTitle: "CNN, RNN, LSTM & Seq2Seq",
    aliases: ["CNN", "RNN", "LSTM", "GRU", "Seq2Seq", "卷积", "循环神经网络"],
    summary: "理解深度学习从局部卷积与门控循环到 Seq2Seq+Attention 再到 Transformer 的历史演进与各自不可替代的场景。",
    difficulty: "beginner", estimatedMinutes: 25, techVersion: "经典架构",
    tags: ["CNN", "RNN", "LSTM", "Seq2Seq"],
    what: "CNN 通过局部感受野与权值共享提取空间平移不变特征；RNN/LSTM/GRU 通过隐状态与门控单元（遗忘/输入/输出门）处理序列；Seq2Seq 用编码器-解码器处理不等长序列映射。",
    whyCreated: "MLP 直接展开图像参数爆炸且无平移不变性，也无法处理任意长度序列。",
    problemSolved: "奠定了视觉识别、语音与早期机器翻译的基础范式，并孕育出 Attention 机制。",
    beforeAlternative: "手工特征（SIFT/HOG）与统计模型（HMM/CRF）。",
    relationsSummary: "Seq2Seq 信息瓶颈催生了 Bahdanau Attention，进而演化出 Transformer；现代 SSM（Mamba）吸收了 RNN 的 O(1) 推理状态思想。",
    architecture: "LSTM 维护两条通道：细胞状态 c_t（加法更新缓解梯度消失）与隐状态 h_t。",
    mechanism: "Seq2Seq 将整句压缩成单一固定维度上下文向量 c，长句信息严重丢失；引入 Attention 后 Decoder 每步可动态回看所有编码器隐状态。",
    dataFlow: ["CNN: 图像 → Conv+BN+ReLU+Pool → 特征", "LSTM: (x_t, h_{t-1}, c_{t-1}) → 门控 → (h_t, c_t)"],
    input: "图像张量 [B, C, H, W] 或序列 [B, L, d]", output: "特征图或序列隐状态",
    steps: ["识别数据是空间网格还是严格流式序列", "根据算力与延迟选 CNN / LSTM / Transformer", "注意端侧低功耗场景 CNN/GRU 依然高效"],
    timeComplexity: "CNN O(K²·C²·HW)；RNN O(L·d²)（串行不可并行）",
    spaceComplexity: "RNN 推理状态 O(d)（与长度无关！）",
    complexityNote: "RNN 推理每步 O(1) 显存是现代状态空间模型试图重新夺回的珍贵特性。",
    formulas: [{
      label: "LSTM 细胞状态更新",
      latex: "c_t = f_t \\odot c_{t-1} + i_t \\odot \\tilde{c}_t",
      symbols: [{ symbol: "f_t, i_t", meaning: "遗忘门与输入门（Sigmoid 输出 0~1）" }],
      example: "当 f_t≈1 时，历史记忆沿加法通道无损传递，类似残差连接。",
      usage: "经典时序预测、流式端侧语音唤醒。",
    }],
    widgetType: "pipeline_steps",
    visCaption: "从 CNN/RNN 到 Transformer 的本质是归纳偏置与并行扩展性的权衡。",
    visSteps: [
      { title: "CNN", detail: "强局部性与平移等变性，适合图像与端侧轻量视觉。" },
      { title: "LSTM / GRU", detail: "门控缓解梯度消失，但时间步串行限制扩展。" },
      { title: "Seq2Seq + Attention", detail: "打破固定瓶颈向量，直接通向 Transformer。" },
    ],
    scratchCode: `import numpy as np
def conv1d_valid(x, k):
    return np.array([np.dot(x[i:i+len(k)], k) for i in range(len(x)-len(k)+1)])
print(conv1d_valid(np.array([1,2,3,4,5]), np.array([1,0,-1])))`,
    frameworkCode: `import torch, torch.nn as nn
lstm = nn.LSTM(input_size=64, hidden_size=128, num_layers=2, batch_first=True)
out, (hn, cn) = lstm(torch.randn(4, 20, 64))`,
    enterpriseCode: makeEnterprise("seq_legacy", "SeqLegacy", "端侧 OCR/检测/语音唤醒优先评估轻量 CNN/GRU + ONNX Runtime"),
    suitable: ["端侧低算力视觉检测/OCR、超低延迟流式语音唤醒、小样本时序"],
    unsuitable: ["大规模通用 NLP 理解与生成（首选 Transformer）"],
    selectionCriteria: "端侧超小模型与流式传感器仍优选 CNN/GRU；大规模语义建模必选 Transformer。",
    alternatives: ["ViT", "Transformer", "Mamba / RWKV"],
    pros: ["强归纳偏置（小样本友好），RNN 推理状态恒定 O(1)"],
    cons: ["RNN 难以并行，CNN 远距感受野需深层堆叠"],
    bottlenecks: ["RNN 串行步数限制训练吞吐"],
    troubleshooting: [{ symptom: "LSTM 训练变慢", cause: "batch 内序列长度悬殊", fix: "按长度分桶并用 pack_padded_sequence。" }],
    bestPractices: ["不要忽视轻量 CNN/OCR 在 RAG 文档版面分析中的关键作用。"],
    whyQ: "为什么 LSTM 比普通 RNN 更不容易梯度消失？",
    whyA: "LSTM 引入了独立的细胞状态通道 c_t，通过加法（而非反复矩阵乘+tanh）更新长期记忆，当遗忘门接近 1 时梯度可近似无损回传。",
    whatQ: "GRU 相比 LSTM 做了什么简化？",
    whatA: "GRU 将遗忘门与输入门合并为更新门，并合并细胞状态与隐状态，参数更少、训练更快，中小数据集上效果常与 LSTM 相当。",
    whenQ: "在 2025 年的大模型项目中，哪里还会用到 CNN？",
    whenA: "图像 Patch 嵌入、OCR 版面分析、Diffusion VAE 编解码器、以及端侧低延迟人脸/目标检测。",
    howQ: "如何解释现代 Mamba 与 RNN 的渊源？",
    howA: "Mamba 将 RNN 式的定长状态递归与选择性门控结合，通过硬件感知并行扫描实现训练并行与推理 O(1) 状态。",
    projectStory: "在企业文档解析管线中，我们先用轻量 CNN 版面检测识别表格和双栏区域，再送入 OCR 与 VLM，大幅降低了整页送大模型的成本。",
    sources: [{ title: "Neural Machine Translation by Jointly Learning to Align and Translate", url: "https://arxiv.org/abs/1409.0473", sourceType: "paper", publishedDate: "2014-09" }],
    relatedSlugs: ["transformer", "clip-vit-vlm", "backprop-activations"],
  },
];

export const NODES_PART_1: KnowledgeNodeSeed[] = specs.map(buildNode);
