"use client";

import { useMemo, useState } from "react";
import { Check, ChevronDown, Compass, GitBranch, RotateCcw, ShieldAlert, Sparkles, Target } from "lucide-react";
import type { ComparisonRecord } from "@/lib/compare-data";
import {
  createDecisionDefaults,
  getComparisonDecisionProfile,
  isDecisionParameterVisible,
  recommendComparison,
  type DecisionInputValue,
  type DecisionParameter,
  type DecisionValues,
} from "@/lib/compare-recommendations";

interface DecisionConfiguratorProps {
  comparison: ComparisonRecord;
}

const GROUPS = ["场景与目标", "规模与资源", "治理与团队"] as const;

export function DecisionConfigurator({ comparison }: DecisionConfiguratorProps) {
  const profile = useMemo(() => getComparisonDecisionProfile(comparison), [comparison]);
  const [values, setValues] = useState<DecisionValues>(() => createDecisionDefaults(profile));
  const result = useMemo(() => recommendComparison(comparison, values), [comparison, values]);
  const candidateLabels = comparison.itemsJson.map((item, index) => String(item.name ?? `方案 ${index + 1}`));

  const updateValue = (id: string, value: DecisionInputValue) => setValues((current) => ({ ...current, [id]: value }));
  const reset = () => setValues(createDecisionDefaults(profile));

  return (
    <section id="decision-guide" className="mt-9 scroll-mt-28" aria-labelledby="decision-configurator-heading">
      <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-default)] px-4 py-4 sm:px-5">
          <div>
            <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--accent-text)]">03 / BUSINESS REQUIREMENTS</div>
            <h2 id="decision-configurator-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"><Target className="h-4 w-4" />专题业务需求配置器</h2>
            <p className="mt-1 max-w-4xl text-[11px] leading-5 text-[var(--text-secondary)]">每个专题加载独立参数；选项、范围和数值会按明确的专题规则调整排序。适配度是编辑规则分，不是成功概率、跨框架 Benchmark 或硬约束求解。</p>
          </div>
          <button type="button" onClick={reset} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"><RotateCcw className="h-3.5 w-3.5" />恢复专题默认值</button>
        </div>

        <div className="grid gap-3 p-3 sm:p-4 lg:grid-cols-3">
          {GROUPS.map((group, index) => {
            const parameters = profile.parameters.filter((parameter) => parameter.group === group && isDecisionParameterVisible(parameter, values));
            return (
              <section key={group} className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3">
                <div className="mb-3 flex items-center gap-2 border-b border-[var(--border-default)] pb-2.5"><span className="flex h-5 w-5 items-center justify-center rounded border border-[var(--accent)]/25 bg-[var(--accent-soft)] font-mono text-[8px] font-semibold text-[var(--accent-text)]">0{index + 1}</span><h3 className="text-[10px] font-semibold text-[var(--text-primary)]">{group}</h3></div>
                <div className="space-y-3">{parameters.map((parameter) => <DecisionField key={parameter.id} parameter={parameter} value={values[parameter.id] ?? parameter.defaultValue} onChange={(value) => updateValue(parameter.id, value)} />)}</div>
              </section>
            );
          })}
        </div>

        <div className="grid gap-3 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/45 p-3 sm:p-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(280px,0.8fr)]">
          <div className="grid gap-3 md:grid-cols-2">
            {result.firstChoice && <RecommendationCard title="首选方案" badge="HIGHEST RULE MATCH" candidate={result.firstChoice} rank={1} tone="primary" />}
            {result.alternatives.map((candidate, index) => <RecommendationCard key={candidate.index} title={index === 0 ? "备选方案" : `备选 ${index + 1}`} badge={`RANK ${index + 2}`} candidate={candidate} rank={index + 2} tone="alternative" />)}
            {result.notRecommended.map((candidate) => <RecommendationCard key={candidate.index} title="当前不优先" badge="LOWER RULE MATCH" candidate={candidate} rank={result.rankings.indexOf(candidate) + 1} tone="muted" />)}
            {!result.notRecommended.length && <div className="flex min-h-24 flex-col justify-center rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-3 text-[9px] leading-5 text-[var(--text-muted)]"><span className="font-semibold text-[var(--text-secondary)]">当前没有淘汰项</span>候选数较少或需求较平衡；首选与备选均保留，请结合原始限制和实际压测进一步判断。</div>}
          </div>

          <div className="space-y-3">
            {result.combination ? <article className="rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3"><div className="flex items-center gap-1.5 text-[9px] font-semibold text-[var(--accent-text)]"><Sparkles className="h-3.5 w-3.5" />可组合方案</div><h3 className="mt-1.5 text-xs font-bold text-[var(--text-primary)]">{result.combination.title}</h3><p className="mt-1.5 text-[9px] leading-5 text-[var(--text-secondary)]">{result.combination.rationale}</p><p className="mt-2 border-t border-[var(--accent)]/20 pt-2 text-[8px] leading-4 text-[var(--text-muted)]">边界：{result.combination.boundary}</p><div className="mt-2 flex flex-wrap gap-1.5">{result.combination.candidateIndexes.map((index) => <span key={index} className="rounded border border-[var(--accent)]/25 bg-[var(--bg-surface)] px-2 py-1 text-[8px] text-[var(--accent-text)]">{candidateLabels[index] ?? `方案 ${index + 1}`}</span>)}</div></article> : <article className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-3"><div className="flex items-center gap-1.5 text-[9px] font-semibold text-[var(--text-secondary)]"><GitBranch className="h-3.5 w-3.5" />组合建议</div><p className="mt-1.5 text-[9px] leading-5 text-[var(--text-muted)]">当前规则没有触发明确的互补组合条件。不会因为候选出现在同一矩阵，就推断它们可组合或互相依赖。</p></article>}
            <details className="group rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[9px] font-semibold text-[var(--text-primary)]"><span className="flex items-center gap-1.5"><Compass className="h-3.5 w-3.5 text-[var(--accent-text)]" />可回溯决策路径 / 权重解释</span><ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform group-open:rotate-180" /></summary>
              <div className="mt-2 space-y-2 border-t border-[var(--border-default)] pt-2">
                {result.decisionPath.map((entry, index) => <div key={`${index}-${entry}`} className="flex items-start gap-2 text-[8px] leading-4 text-[var(--text-secondary)]"><span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] font-mono text-[7px] text-[var(--text-muted)]">{index + 1}</span>{entry}</div>)}
                <div className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2"><div className="text-[8px] font-semibold text-[var(--text-primary)]">评分口径</div><p className="mt-1 text-[8px] leading-4 text-[var(--text-muted)]">每个选项对候选加/减固定分，数值按专题数据里的规模阈值分档；同分按原专题顺序稳定排序。解释逐条对应到选中规则与该候选的原始定位/适用场景，不含随机值、外部权威统计或跨体系指标换算。</p></div>
              </div>
            </details>
          </div>
        </div>
        <div className="flex items-start gap-2 border-t border-[var(--border-default)] px-4 py-3 text-[8px] leading-5 text-[var(--text-muted)]"><ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-[var(--warning)]" /><p>推荐是用于探索的可解释规则结果。项目边界、官方版本、合规条款和生产压测仍需人工核实；候选的“限制/不适用”“部署复杂度”直接来自本专题记录。</p></div>
      </div>
    </section>
  );
}

