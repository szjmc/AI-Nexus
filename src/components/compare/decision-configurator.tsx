"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Check, Compass, GitBranch, RotateCcw, ShieldAlert, Sparkles, Target, TriangleAlert } from "lucide-react";
import type { ComparisonRecord } from "@/lib/compare-data";
import {
  createDecisionDefaults,
  getComparisonDecisionProfile,
  isDecisionParameterVisible,
  recommendComparison,
  type ComparisonRecommendationResult,
  type DecisionInputValue,
  type DecisionParameter,
  type DecisionValues,
} from "@/lib/compare-recommendations";

interface DecisionConfiguratorProps {
  comparison: ComparisonRecord;
  onResultChange?: (result: ComparisonRecommendationResult) => void;
}

const GROUPS = ["场景与目标", "规模与资源", "治理与团队"] as const;
type DecisionGroup = typeof GROUPS[number];

const DECISION_PREFERENCE_EVENT = "ai-nexus-decision-preference-change";
const memoryDecisionPreferences = new Map<string, string>();
const getDecisionPreferenceServerSnapshot = () => "";

function subscribeDecisionPreferences(listener: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", listener);
  window.addEventListener(DECISION_PREFERENCE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(DECISION_PREFERENCE_EVENT, listener);
  };
}

function readDecisionPreference(key: string) {
  try { return localStorage.getItem(key) ?? memoryDecisionPreferences.get(key) ?? ""; }
  catch { return memoryDecisionPreferences.get(key) ?? ""; }
}

function normalizeDecisionValues(value: unknown, profile: ReturnType<typeof getComparisonDecisionProfile>, defaults: DecisionValues): DecisionValues {
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  const saved = value as Record<string, unknown>;
  const normalized: DecisionValues = {};
  for (const parameter of profile.parameters) {
    const candidate = saved[parameter.id];
    if (parameter.kind === "single") {
      const choices = parameter.options?.map((option) => option.value) ?? [];
      normalized[parameter.id] = typeof candidate === "string" && choices.includes(candidate) ? candidate : defaults[parameter.id];
    } else if (parameter.kind === "multi") {
      const choices = new Set(parameter.options?.map((option) => option.value) ?? []);
      normalized[parameter.id] = Array.isArray(candidate) ? [...new Set(candidate.filter((item): item is string => typeof item === "string" && choices.has(item)))] : defaults[parameter.id];
    } else if (parameter.kind === "number") {
      if (typeof candidate !== "number" || !Number.isFinite(candidate)) {
        normalized[parameter.id] = defaults[parameter.id];
      } else {
        const min = parameter.min ?? Number.NEGATIVE_INFINITY;
        const max = parameter.max ?? Number.POSITIVE_INFINITY;
        const bounded = Math.min(max, Math.max(min, candidate));
        const step = parameter.step ?? 1;
        normalized[parameter.id] = Number.isFinite(min) ? min + Math.round((bounded - min) / step) * step : bounded;
      }
    } else if (Array.isArray(candidate) && candidate.length === 2 && candidate.every((item) => typeof item === "number" && Number.isFinite(item))) {
      const min = parameter.min ?? Number.NEGATIVE_INFINITY;
      const max = parameter.max ?? Number.POSITIVE_INFINITY;
      const step = parameter.step ?? 1;
      const snap = (item: number) => {
        const bounded = Math.min(max, Math.max(min, item));
        return Number.isFinite(min) ? min + Math.round((bounded - min) / step) * step : bounded;
      };
      const [left, right] = (candidate as number[]).map(snap);
      normalized[parameter.id] = [Math.min(left, right), Math.max(left, right)];
    } else {
      normalized[parameter.id] = defaults[parameter.id];
    }
  }
  return normalized;
}

function usePersistentDecisionValues(storageKey: string, profile: ReturnType<typeof getComparisonDecisionProfile>, defaults: DecisionValues): [DecisionValues, (next: DecisionValues | ((current: DecisionValues) => DecisionValues)) => void] {
  const getSnapshot = useCallback(() => readDecisionPreference(storageKey), [storageKey]);
  const preferenceJson = useSyncExternalStore(
    subscribeDecisionPreferences,
    getSnapshot,
    getDecisionPreferenceServerSnapshot,
  );
  const values = useMemo(() => {
    try { return normalizeDecisionValues(JSON.parse(preferenceJson), profile, defaults); }
    catch { return defaults; }
  }, [defaults, preferenceJson, profile]);
  const setValues = useCallback((next: DecisionValues | ((current: DecisionValues) => DecisionValues)) => {
    const updated = normalizeDecisionValues(typeof next === "function" ? next(values) : next, profile, defaults);
    const serialized = JSON.stringify(updated);
    try {
      localStorage.setItem(storageKey, serialized);
      memoryDecisionPreferences.delete(storageKey);
    } catch {
      memoryDecisionPreferences.set(storageKey, serialized);
    }
    if (typeof window !== "undefined") window.dispatchEvent(new Event(DECISION_PREFERENCE_EVENT));
  }, [defaults, profile, storageKey, values]);
  return [values, setValues];
}

