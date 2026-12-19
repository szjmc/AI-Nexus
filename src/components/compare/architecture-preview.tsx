"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Boxes, GitBranch, Layers3, ShieldAlert } from "lucide-react";
import {
  getComparisonDimensionValue,
  getComparisonItemLabel,
  type ComparisonRecord,
} from "@/lib/compare-data";

interface ArchitecturePreviewProps {
  comparison: ComparisonRecord;
}

interface ArchitectureRecipe {
  title: string;
  summary: string;
  components: { itemIndex?: number; title: string; responsibility: string; data: string }[];
  flowNote: string;
  scenario: string;
  tradeoff: string;
  risk: string;
}

function getRecipe(comparison: ComparisonRecord): ArchitectureRecipe | null {
  const candidates = comparison.itemsJson;
  switch (comparison.slug) {
    case "langchain-vs-langgraph-vs-dify":
      return { title: "组件生态 + 状态图编排", summary: "专题数据说明 LangGraph 构建于 langchain-core 之上；以下是可选的组合切片，不代表必须同时采用。", components: [
        { itemIndex: 0, title: "组件与连接器", responsibility: "复用模型、Loader、Splitter、Tool 等标准化组件。", data: "候选输入 / 工具定义" },
        { itemIndex: 1, title: "状态图运行时", responsibility: "维护 State、节点跳转、检查点与可恢复流程。", data: "组件调用结果 / 状态" },
      ], flowNote: "输入 → 组件/工具 → 有状态编排 → 输出", scenario: "需要复用连接器，同时包含分支、循环或人工介入的核心应用。", tradeoff: "可兼顾生态复用与流程控制；需要同时管理组件依赖和图状态。", risk: "检查两者当前版本/API 兼容、Checkpoint 存储与敏感 State 的权限/保留策略。" };
    case "function-calling-vs-mcp":
      return { title: "模型工具意图 + MCP 连接层", summary: "两者处于上下游不同层次，可组合；MCP 不代替模型的工具选择接口。", components: [
        { itemIndex: 0, title: "Tool Calling / Host", responsibility: "模型返回结构化工具意图，Host 校验参数并决定是否执行。", data: "用户请求 → 工具名与参数" },
        { itemIndex: 1, title: "MCP Client / Server", responsibility: "发现并调用标准化的外部 Tools、Resources 或 Prompts。", data: "已授权请求 → 工具结果" },
      ], flowNote: "请求 → 模型工具意图 → Host 鉴权/校验 → MCP Client/Server → 结果", scenario: "一个 Agent Host 需要复用多个团队或工具宿主中的外部系统连接器。", tradeoff: "减少重复接入胶水；增加 Server、传输、安全策略和版本治理。", risk: "MCP 发现能力本身不是授权；实施最小权限、人工确认、输入输出校验和审计。" };
    case "skills-vs-tools":
      return { title: "Skill SOP + 可治理的 Tool 接口", summary: "专题备注明确建议：Tools/MCP 提供手脚，Skills 提供 SOP 与渐进式披露。", components: [
        { itemIndex: 1, title: "Agent Skill / SOP", responsibility: "说明何时调用、执行顺序、检查清单和模板。", data: "任务上下文 / 方法步骤" },
        { itemIndex: 0, title: "Tool / MCP", responsibility: "执行有 Schema、鉴权、超时和审计的确定性动作。", data: "经校验参数 → 工具结果" },
      ], flowNote: "用户任务 → 按 SOP 规划 → 经授权调用 Tool → 校验结果 → 汇总", scenario: "排障、审查或财报等有固定方法且需要查询/写入外部系统的任务。", tradeoff: "流程知识可版本化，而执行接口保持强校验；需要同步治理 Skill 与 Tool 版本。", risk: "不能把 Markdown 指引当成执行授权；副作用必须由 Tool 服务端做权限和参数校验。" };
    case "rag-vs-finetuning":
      return { title: "动态知识检索 + 稳定行为适配", summary: "根据专题记录的定位，可把动态事实留在检索层，把稳定风格/格式需求交由经过评估的微调或 Prompt。", components: [
        { itemIndex: 1, title: "行为/格式适配", responsibility: "通过 SFT/LoRA 试验稳定语气、格式或任务行为。", data: "高质量训练样本 / 回归集" },
        { itemIndex: 0, title: "RAG 知识层", responsibility: "检索实时、可溯源且受权限约束的文档片段。", data: "版本化文档 / 权限过滤 / 引用证据" },
      ], flowNote: "输入 → 召回可访问证据 → 按已评估行为生成 → 带引用响应", scenario: "同时存在变化中的业务事实和稳定的输出格式/语气要求。", tradeoff: "保留事实可更新性并复用轻量适配；评测、索引与训练流水线都需要维护。", risk: "微调不会自动保证格式或事实正确；实际收益、遗忘和访问控制要通过独立验证集评测。" };
    case "dense-vs-sparse-retrieval":
      return { title: "Dense + Sparse 双路召回", summary: "专题矩阵列出两类互补召回特征；融合方法及权重应由自有评测集验证。", components: [
        { itemIndex: 0, title: "Dense 语义召回", responsibility: "匹配同义改写、自然语言和一定跨语言语义。", data: "Query / 本地或生产 Embedding" },
        { itemIndex: 1, title: "Sparse 词法召回", responsibility: "捕获编号、报错码和精确词项。", data: "Query terms / 倒排或稀疏权重" },
      ], flowNote: "Query → Dense 与 Sparse 分路召回 → 融合/去重 → 重排 → 证据上下文", scenario: "企业知识库同时含自然语言描述与内部编号、产品型号或错误码。", tradeoff: "降低单一路径漏召回；需要额外索引、融合调参和双路评估。", risk: "本页本地检索引擎不是线上 Embedding 服务；融合分数未校准，不能视为召回质量基准。" };
    default:
      return null;
  }
}

