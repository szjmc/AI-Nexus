# 模型注册中心：首批实现及核验记录

## 审计与边界

原两个实验室共用 `FINETUNE_MODELS`，但其硬编码数据无逐字段来源；历史估算按 Dense Transformer 执行。推理实验原有 MLA 固定 1/12 对比、预设调度动画、基于总显存的多卡判断及未验证的部署命令；微调实验有未验证的配置模板。上述数据不能作为新架构或实际部署的验证依据。

## 本批实际完成

- 将历史教学数据集中至 `src/lib/model-registry/legacy-models.ts`；共享目录将历史规格明确标为未核验，保留原实验模型 ID 和结果公式，避免静默更改原始数值。
- 增加少量可追溯目录项：Qwen3（6 个 2507 版本）、Qwen3.8-27B、DeepSeek-V3、DeepSeek-V4.1-Flash-1017、GLM-5.3、Kimi K3。来源为各厂商 GitHub 官方 README，URL 绑定具体 commit；未能核实的字段保留 unknown/null。仅核验列出的字段，不代表核验模型 config 或所有许可条款。总参数和激活参数为官方表述的约数；DeepSeek-V3 主模型与 MTP 权重范围单独标注。
- 两个实验室使用同一个下拉模型选择器。Qwen3-4B-Instruct-2507、Qwen3-4B-Thinking-2507、Qwen3-8B 已依据官方配置及 safetensors 参数数目接入 Dense 教学计算，结果仍是估算；其余 MoE、混合或未知架构仍不可选择计算。未知模型 ID 被拒绝，不会回退至其他模型。
- 新增独立结构计算函数（显式 GQA、Sliding Window、指定布局 MLA、混合层逐层缓存；基于模块维度的 LoRA；基于总参数和显式元数据的权重字节）。此函数尚未关联到具体模型，因此不能称为模型适配器或支持这些模型的部署。
- 停止输出未核验训练/部署配置，删除固定 1/12 MLA 对比，明确标记旧实验估算及预设调度示意的局限。实验保存与导出附带模型规格和计算器版本；若新版记录的规格或版本不匹配，拒绝重新计算。旧版未版本化记录无法保证可复现。

## 核验日期 2026-12-20 的主要来源

- [Qwen3 官方版本和模型链接](https://github.com/QwenLM/Qwen3/blob/7a2f61ffc7a20d47efcd2bf97f6f2bf52729042e/README.md)
- [Qwen3.8 官方发布信息](https://github.com/QwenLM/Qwen3.8/blob/2ea10dc725823bf7c3e21ce8557cbe15245132ae/README.md)
- [DeepSeek-V3 官方模型说明](https://github.com/deepseek-ai/DeepSeek-V3/blob/9b4e9788e4a3a731f7567338ed15d3ec549ce03b/README.md)
- [DeepInfer 官方 V4.1 模型仓库标识](https://github.com/deepseek-ai/DeepInfer/blob/cdd32f0ce5827ccdb817745d961d27c5353ec61e/README.md)
- [Kimi K3 官方架构说明](https://github.com/MoonshotAI/Kimi-K3/blob/3cb39dfd32e51c3328e2e4b4af21341247d06c43/README.md)
- [GLM-5 官方模型表](https://github.com/zai-org/GLM-5/blob/83c03d317378f86f0a012f7c4cd48b6243c7e69b/README.md)

Qwen4、GLM-5.4、Kimi K3.1 等提示词中的名称尚未在本批读取的官方模型元数据中完成核验，不能由此断定其不存在或自动纳入。

## 尚未完成

没有实现 25 个家族/200 个版本、全字段及逐字段溯源、定时同步/回滚、配置导入、框架兼容矩阵、GPU 注册中心、完整架构适配、真实调度器、与技术选型/模型 API/运行环境统一接入、浏览器端到端测试。旧多卡和性能计算仍是教学估算，不能用作部署决策。本批不是完整专项验收。

## 下拉选择与可计算模型

- [Qwen3-4B-Instruct-2507 官方配置（固定 revision）](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/blob/cdbee75f17c01a7cc42f958dc650907174af0554/config.json)
- [Qwen3-4B-Thinking-2507 官方配置（固定 revision）](https://huggingface.co/Qwen/Qwen3-4B-Thinking-2507/blob/768f209d9ea81521153ed38c47d515654e938aea/config.json)
- [Qwen3-8B 官方配置（固定 revision）](https://huggingface.co/Qwen/Qwen3-8B/blob/b968826d9c46dd6066d109eabc6255188de91218/config.json)

模型参数数目采用官方 safetensors 元数据（4B 版本各 4,022,468,096；8B 为 8,190,735,360）。新增模型仅支持现有实验室的 Dense/GQA 教学估算，不执行真实微调、推理或硬件兼容性验证；混合及 MoE 架构需独立适配。
