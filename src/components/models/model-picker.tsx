"use client";
import React, { useId } from "react";
import { MODEL_REGISTRY } from "@/lib/model-registry/catalog";

export function ModelPicker({ value, onChange, label }: { value: string; onChange: (id: string) => void; label: string }) {
  const selectId = useId();
  const supported = MODEL_REGISTRY.filter(model => model.calculatorSupport !== "unsupported");
  const unsupported = MODEL_REGISTRY.filter(model => model.calculatorSupport === "unsupported");
  const selected = MODEL_REGISTRY.find(model => model.id === value);
  return <div>
    <label htmlFor={selectId} className="mb-1 block font-semibold">{label}模型</label>
    <select id={selectId} value={value} onChange={e => onChange(e.target.value)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs">
      <optgroup label="可用于教学实验">
        {supported.map(model => <option key={model.id} value={model.id}>{model.displayName}{model.calculatorSupport === "legacy_teaching_only" ? " · 历史规格" : " · 官方配置"}</option>)}
      </optgroup>
      <optgroup label="暂不支持计算">
        {unsupported.map(model => <option key={model.id} value={model.id} disabled>{model.displayName} · 架构待适配</option>)}
      </optgroup>
    </select>
    {selected && <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
      {selected.calculatorSupport === "dense_teaching" ? <>结构参数来自<a className="text-[var(--accent-text)] underline" href={selected.source?.url} target="_blank" rel="noreferrer">官方配置</a>；显存和曲线为教学估算，不代表真实训练或部署。</> : "历史教学规格未逐项核验，计算结果仅供参考。"}
    </p>}
  </div>;
}
