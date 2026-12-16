"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Cpu, Compass, Database, Workflow, Sliders, Zap, BrainCircuit, ArrowRight, History, FlaskConical } from "lucide-react";
import { formatRelativeDate } from "@/lib/utils";
import { useApp } from "@/components/providers";

const LABS = [
  {
    slug: "transformer", href: "/labs/transformer", title: "4.1 Transformer 交互实验室",
    badge: "教学小模型真实矩阵计算", icon: Cpu, color: "text-indigo-600 dark:text-indigo-400",
    summary: "输入中英文文本，单步观察 Token ID → Embedding → RoPE/正弦位置编码 → Q/K/V → Attention 热力图 → Causal Mask → SwiGLU FFN → Logits → Temperature/Top-K/Top-P 采样全过程。",
    features: ["可调 Head=1/2/4", "Causal Mask 开关", "逐 Token 热力图", "截断原因透明标注"],
  },
  {
    slug: "vector", href: "/labs/vector", title: "4.2 Embedding 与向量检索实验室",
    badge: "真实 PCA + HNSW 搜索", icon: Compass, color: "text-sky-600 dark:text-sky-400",
    summary: "输入多段文本并对比 3 种 Embedding 模型配置；使用真实协方差幂迭代 PCA 投影至 2D/3D，动态比较余弦、欧氏距离与点积，并逐步回放 HNSW 多层图贪心检索。",
    features: ["PCA 2D / 3D 可旋转", "3 模型切换对比", "两两相似度矩阵", "HNSW 逐跳轨迹"],
  },
  {
    slug: "rag", href: "/labs/rag", title: "4.3 RAG 全链路实验室",
    badge: "13 阶段 · A/B 并行对比", icon: Database, color: "text-emerald-600 dark:text-emerald-400",
    summary: "上传/编辑文档并配置 12 项核心参数：5 种切片策略、BM25/Dense/Hybrid、RRF/Weighted、Query Rewrite、Reranker、阈值拒答与 Prompt 模板，支持 Config A vs B 并行对比与 RAGAS 评估。",
    features: ["5 种真实切片策略", "13 阶段耗时与分数", "引用溯源校验", "A/B 对比持久化"],
  },
  {
    slug: "workflow", href: "/labs/workflow", title: "4.4 Agent 工作流实验室",
    badge: "17 类节点 · LangGraph 导出", icon: Workflow, color: "text-amber-600 dark:text-amber-400",
    summary: "专业 React Flow 可视化画布，支持 17 类节点拖拽连线、条件路由、并行执行、状态持久化 Checkpoint、Human Approval 人工审批暂停恢复与一键生成 LangGraph Python 代码。",
    features: ["4 套预置企业模板", "人工审批挂起恢复", "JSON 导入导出", "LangGraph 代码生成"],
  },
  {
    slug: "finetune", href: "/labs/finetune", title: "4.5 模型微调实验室",
    badge: "显存精确估算 · 模拟曲线", icon: Sliders, color: "text-violet-600 dark:text-violet-400",
    summary: "支持 Llama 3.1/3.3、Qwen2.5、Gemma 2、Mistral 等 7 款主流模型；实时对比 Full FT / LoRA / QLoRA 可训练参数量、5 项显存构成、W0+(α/r)BA 低秩矩阵热力图与 LLaMA-Factory YAML。",
    features: ["LoRA 矩阵热力图", "Rank/Alpha/Dropout", "5 项显存拆解", "一键生成 YAML"],
  },
  {
    slug: "inference", href: "/labs/inference", title: "4.6 模型推理与部署实验室",
    badge: "KV Cache · PagedAttention", icon: Zap, color: "text-orange-600 dark:text-orange-400",
    summary: "精确计算 KV Cache 显存并对比 MHA/GQA/MQA/MLA 与 BF16/FP8/INT8/INT4；可视化 Continuous Batching 与 PagedAttention 物理块分配，生成 vLLM/SGLang/Docker Compose/Ollama 部署配置。",
    features: ["GPU 显存计算器", "连续批处理对比", "PagedAttention 块表", "TTFT/TPOT/TPS 估算"],
  },
  {
    slug: "ml", href: "/labs/ml", title: "4.7 神经网络与机器学习实验室",
    badge: "浏览器端真实反向传播", icon: BrainCircuit, color: "text-blue-600 dark:text-blue-400",
    summary: "手动配置 MLP 隐藏层数、神经元数、激活函数与 L2 正则化，在 Circle/XOR/Spiral/Gaussian 上执行真实反向传播并绘制决策边界；内置 K-Means 聚类与 SGD/Momentum/AdamW 优化器赛跑。",
    features: ["Canvas 实时决策边界", "Train/Val 过拟合曲线", "K-Means 质心收敛", "3 优化器轨迹赛跑"],
  },
];

