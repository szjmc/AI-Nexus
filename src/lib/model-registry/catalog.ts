import { FINETUNE_MODELS, type ModelSpec } from "./legacy-models";

/** Only known fields are populated. Official source revisions are pinned and never inferred from labels. */
export interface RegistryModel {
  id: string; displayName: string; family: string; organization: string;
  modelType: "llm" | "vlm"; architecture: "dense" | "moe-mla" | "moe" | "unknown";
  releaseDate: string | null; repositoryId: string | null; license: string | null;
  weightAvailability: "open_weights" | "unknown"; totalParametersB: number | null; activeParametersB: number | null;
  parameterScope: string | null;
  source: { url: string; revision: string; verifiedAt: string } | null;
  legacyTeachingSpec: ModelSpec | null;
  calculatorSupport: "legacy_teaching_only" | "dense_teaching" | "unsupported";
}
export const REGISTRY_VERSION = "registry-2026-12-20-v1";
export const CALCULATOR_VERSION = "legacy-dense-teaching-v1";
const legacy: RegistryModel[] = FINETUNE_MODELS.filter(spec => !spec.id.startsWith("catalog:")).map(spec => ({
  id: spec.id, displayName: spec.name, family: "历史教学模型", organization: "未核验", modelType: "llm",
  architecture: "unknown", releaseDate: null, repositoryId: null, license: null, weightAvailability: "unknown",
  totalParametersB: null, activeParametersB: null, parameterScope: null, source: null,
  legacyTeachingSpec: spec, calculatorSupport: "legacy_teaching_only",
}));
const qwenSource = { url: "https://github.com/QwenLM/Qwen3/blob/7a2f61ffc7a20d47efcd2bf97f6f2bf52729042e/README.md", revision: "7a2f61ffc7a20d47efcd2bf97f6f2bf52729042e", verifiedAt: "2026-12-20" };
const deepSeekSource = { url: "https://github.com/deepseek-ai/DeepSeek-V3/blob/9b4e9788e4a3a731f7567338ed15d3ec549ce03b/README.md", revision: "9b4e9788e4a3a731f7567338ed15d3ec549ce03b", verifiedAt: "2026-12-20" };
const verifiedConfigs: Record<string, string> = {
  "Qwen3-4B-Instruct-2507": "cdbee75f17c01a7cc42f958dc650907174af0554",
  "Qwen3-4B-Thinking-2507": "768f209d9ea81521153ed38c47d515654e938aea",
  "Qwen3-8B": "b968826d9c46dd6066d109eabc6255188de91218",
};
const qwen = (id: string, date: string, total: number, active: number | null, architecture: "dense" | "moe"): RegistryModel => ({
  id: `catalog:${id}`, displayName: id, family: "Qwen3", organization: "Qwen", modelType: "llm", architecture,
  releaseDate: date, repositoryId: `Qwen/${id}`, license: null, weightAvailability: "open_weights", totalParametersB: total, activeParametersB: active,
  parameterScope: "官方名称标注的约数；实验使用公开 safetensors 参数数目", source: verifiedConfigs[id] ? { url: `https://huggingface.co/Qwen/${id}/blob/${verifiedConfigs[id]}/config.json`, revision: verifiedConfigs[id], verifiedAt: "2026-12-20" } : qwenSource,
  legacyTeachingSpec: FINETUNE_MODELS.find(model => model.id === `catalog:${id}`) ?? null,
  calculatorSupport: verifiedConfigs[id] ? "dense_teaching" : "unsupported",
});
const official: RegistryModel[] = [
  { id: "catalog:Qwen3.8-27B", displayName: "Qwen3.8-27B", family: "Qwen3.8", organization: "Qwen", modelType: "vlm", architecture: "unknown", releaseDate: "2026-08-14", repositoryId: "Qwen/Qwen3.8-27B", license: null, weightAvailability: "open_weights", totalParametersB: 27, activeParametersB: null, parameterScope: "官方名称标注的约数；混合架构尚未适配", source: { url: "https://github.com/QwenLM/Qwen3.8/blob/2ea10dc725823bf7c3e21ce8557cbe15245132ae/README.md", revision: "2ea10dc725823bf7c3e21ce8557cbe15245132ae", verifiedAt: "2026-12-20" }, legacyTeachingSpec: null, calculatorSupport: "unsupported" },
  { id: "catalog:DeepSeek-V4.1-Flash-1017", displayName: "DeepSeek-V4.1-Flash-1017", family: "DeepSeek-V4.1", organization: "DeepSeek", modelType: "llm", architecture: "unknown", releaseDate: null, repositoryId: "deepseek-ai/DeepSeek-V4.1-Flash-1017", license: null, weightAvailability: "unknown", totalParametersB: null, activeParametersB: null, parameterScope: null, source: { url: "https://github.com/deepseek-ai/DeepInfer/blob/cdd32f0ce5827ccdb817745d961d27c5353ec61e/README.md", revision: "cdd32f0ce5827ccdb817745d961d27c5353ec61e", verifiedAt: "2026-12-20" }, legacyTeachingSpec: null, calculatorSupport: "unsupported" },
  { id: "catalog:Kimi-K3", displayName: "Kimi K3", family: "Kimi K3", organization: "Moonshot AI", modelType: "vlm", architecture: "moe", releaseDate: null, repositoryId: "moonshotai/Kimi-K3", license: "Kimi K3 License", weightAvailability: "open_weights", totalParametersB: 2800, activeParametersB: 104, parameterScope: "官方架构表所列约数，混合注意力暂未适配", source: { url: "https://github.com/MoonshotAI/Kimi-K3/blob/3cb39dfd32e51c3328e2e4b4af21341247d06c43/README.md", revision: "3cb39dfd32e51c3328e2e4b4af21341247d06c43", verifiedAt: "2026-12-20" }, legacyTeachingSpec: null, calculatorSupport: "unsupported" },
  { id: "catalog:GLM-5.3", displayName: "GLM-5.3", family: "GLM-5", organization: "Z.ai", modelType: "llm", architecture: "unknown", releaseDate: null, repositoryId: "zai-org/GLM-5.3", license: null, weightAvailability: "open_weights", totalParametersB: 744, activeParametersB: 40, parameterScope: "官方模型表所列约数", source: { url: "https://github.com/zai-org/GLM-5/blob/83c03d317378f86f0a012f7c4cd48b6243c7e69b/README.md", revision: "83c03d317378f86f0a012f7c4cd48b6243c7e69b", verifiedAt: "2026-12-20" }, legacyTeachingSpec: null, calculatorSupport: "unsupported" },
  qwen("Qwen3-8B", "2025-04-29", 8, null, "dense"),
  qwen("Qwen3-4B-Instruct-2507", "2025-08-06", 4, null, "dense"),
  qwen("Qwen3-4B-Thinking-2507", "2025-08-06", 4, null, "dense"),
  qwen("Qwen3-30B-A3B-Instruct-2507", "2025-07-30", 30, 3, "moe"),
  qwen("Qwen3-30B-A3B-Thinking-2507", "2025-07-31", 30, 3, "moe"),
  qwen("Qwen3-235B-A22B-Instruct-2507", "2025-07-21", 235, 22, "moe"),
  qwen("Qwen3-235B-A22B-Thinking-2507", "2025-07-25", 235, 22, "moe"),
  { id: "catalog:DeepSeek-V3", displayName: "DeepSeek-V3", family: "DeepSeek-V3", organization: "DeepSeek", modelType: "llm", architecture: "moe-mla", releaseDate: null, repositoryId: "deepseek-ai/DeepSeek-V3", license: "DeepSeek Model License", weightAvailability: "open_weights", totalParametersB: 671, activeParametersB: 37, parameterScope: "主模型约数；官方说明权重总量含额外 MTP 模块约 685B", source: deepSeekSource, legacyTeachingSpec: null, calculatorSupport: "unsupported" },
];
export const MODEL_REGISTRY: readonly RegistryModel[] = [...official, ...legacy];
export function getRegistryModel(id: string) { return MODEL_REGISTRY.find(model => model.id === id); }