function DecisionField({ parameter, value, onChange }: { parameter: DecisionParameter; value: DecisionInputValue; onChange: (value: DecisionInputValue) => void }) {
  return <fieldset className="min-w-0"><legend className="text-[9px] font-semibold leading-4 text-[var(--text-primary)]">{parameter.label}</legend><p className="mt-0.5 text-[8px] leading-4 text-[var(--text-muted)]">{parameter.description}</p>
    {parameter.kind === "single" && <select aria-label={parameter.label} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} className="mt-1.5 min-h-9 w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[9px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">{parameter.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>}
    {parameter.kind === "multi" && <div className="mt-1.5 grid gap-1.5">{parameter.options?.map((option) => { const current: string[] = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []; const checked = current.includes(option.value); return <label key={option.value} className={`flex items-start gap-2 rounded border px-2 py-1.5 text-[8px] leading-4 transition-colors ${checked ? "border-[var(--accent)]/35 bg-[var(--accent-soft)]/60 text-[var(--text-primary)]" : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"}`}><input type="checkbox" checked={checked} onChange={() => onChange(checked ? current.filter((entry) => entry !== option.value) : [...current, option.value])} className="mt-0.5 accent-[var(--accent)]" /><span>{option.label}</span></label>; })}</div>}
    {parameter.kind === "number" && <div className="mt-1.5 flex min-h-9 items-center rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2"><input aria-label={parameter.label} type="number" min={parameter.min} max={parameter.max} step={parameter.step ?? 1} value={Number(value)} onChange={(event) => onChange(clampNumber(event.target.value, parameter.min ?? 0, parameter.max ?? 100))} className="w-full bg-transparent text-[10px] text-[var(--text-primary)] outline-none"/><span className="pl-2 text-[8px] text-[var(--text-muted)]">{parameter.unit}</span></div>}
    {parameter.kind === "range" && <div className="mt-1.5 grid grid-cols-2 gap-1.5"><RangePart label="最小" value={Array.isArray(value) ? Number(value[0]) : parameter.min ?? 0} parameter={parameter} onChange={(next) => { const current = Array.isArray(value) ? [Number(value[0]), Number(value[1])] as [number, number] : [next, next] as [number, number]; onChange([Math.min(next, current[1]), Math.max(next, current[1])]); }} /><RangePart label="最大" value={Array.isArray(value) ? Number(value[1]) : parameter.max ?? 100} parameter={parameter} onChange={(next) => { const current = Array.isArray(value) ? [Number(value[0]), Number(value[1])] as [number, number] : [next, next] as [number, number]; onChange([Math.min(current[0], next), Math.max(current[0], next)]); }} /><span className="col-span-2 text-[7px] text-[var(--text-muted)]">范围上限参与本专题规则分档。</span></div>}
  </fieldset>;
}

