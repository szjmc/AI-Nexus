"use client";

import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { BookOpen, Braces, ChevronRight, ExternalLink, Filter, Plus, Scale, X } from "lucide-react";
import {
  getComparisonDimensionValue,
  getComparisonItemLabel,
  type ComparisonDimension,
  type ComparisonRecord,
  type KnowledgeLinkCandidate,
  type KnowledgeRelationCandidate,
} from "@/lib/compare-data";

interface ComparisonMatrixProps {
  comparison: ComparisonRecord;
  knowledge: KnowledgeLinkCandidate[];
  relations: KnowledgeRelationCandidate[];
}

interface CustomDimension {
  id: string;
  label: string;
  values: string[];
}

interface SelectedCell {
  dimension: ComparisonDimension;
  itemIndex: number;
  custom: boolean;
}

const RELATION_LABELS: Record<string, string> = {
  prerequisite: "前置知识",
  next: "后续学习",
  component: "组成模块",
  evolution: "技术演进",
  alternative: "替代方案",
  comparison: "对照关系",
  framework: "框架实现",
  application: "应用场景",
  dependency: "依赖关系（知识图谱已记录）",
};

function parseCustomDimensions(raw: string, itemCount: number): CustomDimension[] {
  try {
    const parsed = raw ? JSON.parse(raw) as unknown : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => entry && typeof entry.label === "string" && Array.isArray(entry.values)).map((entry, index) => ({
      id: String(entry.id ?? `custom-${index}`),
      label: String(entry.label),
      values: Array.from({ length: itemCount }, (_, itemIndex) => String(entry.values[itemIndex] ?? "")),
    }));
  } catch {
    return [];
  }
}

function dimensionValues(comparison: ComparisonRecord, dimension: ComparisonDimension): string[] {
  return comparison.itemsJson.map((item) => getComparisonDimensionValue(item, dimension).trim());
}

function normalizeValue(value: string): string {
  return value.toLocaleLowerCase().replace(/\s+/g, " ").trim();
}

function codeSample(comparison: ComparisonRecord, itemIndex: number): string | null {
  const name = getComparisonItemLabel(comparison.itemsJson[itemIndex], itemIndex).toLocaleLowerCase();
  if (comparison.slug === "langchain-vs-langgraph-vs-dify") {
    if (name.includes("langchain")) return `const prompt = ChatPromptTemplate.fromTemplate("{question}");\nconst chain = prompt.pipe(model);\nconst answer = await chain.invoke({ question });`;
    if (name.includes("langgraph")) return `const graph = new StateGraph(State)\n  .addNode("retrieve", retrieve)\n  .addConditionalEdges("retrieve", route)\n  .compile({ checkpointer });`;
    if (name.includes("dify")) return `Start → Knowledge Retrieval → LLM → Answer\n# 画布节点顺序示意；真实工作流在 Dify 平台中配置`;
  }
  if (comparison.slug === "rag-vs-finetuning") {
    if (itemIndex === 0) return `const docs = await retriever.invoke(question);\nconst answer = await model.invoke({ question, context: docs });`;
    return `training:\n  method: lora  # 或 qlora\n  dataset: reviewed-instruction-data\n  eval_before_publish: true`;
  }
  if (comparison.slug === "lora-vs-qlora-vs-full") return `training:\n  method: ${name.includes("qlora") ? "qlora" : name.includes("full") ? "full" : "lora"}\n  rank: 16\n  gradient_checkpointing: true\n# 参数示意；不是本页已提交的训练任务`;
  if (comparison.slug === "vllm-vs-ollama-vs-sglang") {
    if (name.includes("vllm")) return `vllm serve <model> \\\n  --tensor-parallel-size 1 \\\n  --max-num-seqs 8 \\\n  --enable-prefix-caching`;
    if (name.includes("ollama")) return `ollama run <model>\n# 本地单机示例；实际模型/量化取决于设备`;
    return `python3 -m sglang.launch_server \\\n  --model-path <model> \\\n  --tp 1`;
  }
  if (comparison.slug === "mysql-vs-postgresql" && itemIndex === 0) return `CREATE EXTENSION IF NOT EXISTS vector;\nSELECT id FROM documents\nORDER BY embedding <=> $1\nLIMIT 5;`;
  if (comparison.slug === "hnsw-vs-ivf") return itemIndex === 0 ? `CREATE INDEX ON items\nUSING hnsw (embedding vector_cosine_ops);` : `CREATE INDEX ON items\nUSING ivfflat (embedding vector_cosine_ops)\nWITH (lists = 100);`;
  if (comparison.slug === "dense-vs-sparse-retrieval" || comparison.slug === "bm25-vs-sparse-embedding") return `const dense = await denseIndex.search(query);\nconst sparse = await lexicalIndex.search(query);\nconst fused = reciprocalRankFusion([dense, sparse]);`;
  if (comparison.slug === "function-calling-vs-mcp") return itemIndex === 0 ? `const result = await toolRegistry[toolName](validatedArgs);` : `const result = await mcpClient.callTool({ name, arguments });`;
  return null;
}