export function DecisionConfigurator({ comparison, onResultChange }: DecisionConfiguratorProps) {
  const profile = useMemo(() => getComparisonDecisionProfile(comparison), [comparison]);
  const defaults = useMemo(() => createDecisionDefaults(profile), [profile]);
  const [values, setValues] = usePersistentDecisionValues(`ai-nexus-decision-studio:${comparison.slug}`, profile, defaults);
  const [activeGroup, setActiveGroup] = useState<DecisionGroup>(GROUPS[0]);
  const result = useMemo(() => recommendComparison(comparison, values), [comparison, values]);
  const visibleParameters = profile.parameters.filter((parameter) => isDecisionParameterVisible(parameter, values));

  useEffect(() => {
    onResultChange?.(result);
  }, [onResultChange, result]);

  const updateValue = (id: string, value: DecisionInputValue) => setValues((current) => ({ ...current, [id]: value }));
  const reset = () => {
    setValues(defaults);
  };
  const groupParameters = visibleParameters.filter((parameter) => parameter.group === activeGroup);

  return (
    <section id="decision-guide" className="min-w-0" aria-labelledby="decision-configurator-heading">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--accent-text)]">04 / BUSINESS DECISION</div>
          <h2 id="decision-configurator-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"><Target className="h-4 w-4" />专题业务需求配置器</h2>
          <p className="mt-1 max-w-4xl text-[11px] leading-5 text-[var(--text-secondary)]">输入只调用本专题的可解释方向规则。候选按原始顺序展示支持条件、权衡和信息缺口；没有无依据的分数、概率或自动淘汰。</p>
        </div>
        <button type="button" onClick={reset} className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)]"><RotateCcw className="h-3.5 w-3.5" />恢复专题默认值</button>
      </div>

      <div className="grid min-w-0 gap-4 2xl:grid-cols-[minmax(300px,0.82fr)_minmax(0,1.18fr)]">
        <section className="min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)]" aria-label="业务条件输入">
          <div className="border-b border-[var(--border-default)] p-3 sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-2"><div className="text-[10px] font-semibold text-[var(--text-primary)]">决策条件</div><span className="text-[8px] text-[var(--text-muted)]">按专题 Schema · 自动保存在此浏览器</span></div>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label="决策条件分组">
              {GROUPS.map((group, index) => {
                const count = visibleParameters.filter((parameter) => parameter.group === group).length;
                return <button key={group} type="button" onClick={() => setActiveGroup(group)} aria-pressed={activeGroup === group} className={`min-h-9 rounded-md border px-2 py-1.5 text-[9px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--accent)] ${activeGroup === group ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-transparent text-[var(--text-secondary)] hover:border-[var(--border-default)] hover:bg-[var(--bg-subtle)]"}`}><span className="mr-1 font-mono text-[8px] opacity-70">0{index + 1}</span>{group}<span className="ml-1 text-[8px] opacity-70">{count}</span></button>;
              })}
            </div>
          </div>
          <div className="grid gap-3 p-3 sm:p-4 md:grid-cols-2 2xl:grid-cols-1">
            {groupParameters.map((parameter) => <DecisionField key={parameter.id} parameter={parameter} value={values[parameter.id] ?? parameter.defaultValue} onChange={(value) => updateValue(parameter.id, value)} />)}
            {groupParameters.length === 0 && <p className="col-span-full rounded-md border border-dashed border-[var(--border-strong)] px-3 py-5 text-center text-[10px] text-[var(--text-muted)]">当前条件下此分组没有需要填写的字段。</p>}
          </div>
          <details className="border-t border-[var(--border-default)] px-3 py-2.5 sm:px-4">
            <summary className="cursor-pointer text-[9px] font-medium text-[var(--text-secondary)]">查看当前规则路径（{result.decisionPath.length}）</summary>
            <ol className="mt-2 space-y-1.5">
              {result.decisionPath.map((entry, index) => <li key={`${index}-${entry}`} className="flex items-start gap-2 text-[8px] leading-4 text-[var(--text-muted)]"><span className="font-mono text-[var(--accent-text)]">{String(index + 1).padStart(2, "0")}</span>{entry}</li>)}
            </ol>
          </details>
        </section>

        <div className="min-w-0 space-y-3">
          <div className="grid gap-2 md:grid-cols-2">
            {result.hardConstraints.map((constraint) => <div key={constraint} className="flex items-start gap-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-soft)] px-3 py-2.5"><ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" /><p className="text-[9px] leading-5 text-[var(--text-secondary)]"><span className="font-semibold text-[var(--warning)]">硬约束状态：</span>{constraint}</p></div>)}
            {result.uncertainty.map((notice) => <div key={notice} className="flex items-start gap-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" /><p className="text-[9px] leading-5 text-[var(--text-secondary)]"><span className="font-semibold text-[var(--text-primary)]">不确定性：</span>{notice}</p></div>)}
          </div>

          {result.combination && <article className="rounded-lg border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-3"><div className="flex items-center gap-1.5 text-[9px] font-semibold text-[var(--accent-text)]"><Sparkles className="h-3.5 w-3.5" />可组合方案（可发送至架构沙盒）</div><h3 className="mt-1.5 text-xs font-bold text-[var(--text-primary)]">{result.combination.title}</h3><p className="mt-1.5 text-[9px] leading-5 text-[var(--text-secondary)]">{result.combination.rationale}</p><p className="mt-2 border-t border-[var(--accent)]/20 pt-2 text-[8px] leading-4 text-[var(--text-muted)]">边界：{result.combination.boundary}</p></article>}

          <div className="grid gap-3 xl:grid-cols-2">
            {result.candidates.map((candidate) => <RecommendationCard key={candidate.index} candidate={candidate} />)}
          </div>
          <p className="text-[8px] leading-4 text-[var(--text-muted)]">顺序与专题原始数据一致，不代表排名。成本、吞吐与性能必须使用目标负载、可追溯来源和明确测试条件另行验证。</p>
        </div>
      </div>
    </section>
  );
}