export default function LabsHubPage() {
  const { setAssistantContext } = useApp();
  const [runs, setRuns] = useState<{ id: number; title: string; experimentName: string; experimentSlug: string; mode: string; durationMs: number; createdAt: string }[]>([]);

  useEffect(() => {
    setAssistantContext({ type: "labs", title: "AI Nexus 交互式原理实验室" });
    fetch("/api/experiments/runs?limit=8", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { runs: [] }))
      .then((d) => setRuns(d.runs || []))
      .catch(() => {});
  }, [setAssistantContext]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 lg:px-6 space-y-8">
      <div className="border-b border-[var(--border-default)] pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-[11px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5">PRINCIPLE LABORATORIES · 7×</div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">7 大交互式原理实验室</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-3xl">
            禁止使用静态图片冒充交互实验。所有实验室均通过真实数值计算、前端/后端算法引擎或明确标注的教学模拟实现，并支持将运行参数与指标保存至 PostgreSQL。
          </p>
        </div>
        <Link href="/code" className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium hover:border-[var(--accent)]">
          打开在线代码实验室 (IDE) →
        </Link>
      </div>

      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {LABS.map((lab) => {
          const Icon = lab.icon;
          return (
            <Link
              key={lab.slug}
              href={lab.href}
              className="group flex flex-col justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 hover:border-[var(--accent)] hover:bg-[var(--bg-subtle)] transition-all"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className={`rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2 ${lab.color}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-muted)]">
                    {lab.badge}
                  </span>
                </div>
                <h2 className="text-[15px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)]">
                  {lab.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">{lab.summary}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {lab.features.map((f) => (
                    <span key={f} className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)]">
                      {f}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-xs font-medium text-[var(--accent-text)]">
                <span className="font-mono text-[10px] text-[var(--text-muted)]">REAL COMPUTATION</span>
                <span className="inline-flex items-center gap-1">启动实验室 <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
              </div>
            </Link>
          );
        })}
      </div>

      <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <History className="h-4 w-4 text-[var(--accent)]" /> 最近保存的实验运行记录
        </h2>
        {runs.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">
            暂无已保存实验记录。进入任意实验室点击「保存实验记录」即可持久化至数据库并关联掌握度。
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-default)] text-[11px] text-[var(--text-muted)]">
                <tr><th className="py-2 pr-3">实验记录</th><th className="py-2 pr-3">所属实验室</th><th className="py-2 pr-3">模式</th><th className="py-2 pr-3 text-right">耗时</th><th className="py-2 text-right">时间</th></tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {runs.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-medium text-[var(--text-primary)]">{r.title}</td>
                    <td className="py-2 pr-3">
                      <Link href={`/labs/${r.experimentSlug}`} className="text-[var(--accent-text)] hover:underline">{r.experimentName}</Link>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-[var(--text-muted)]">{r.mode}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{r.durationMs}ms</td>
                    <td className="py-2 text-right text-[var(--text-muted)]">{formatRelativeDate(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