function RangePart({ label, value, parameter, onChange }: { label: string; value: number; parameter: DecisionParameter; onChange: (value: number) => void }) {
  return <label className="grid gap-0.5 text-[7px] text-[var(--text-muted)]"><span>{label}</span><input type="number" aria-label={`${parameter.label}${label}`} min={parameter.min} max={parameter.max} step={parameter.step ?? 1} value={value} onChange={(event) => onChange(clampNumber(event.target.value, parameter.min ?? 0, parameter.max ?? 100))} className="min-h-8 min-w-0 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 text-[9px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)]" /></label>;
}

function clampNumber(raw: string, min: number, max: number): number {
  const value = Number(raw);
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

function RecommendationCard({ title, badge, candidate, rank, tone }: {
  title: string;
  badge: string;
  candidate: ReturnType<typeof recommendComparison>["rankings"][number];
  rank: number;
  tone: "primary" | "alternative" | "muted";
}) {
  const border = tone === "primary" ? "border-[var(--success)]/35" : tone === "alternative" ? "border-[var(--accent)]/25" : "border-[var(--border-default)]";
  const bg = tone === "primary" ? "bg-[var(--success-soft)]" : "bg-[var(--bg-surface)]";
  const scoreColor = tone === "primary" ? "text-[var(--success)]" : tone === "muted" ? "text-[var(--text-muted)]" : "text-[var(--accent-text)]";
  return <article className={`min-w-0 rounded-lg border ${border} ${bg} p-3`}>
    <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{title} · #{rank}</div><h3 className="mt-1 break-words text-xs font-bold text-[var(--text-primary)]">{candidate.label}</h3><div className="mt-1 text-[7px] text-[var(--text-muted)]">{badge}</div></div><div className={`shrink-0 text-right ${scoreColor}`}><div className="font-mono text-lg font-bold tabular-nums">{candidate.score}</div><div className="text-[7px]">规则适配分</div></div></div>
    <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)]/80 px-2.5 py-2"><div className="text-[8px] font-semibold text-[var(--text-primary)]">为什么匹配</div>{candidate.reasons.length ? <ul className="mt-1 space-y-1">{candidate.reasons.slice(0, 3).map((reason, index) => <li key={`${index}-${reason}`} className="flex items-start gap-1.5 text-[8px] leading-4 text-[var(--text-secondary)]"><Check className="mt-0.5 h-2.5 w-2.5 shrink-0 text-[var(--accent-text)]" />{reason}</li>)}</ul> : <p className="mt-1 text-[8px] leading-4 text-[var(--text-muted)]">该候选未命中当前输入的正向偏好规则；保留原专题顺序作为稳定平局处理。</p>}</div>
    <div className="mt-2 rounded border border-[var(--warning)]/20 bg-[var(--warning-soft)] px-2.5 py-2"><div className="flex items-center gap-1 text-[8px] font-semibold text-[var(--warning)]"><ShieldAlert className="h-2.5 w-2.5" />风险 / 需核实</div>{candidate.risks.length ? <ul className="mt-1 space-y-1">{candidate.risks.slice(0, 2).map((risk, index) => <li key={`${index}-${risk}`} className="text-[8px] leading-4 text-[var(--text-secondary)]">{risk}</li>)}</ul> : <p className="mt-1 text-[8px] leading-4 text-[var(--text-muted)]">本专题记录未提供专门限制字段；需补充官方文档与生产验证。</p>}</div>
  </article>;
}