function DecisionField({ parameter, value, onChange }: { parameter: DecisionParameter; value: DecisionInputValue; onChange: (value: DecisionInputValue) => void }) {
  return <fieldset className="min-w-0 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5"><legend className="px-1 text-[9px] font-semibold text-[var(--text-primary)]">{parameter.label}</legend><p className="text-[8px] leading-4 text-[var(--text-muted)]">{parameter.description}</p>
    {parameter.kind === "single" && <select aria-label={parameter.label} value={typeof value === "string" ? value : ""} onChange={(event) => onChange(event.target.value)} className="mt-2 min-h-9 w-full rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 text-[10px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]">{parameter.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>}
    {parameter.kind === "multi" && <div className="mt-2 grid gap-1.5">{parameter.options?.map((option) => { const current: string[] = Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []; const checked = current.includes(option.value); return <label key={option.value} className={`flex min-h-9 items-start gap-2 rounded border px-2 py-1.5 text-[8px] leading-4 transition-colors ${checked ? "border-[var(--accent)]/40 bg-[var(--accent-soft)]/60 text-[var(--text-primary)]" : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"}`}><input type="checkbox" checked={checked} onChange={() => onChange(checked ? current.filter((entry) => entry !== option.value) : [...current, option.value])} className="mt-0.5 accent-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]" /><span>{option.label}</span></label>; })}</div>}
    {parameter.kind === "number" && <div className="mt-2 flex min-h-9 items-center rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2"><input aria-label={parameter.label} type="number" min={parameter.min} max={parameter.max} step={parameter.step ?? 1} value={Number(value)} onChange={(event) => onChange(clampNumber(event.target.value, parameter.min ?? 0, parameter.max ?? 100))} className="w-full bg-transparent text-[10px] text-[var(--text-primary)] outline-none"/><span className="pl-2 text-[8px] text-[var(--text-muted)]">{parameter.unit}</span></div>}
    {parameter.kind === "range" && <div className="mt-2 grid grid-cols-2 gap-1.5"><RangePart label="最小" value={Array.isArray(value) ? Number(value[0]) : parameter.min ?? 0} parameter={parameter} onChange={(next) => { const current = Array.isArray(value) ? [Number(value[0]), Number(value[1])] as [number, number] : [next, next] as [number, number]; onChange([Math.min(next, current[1]), Math.max(next, current[1])]); }} /><RangePart label="最大" value={Array.isArray(value) ? Number(value[1]) : parameter.max ?? 100} parameter={parameter} onChange={(next) => { const current = Array.isArray(value) ? [Number(value[0]), Number(value[1])] as [number, number] : [next, next] as [number, number]; onChange([Math.min(current[0], next), Math.max(current[0], next)]); }} /><span className="col-span-2 text-[7px] text-[var(--text-muted)]">范围上限参与本专题规则分档。</span></div>}
  </fieldset>;
}

function RangePart({ label, value, parameter, onChange }: { label: string; value: number; parameter: DecisionParameter; onChange: (value: number) => void }) {
  return <label className="grid gap-0.5 text-[7px] text-[var(--text-muted)]"><span>{label}</span><input type="number" aria-label={`${parameter.label}${label}`} min={parameter.min} max={parameter.max} step={parameter.step ?? 1} value={value} onChange={(event) => onChange(clampNumber(event.target.value, parameter.min ?? 0, parameter.max ?? 100))} className="min-h-8 min-w-0 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 text-[9px] text-[var(--text-primary)] outline-none focus:border-[var(--accent)] focus-visible:ring-2 focus-visible:ring-[var(--accent)]" /></label>;
}

function clampNumber(raw: string, min: number, max: number): number {
  const value = Number(raw);
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

function RecommendationCard({ candidate }: { candidate: ComparisonRecommendationResult["candidates"][number] }) {
  return <article className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
    <div className="flex items-start justify-between gap-2 border-b border-[var(--border-default)] pb-2"><div className="min-w-0"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">方案 {String(candidate.index + 1).padStart(2, "0")} · 原始顺序</div><h3 className="mt-1 break-words text-xs font-bold text-[var(--text-primary)]">{candidate.label}</h3></div><span className="shrink-0 rounded border border-[var(--border-default)] px-1.5 py-1 text-[8px] text-[var(--text-muted)]">不自动淘汰</span></div>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <EvidenceList title={`支持条件 · ${candidate.supportingEvidence.length}`} evidence={candidate.supportingEvidence.slice(0, 2)} tone="support" />
      <EvidenceList title={`需要权衡 · ${candidate.tradeoffs.length}`} evidence={candidate.tradeoffs.slice(0, 2)} tone="tradeoff" />
    </div>
    {(candidate.risks.length > 0 || candidate.missingInformation.length > 0 || candidate.supportingEvidence.length > 2 || candidate.tradeoffs.length > 2) && <details className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2"><summary className="cursor-pointer text-[8px] font-medium text-[var(--text-secondary)]">风险、信息缺口与完整规则</summary><div className="mt-2 space-y-2 border-t border-[var(--border-default)] pt-2">
      {candidate.supportingEvidence.length > 2 && <EvidenceList title="其他支持条件" evidence={candidate.supportingEvidence.slice(2)} tone="support" />}
      {candidate.tradeoffs.length > 2 && <EvidenceList title="其他权衡项" evidence={candidate.tradeoffs.slice(2)} tone="tradeoff" />}
      {candidate.risks.length > 0 && <ul className="space-y-1">{candidate.risks.map((risk, index) => <li key={`${index}-${risk}`} className="flex items-start gap-1.5 text-[8px] leading-4 text-[var(--warning)]"><ShieldAlert className="mt-0.5 h-2.5 w-2.5 shrink-0" />{risk}</li>)}</ul>}
      {candidate.missingInformation.length > 0 && <ul className="space-y-1">{candidate.missingInformation.map((missing, index) => <li key={`${index}-${missing}`} className="flex items-start gap-1.5 text-[8px] leading-4 text-[var(--text-muted)]"><TriangleAlert className="mt-0.5 h-2.5 w-2.5 shrink-0" />{missing}</li>)}</ul>}
    </div></details>}
    {candidate.supportingEvidence.length === 0 && candidate.tradeoffs.length === 0 && <p className="mt-2 text-[8px] leading-4 text-[var(--text-muted)]">当前输入没有触发该候选的显式方向规则；这不代表不适配。</p>}
    <p className="mt-2 text-[7px] leading-4 text-[var(--text-muted)]">方向性规则解释，仅供复核；不代表量化置信度。</p>
  </article>;
}

function EvidenceList({ title, evidence, tone }: { title: string; evidence: ComparisonRecommendationResult["candidates"][number]["supportingEvidence"]; tone: "support" | "tradeoff" }) {
  return <div className={`rounded border px-2 py-1.5 ${tone === "support" ? "border-[var(--success)]/20 bg-[var(--success-soft)]/45" : "border-[var(--warning)]/20 bg-[var(--warning-soft)]/50"}`}><div className={`text-[8px] font-semibold ${tone === "support" ? "text-[var(--success)]" : "text-[var(--warning)]"}`}>{tone === "support" && <Check className="mr-1 inline h-2.5 w-2.5" />}{title}</div>{evidence.length ? <ul className="mt-1 space-y-1">{evidence.map((entry) => <li key={`${entry.parameterId}-${entry.explanation}`} className="text-[8px] leading-4 text-[var(--text-secondary)]"><span className="font-medium text-[var(--text-primary)]">{entry.parameterLabel}：</span>{entry.explanation.split("：").slice(1).join("：") || entry.explanation}</li>)}</ul> : <p className="mt-1 text-[8px] leading-4 text-[var(--text-muted)]">暂无明确命中</p>}</div>;
}
