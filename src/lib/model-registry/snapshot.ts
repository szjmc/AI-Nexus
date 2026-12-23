import { CALCULATOR_VERSION, REGISTRY_VERSION } from "./catalog";
import { FINETUNE_MODELS } from "./legacy-models";

export function modelSnapshot(id: string) {
  const model = FINETUNE_MODELS.find(m => m.id === id);
  if (!model) throw new Error("此模型暂不可用于历史教学计算器");
  return { modelRegistryVersion: REGISTRY_VERSION, calculatorVersion: CALCULATOR_VERSION, modelSnapshot: { ...model } };
}
/** Old unversioned records may still be opened but cannot be proven reproducible. */
export function assertCompatibleSnapshot(saved: Record<string, unknown>) {
  if (saved.calculatorVersion === undefined && saved.modelSnapshot === undefined) return;
  if (saved.calculatorVersion !== CALCULATOR_VERSION || saved.modelRegistryVersion !== REGISTRY_VERSION || typeof saved.modelId !== "string") throw new Error("实验版本不匹配，未重新计算；请查看原始保存结果。");
  const model = FINETUNE_MODELS.find(m => m.id === saved.modelId);
  const snapshot = saved.modelSnapshot;
  if (!model || !snapshot || typeof snapshot !== "object" || Array.isArray(snapshot) || Object.entries(model).some(([key, value]) => (snapshot as Record<string, unknown>)[key] !== value)) throw new Error("模型规格已变化，未重新计算；请查看原始保存结果。");
}