function getKnowledgeRelations(node: KnowledgeLinkCandidate, knowledge: KnowledgeLinkCandidate[], relations: KnowledgeRelationCandidate[]) {
  if (typeof node.id !== "number") return [];
  return relations.flatMap((relation) => {
    const isSource = relation.sourceNodeId === node.id;
    const isTarget = relation.targetNodeId === node.id;
    if (!isSource && !isTarget) return [];
    const otherId = isSource ? relation.targetNodeId : relation.sourceNodeId;
    const otherNode = knowledge.find((candidate) => candidate.id === otherId);
    if (!otherNode) return [];
    return [{ relation, otherNode, direction: isSource ? "→" : "←" }];
  }).sort((a, b) => a.relation.relationType.localeCompare(b.relation.relationType));
}

export function ComparisonMatrix({ comparison, knowledge, relations }: ComparisonMatrixProps) {
  const storageKey = `ai-nexus-compare-custom-matrix:${comparison.slug}`;
  const [filter, setFilter] = useState("");
  const [differencesOnly, setDifferencesOnly] = useState(false);
  const [newDimension, setNewDimension] = useState("");
  const [selectedCell, setSelectedCell] = useState<SelectedCell | null>(null);
  const subscribe = useCallback((onStoreChange: () => void) => {
    if (typeof window === "undefined") return () => {};
    const onCustomChange = () => onStoreChange();
    window.addEventListener("storage", onCustomChange);
    window.addEventListener("ai-nexus-custom-matrix-change", onCustomChange);
    return () => {
      window.removeEventListener("storage", onCustomChange);
      window.removeEventListener("ai-nexus-custom-matrix-change", onCustomChange);
    };
  }, []);
  const getSnapshot = useCallback(() => typeof window === "undefined" ? "" : localStorage.getItem(storageKey) ?? "", [storageKey]);
  const storageSnapshot = useSyncExternalStore(subscribe, getSnapshot, () => "");
  const customDimensions = useMemo(() => parseCustomDimensions(storageSnapshot, comparison.itemsJson.length), [storageSnapshot, comparison.itemsJson.length]);
  const persistCustomDimensions = (next: CustomDimension[]) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      window.dispatchEvent(new Event("ai-nexus-custom-matrix-change"));
    } catch { /* local persistence is optional */ }
  };

  const allRows = useMemo(() => [
    ...comparison.dimensionsJson.map((dimension) => ({ dimension, custom: false, values: dimensionValues(comparison, dimension) })),
    ...customDimensions.map((custom) => ({ dimension: { key: `custom:${custom.id}`, label: custom.label }, custom: true, values: custom.values })),
  ], [comparison, customDimensions]);

  const visibleRows = allRows.filter((row) => {
    const differs = new Set(row.values.map(normalizeValue).filter(Boolean)).size > 1;
    const matches = !filter.trim() || `${row.dimension.label} ${row.values.join(" ")}`.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
    return (!differencesOnly || differs) && matches;
  });

  const selectedDimension = selectedCell ? allRows.find((row) => row.dimension.key === selectedCell.dimension.key)?.dimension : null;
  const selectedItem = selectedCell ? comparison.itemsJson[selectedCell.itemIndex] : null;
  const selectedValue = selectedCell && selectedDimension
    ? selectedCell.custom
      ? customDimensions.find((entry) => entry.id === selectedDimension.key.replace("custom:", ""))?.values[selectedCell.itemIndex] ?? ""
      : getComparisonDimensionValue(selectedItem ?? {}, selectedDimension)
    : "";
  const selectedKnowledge = selectedItem ? knowledge.filter((node) => node.slug && (
    `${node.title} ${node.enTitle ?? ""} ${(node.aliases ?? []).join(" ")}`.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).some((term) => term.length >= 3 && JSON.stringify(selectedItem).toLocaleLowerCase().includes(term))
  )).slice(0, 6) : [];
  const example = selectedCell && !selectedCell.custom ? codeSample(comparison, selectedCell.itemIndex) : null;

  const addCustomDimension = () => {
    const label = newDimension.trim();
    if (!label || customDimensions.some((entry) => entry.label.toLocaleLowerCase() === label.toLocaleLowerCase())) return;
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${customDimensions.length}`;
    persistCustomDimensions([...customDimensions, { id, label, values: comparison.itemsJson.map(() => "") }]);
    setNewDimension("");
  };

  const updateCustomCell = (id: string, itemIndex: number, value: string) => {
    persistCustomDimensions(customDimensions.map((dimension) => dimension.id === id ? { ...dimension, values: dimension.values.map((entry, index) => index === itemIndex ? value : entry) } : dimension));
  };

  const removeCustomDimension = (id: string) => {
    persistCustomDimensions(customDimensions.filter((dimension) => dimension.id !== id));
    setSelectedCell((current) => current?.dimension.key === `custom:${id}` ? null : current);
  };

  return (
    <section id="matrix" className="mt-9 scroll-mt-28" aria-labelledby="matrix-heading">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--accent-text)]">02 / COMPARE</div>
          <h2 id="matrix-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"><Scale className="h-4 w-4" />能力矩阵与单元格详情</h2>
          <p className="mt-1 max-w-4xl text-[11px] leading-5 text-[var(--text-secondary)]">保留专题全部原始候选与维度；可只看差异、新增个人评估维度，并点选任意单元格查看原理、示例、版本、适用条件、限制和匹配知识。</p>
        </div>
        <span className="pb-1 text-[9px] text-[var(--text-muted)]">{visibleRows.length} / {allRows.length} 行 · 横向滚动查看全部方案</span>
      </div>

      <div className="mb-3 grid gap-2 lg:grid-cols-[minmax(180px,0.8fr)_auto_minmax(280px,1.2fr)]">
        <label className="flex min-h-9 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5"><Filter className="h-3.5 w-3.5 text-[var(--text-muted)]" /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="筛选维度或单元格文本…" className="min-w-0 flex-1 bg-transparent text-[10px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]" /></label>
        <label className="flex min-h-9 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[10px] text-[var(--text-secondary)]"><input type="checkbox" checked={differencesOnly} onChange={(event) => setDifferencesOnly(event.target.checked)} className="accent-[var(--accent)]" />只看差异</label>
        <form className="flex min-h-9 gap-2" onSubmit={(event) => { event.preventDefault(); addCustomDimension(); }}><input value={newDimension} onChange={(event) => setNewDimension(event.target.value)} maxLength={40} placeholder="添加自定义维度（例如：团队学习成本）" className="min-w-0 flex-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[10px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]" /><button type="submit" disabled={!newDimension.trim()} className="inline-flex min-h-9 items-center gap-1 rounded-md border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 text-[10px] font-semibold text-[var(--accent-text)] disabled:opacity-40"><Plus className="h-3.5 w-3.5" />添加</button></form>
      </div>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_310px]">
        <div className="min-w-0 overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
          <table className="w-full min-w-[740px] border-collapse text-left text-xs">
            <thead><tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)]">
              <th scope="col" className="sticky left-0 z-[2] w-44 min-w-44 border-r border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 align-top text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">能力维度</th>
              {comparison.itemsJson.map((item, index) => <th scope="col" key={getComparisonItemLabel(item, index)} className="min-w-[205px] border-l border-[var(--border-default)] p-3 align-top"><div className="text-xs font-semibold text-[var(--text-primary)]">{getComparisonItemLabel(item, index)}</div>{typeof item.badge === "string" && item.badge && <span className="mt-1.5 inline-flex max-w-full rounded border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-2 py-1 text-[9px] leading-4 text-[var(--accent-text)]">{item.badge}</span>}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {visibleRows.map(({ dimension, custom, values }) => (
                <tr key={dimension.key} className="align-top hover:bg-[var(--bg-subtle)]/45">
                  <th scope="row" className="sticky left-0 z-[1] border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-[10px] font-semibold leading-5 text-[var(--text-primary)]"><div className="flex items-start justify-between gap-1"><span>{dimension.label}</span>{custom && <button type="button" onClick={() => removeCustomDimension(dimension.key.replace("custom:", ""))} aria-label={`删除自定义维度 ${dimension.label}`} title="删除自定义维度" className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--danger)]"><X className="h-3 w-3" /></button>}</div>{custom && <span className="mt-1 block text-[8px] font-normal text-[var(--accent-text)]">个人维度 · 自动保存</span>}</th>
                  {comparison.itemsJson.map((item, itemIndex) => {
                    const value = values[itemIndex] ?? "";
                    const active = selectedCell?.dimension.key === dimension.key && selectedCell.itemIndex === itemIndex;
                    return <td key={`${dimension.key}-${itemIndex}`} className="border-l border-[var(--border-default)] p-2 align-top">
                      {custom ? <div className="space-y-1"><input aria-label={`${dimension.label} / ${getComparisonItemLabel(item, itemIndex)}`} value={value} onChange={(event) => updateCustomCell(dimension.key.replace("custom:", ""), itemIndex, event.target.value)} placeholder="输入你的评估…" className="min-h-9 w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 text-[10px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)] focus:border-[var(--accent)]" /><button type="button" onClick={() => setSelectedCell({ dimension, itemIndex, custom: true })} className="inline-flex items-center gap-1 text-[8px] text-[var(--accent-text)] hover:underline">查看单元格 <ChevronRight className="h-2.5 w-2.5" /></button></div>
                      : <button type="button" onClick={() => setSelectedCell({ dimension, itemIndex, custom: false })} className={`group w-full rounded px-2 py-1.5 text-left text-[10px] leading-5 transition-colors ${active ? "bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent)]/30" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"}`}><span className="whitespace-pre-wrap break-words">{value || <span className="text-[var(--text-muted)]">未提供</span>}</span><span className="mt-1 block text-[8px] text-[var(--accent-text)] opacity-0 transition-opacity group-hover:opacity-100">点选查看详情</span></button>}
                    </td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {visibleRows.length === 0 && <div className="p-8 text-center text-[10px] text-[var(--text-muted)]">没有符合筛选条件的维度。</div>}
        </div>

        <aside aria-label="矩阵单元格详情" className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          {selectedCell && selectedItem && selectedDimension ? (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3 border-b border-[var(--border-default)] pb-3"><div className="min-w-0"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">CELL DETAIL</div><h3 className="mt-1 text-xs font-bold text-[var(--text-primary)]">{selectedDimension.label}</h3><p className="mt-1 text-[9px] text-[var(--text-muted)]">{getComparisonItemLabel(selectedItem, selectedCell.itemIndex)}</p></div><button type="button" onClick={() => setSelectedCell(null)} aria-label="关闭单元格详情" className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"><X className="h-3.5 w-3.5" /></button></div>
              <div className="rounded-md border border-[var(--accent)]/25 bg-[var(--accent-soft)] p-3"><div className="text-[8px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">选中单元格</div><p className="mt-1 whitespace-pre-wrap break-words text-[10px] leading-5 text-[var(--text-primary)]">{selectedValue || "该单元格尚无记录。"}</p></div>
              {!selectedCell.custom && <>
                <DetailBlock title="技术定位" text={typeof selectedItem.positioning === "string" ? selectedItem.positioning : "本条记录未提供独立定位字段。"} />
                <DetailBlock title="原理说明" text={typeof selectedItem.principle === "string" ? selectedItem.principle : "本条记录未提供独立原理字段。"} />
                <DetailBlock title="适用条件" text={typeof selectedItem.suitable === "string" ? selectedItem.suitable : "本条记录未提供独立适用条件。"} />
                <DetailBlock title="限制 / 不适用" text={typeof selectedItem.unsuitable === "string" ? selectedItem.unsuitable : "本条记录未提供独立限制字段。"} warning />
                <DetailBlock title="版本 / 许可" text={typeof selectedItem.versionNote === "string" ? selectedItem.versionNote : typeof selectedItem.version === "string" ? selectedItem.version : "本条记录未提供结构化版本/许可字段；请核对官方文档。"} />
                <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5"><div className="flex items-center gap-1.5 text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"><Braces className="h-3 w-3" />示例代码 / 配置</div>{example ? <pre className="mt-2 overflow-auto whitespace-pre-wrap break-words rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 text-[8px] leading-4 text-[var(--text-secondary)]">{example}</pre> : <p className="mt-1.5 text-[9px] leading-4 text-[var(--text-muted)]">本专题没有可核实的结构化示例代码，此处不生成臆造代码。可从知识条目查看经整理的示例。</p>}</div>
                <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5"><div className="flex items-center gap-1.5 text-[8px] font-semibold uppercase tracking-wide text-[var(--text-muted)]"><BookOpen className="h-3 w-3" />关联知识与前置路径</div>{selectedKnowledge.length ? <div className="mt-2 space-y-2">{selectedKnowledge.map((node) => <article key={node.slug} className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-2"><div className="flex flex-wrap items-center gap-1.5"><Link href={`/knowledge/${encodeURIComponent(node.slug)}`} className="text-[9px] font-semibold text-[var(--accent-text)] hover:underline">{node.title}</Link>{node.techVersion && <span className="rounded border border-[var(--border-default)] px-1 py-0.5 font-mono text-[7px] text-[var(--text-muted)]">{node.techVersion}</span>}</div><p className="mt-1 text-[8px] leading-4 text-[var(--text-secondary)]">{node.summary}</p><div className="mt-1 flex flex-wrap gap-1.5 text-[7px] text-[var(--text-muted)]"><span>{node.difficulty ?? "难度未标注"}</span>{typeof node.estimatedMinutes === "number" && <span>约 {node.estimatedMinutes} 分钟</span>}{node.masteryLevel && <span>掌握度：{node.masteryLevel} ({node.masteryScore ?? 0})</span>}</div>{getKnowledgeRelations(node, knowledge, relations).slice(0, 3).map(({ relation, otherNode, direction }) => <div key={relation.id} className="mt-1 flex items-start gap-1 text-[7px] leading-4 text-[var(--text-muted)]"><span className="shrink-0 text-[var(--accent-text)]">{RELATION_LABELS[relation.relationType] ?? relation.relationType} {direction}</span><span>{otherNode.title}{relation.description ? ` · ${relation.description}` : ""}</span></div>)}</article>)}</div> : <p className="mt-1.5 text-[9px] leading-4 text-[var(--text-muted)]">当前候选字段没有匹配到可直接链接的知识条目。</p>}</div>
              </>}
              {selectedCell.custom && <p className="text-[9px] leading-5 text-[var(--text-muted)]">这是个人维护的评估维度，保存在此浏览器的 localStorage 中；不会上传到服务端或改变专题原始数据。</p>}
            </div>
          ) : <div className="flex min-h-52 flex-col items-center justify-center text-center"><Scale className="h-5 w-5 text-[var(--text-muted)]" /><h3 className="mt-2 text-[10px] font-semibold text-[var(--text-primary)]">单元格详情</h3><p className="mt-1 max-w-56 text-[9px] leading-5 text-[var(--text-muted)]">选择矩阵任意字段，查看该候选的原理、代码示例、版本、适用条件、限制及匹配到的知识路径。</p></div>}
        </aside>
      </div>
      <p className="mt-2 text-[8px] leading-4 text-[var(--text-muted)]">自定义维度仅属于个人对照记录；原始专题矩阵和正式技术事实不会因编辑而改变。版本字段沿用专题数据，涉及上线请复核供应商官方文档。</p>
    </section>
  );
}

function DetailBlock({ title, text, warning = false }: { title: string; text: string; warning?: boolean }) {
  return <div className={`rounded-md border px-2.5 py-2 ${warning ? "border-[var(--warning)]/25 bg-[var(--warning-soft)]" : "border-[var(--border-default)] bg-[var(--bg-canvas)]"}`}><div className={`text-[8px] font-semibold uppercase tracking-wide ${warning ? "text-[var(--warning)]" : "text-[var(--text-muted)]"}`}>{title}</div><p className="mt-1 text-[9px] leading-4 text-[var(--text-secondary)]">{text}</p></div>;
}