function valueFor(item: ComparisonRecord["itemsJson"][number], comparison: ComparisonRecord, pattern: RegExp, fallback: string): string {
  const dimension = comparison.dimensionsJson.find((entry) => pattern.test(entry.label));
  return dimension ? getComparisonDimensionValue(item, dimension) || fallback : fallback;
}

export function ArchitecturePreview({ comparison }: ArchitecturePreviewProps) {
  const recipe = useMemo(() => getRecipe(comparison), [comparison]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [showCombination, setShowCombination] = useState(Boolean(recipe));
  const activeItem = comparison.itemsJson[Math.min(selectedIndex, comparison.itemsJson.length - 1)];
  const activeName = getComparisonItemLabel(activeItem, selectedIndex);
  const position = valueFor(activeItem, comparison, /定位|类型|架构/, "当前专题尚未提供单独的定位字段。");
  const principle = valueFor(activeItem, comparison, /原理/, "当前专题没有独立原理字段；请查看下方知识条目。");
  const suitable = valueFor(activeItem, comparison, /适用|场景/, "当前专题没有单独的场景字段。");
  const unsuitable = valueFor(activeItem, comparison, /不适用|限制/, "当前专题没有单独的不适用场景字段。");
  const complexity = valueFor(activeItem, comparison, /开发成本|运维|维护/, "当前专题没有结构化复杂度数据。");
  const benefit = valueFor(activeItem, comparison, /性能|优势|核心优势/, "当前专题未提供单独的性能/优势字段；不在此补造 Benchmark。");
  const version = valueFor(activeItem, comparison, /版本|许可/, "当前专题未提供独立版本字段。");

  return (
    <section id="architecture-preview" className="mt-9 scroll-mt-28" aria-labelledby="architecture-heading">
      <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-1 text-[9px] font-semibold uppercase tracking-[0.15em] text-[var(--accent-text)]">05 / ARCHITECTURE COMPOSER</div>
            <h2 id="architecture-heading" className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"><Layers3 className="h-4 w-4" />专题架构组合预览</h2>
            <p className="mt-1 max-w-4xl text-[11px] leading-5 text-[var(--text-secondary)]">只把专题中明确说明可协同的层组合成数据流；其他专题展示独立候选路径，切换候选即可查看原始定位、场景、成本与风险，不推断隐含依赖。</p>
          </div>
          <Link href="/labs/workflow" className="inline-flex min-h-9 items-center gap-2 rounded-md border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 text-[10px] font-semibold text-[var(--accent-text)] hover:border-[var(--accent)]">
            打开完整架构工作台 <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {comparison.itemsJson.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {comparison.itemsJson.map((item, index) => (
              <button key={getComparisonItemLabel(item, index)} type="button" onClick={() => { setSelectedIndex(index); setShowCombination(false); }} aria-pressed={selectedIndex === index && !showCombination} className={`rounded-md border px-3 py-2 text-[10px] font-medium transition-colors ${selectedIndex === index && !showCombination ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]" : "border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--accent)]"}`}>
                <span className="mr-1.5 font-mono text-[9px]">{String(index + 1).padStart(2, "0")}</span>{getComparisonItemLabel(item, index)}
              </button>
            ))}
            {recipe && <button type="button" onClick={() => setShowCombination(true)} className={`rounded-md border px-3 py-2 text-[10px] font-semibold transition-colors ${showCombination ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]" : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--accent)]"}`}><Boxes className="mr-1.5 inline h-3.5 w-3.5" />已说明的组合视图</button>}
          </div>
        )}

        {recipe && showCombination ? (
          <>
            <div className="mt-4 rounded-lg border border-[var(--accent)]/25 bg-[var(--accent-soft)] px-3.5 py-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]"><GitBranch className="h-4 w-4 text-[var(--accent-text)]" />{recipe.title}</div>
              <p className="mt-1 text-[10px] leading-5 text-[var(--text-secondary)]">{recipe.summary}</p>
            </div>
            <div className="mt-4 grid gap-2 md:grid-cols-[minmax(0,1fr)_32px_minmax(0,1fr)]">
              {recipe.components.map((component, index) => {
                const item = typeof component.itemIndex === "number" ? comparison.itemsJson[component.itemIndex] : undefined;
                return (
                  <div key={`${component.title}-${index}`} className="min-w-0 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
                    <div className="mb-2 flex items-center justify-between gap-2"><span className="text-[9px] font-semibold uppercase tracking-wide text-[var(--accent-text)]">COMPONENT {String(index + 1).padStart(2, "0")}</span>{item && <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-[9px] text-[var(--text-muted)]">{getComparisonItemLabel(item, component.itemIndex!)}</span>}</div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">{component.title}</h3>
                    <p className="mt-1.5 text-[10px] leading-5 text-[var(--text-secondary)]">{component.responsibility}</p>
                    <div className="mt-3 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2 text-[9px] leading-5 text-[var(--text-muted)]"><span className="font-semibold text-[var(--text-primary)]">携带的数据：</span>{component.data}</div>
                    {item && <p className="mt-2 line-clamp-3 text-[9px] leading-4 text-[var(--text-muted)]">原始原理：{valueFor(item, comparison, /原理/, "未单独提供。")}</p>}
                  </div>
                );
              })}
              <div className="hidden items-center justify-center text-[var(--accent-text)] md:flex"><ArrowRight className="h-5 w-5" /></div>
            </div>
            <div className="mt-3 rounded-md border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 py-2.5 text-[10px] font-medium text-[var(--text-primary)]"><span className="text-[var(--text-muted)]">DATA FLOW / </span>{recipe.flowNote}</div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              <FactPanel title="适用场景" text={recipe.scenario} />
              <FactPanel title="组合权衡" text={recipe.tradeoff} />
              <FactPanel title="复杂度" text={recipe.components.map((component) => component.responsibility).join(" ")} />
              <FactPanel title="风险 / 边界" text={recipe.risk} warning />
            </div>
          </>
        ) : (
          <>
            <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
              <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
                <div className="mb-2 text-[9px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">CANDIDATE ARCHITECTURE / {String(selectedIndex + 1).padStart(2, "0")}</div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2 text-[10px] text-[var(--text-secondary)]">Input</span><ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span className="max-w-full rounded border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--accent-text)]">{activeName}</span><ArrowRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2 text-[10px] text-[var(--text-secondary)]">Output</span>
                </div>
                <div className="mt-3 rounded border-l-2 border-[var(--accent)]/60 bg-[var(--bg-surface)] px-3 py-2.5 text-[10px] leading-5 text-[var(--text-secondary)]"><span className="font-semibold text-[var(--text-primary)]">职责 / 定位：</span>{position}</div>
                <div className="mt-2 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 text-[10px] leading-5 text-[var(--text-secondary)]"><span className="font-semibold text-[var(--text-primary)]">原理：</span>{principle}</div>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <FactPanel title="典型场景" text={suitable} />
                <FactPanel title="优势 / 能力记录" text={benefit} />
                <FactPanel title="限制 / 不适用" text={unsuitable} warning />
                <FactPanel title="开发与运维复杂度" text={complexity} />
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5 text-[9px] text-[var(--text-secondary)]"><span className="font-semibold text-[var(--text-primary)]">版本 / 许可：</span>{version}<span className="ml-auto inline-flex items-center gap-1 text-[var(--text-muted)]"><ArrowDown className="h-3 w-3" />选择其他候选查看独立架构路径</span></div>
          </>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-[9px] leading-5 text-[var(--text-muted)]">
          <span>架构角色与限制摘自本专题记录；缺失字段会明确提示，不展示推测的吞吐、成本或兼容性结论。</span>
          {activeItem && <span>当前候选：{activeName}</span>}
        </div>
      </div>
    </section>
  );
}

function FactPanel({ title, text, warning = false }: { title: string; text: string; warning?: boolean }) {
  return <article className={`rounded-md border px-3 py-2.5 ${warning ? "border-[var(--warning)]/25 bg-[var(--warning-soft)]" : "border-[var(--border-default)] bg-[var(--bg-surface)]"}`}>
    <h3 className={`text-[9px] font-semibold uppercase tracking-wide ${warning ? "text-[var(--warning)]" : "text-[var(--text-muted)]"}`}>{warning && <ShieldAlert className="mr-1 inline h-3 w-3" />}{title}</h3>
    <p className="mt-1.5 text-[10px] leading-5 text-[var(--text-secondary)]">{text}</p>
  </article>;
}
