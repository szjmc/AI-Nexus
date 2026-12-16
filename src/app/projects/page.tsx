"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { FolderKanban, Clock, Info, Layers, ArrowRight } from "lucide-react";
import { DIFFICULTY_META } from "@/lib/utils";
import { useApp } from "@/components/providers";

interface ProjectItem {
  id: number; slug: string; code: string; title: string; industry: string;
  difficulty: string; estimatedHours: number; summary: string;
  stackJson: string[]; totalTasks: number; doneTasks: number; progressPct: number;
  specJson: { archLayers?: { layer: string; components: string[] }[]; targetMetrics?: { label: string; value: string; kind: string }[] };
}

export default function ProjectsPage() {
  const { setAssistantContext, user } = useApp();
  const [projects, setProjects] = useState<ProjectItem[]>([]);

  useEffect(() => {
    setAssistantContext({ type: "projects", title: "企业级 AI 项目实战中心" });
    fetch("/api/projects", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setProjects(d.projects || []));
  }, [user?.id, setAssistantContext]);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-8 lg:px-6 space-y-6">
      <div className="border-b border-[var(--border-default)] pb-5">
        <div className="text-[11px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5">ENTERPRISE PROJECTS · 6×</div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">企业级项目实战中心</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)] max-w-3xl">
          拒绝简单 API 调用 Demo。每个项目完整覆盖：业务背景、PRD、分层架构、技术选型依据、业务流程与数据流、ER 模型、API 契约、目录结构、核心代码、部署方案、压测方法、故障排查与分阶段可勾选开发任务。
        </p>
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-[color-mix(in_srgb,var(--warning)_30%,transparent)] bg-[var(--warning-soft)] px-3 py-1.5 text-xs text-[var(--warning)]">
          <Info className="h-3.5 w-3.5 shrink-0" /> 所有指标均明确区分【预期目标】与【教学模拟数据】，非虚构客户线上实测结果。
        </p>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[10.5px] font-semibold tracking-widest uppercase text-[var(--text-muted)]">
              <th className="px-4 py-2.5 w-12">#</th>
              <th className="px-3 py-2.5">项目</th>
              <th className="px-3 py-2.5">技术栈 / 架构 / 业务场景</th>
              <th className="px-3 py-2.5 w-32">实战进度</th>
              <th className="px-3 py-2.5 w-10"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-default)]">
            {projects.map((p, idx) => {
              const dm = DIFFICULTY_META[p.difficulty] ?? DIFFICULTY_META.advanced;
              return (
                <tr key={p.slug} className="group cursor-pointer align-top hover:bg-[var(--bg-subtle)]/50 transition-colors">
                  <td className="px-4 py-4 font-mono text-xs text-[var(--text-muted)]">0{idx + 1}</td>
                  <td className="px-3 py-4">
                    <Link href={`/projects/${p.slug}`} className="text-[14px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] leading-snug">{p.title}</Link>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white dark:bg-slate-200 dark:text-slate-900">{p.code}</span>
                      <span className="text-[11px] text-[var(--text-muted)]">{p.industry}</span>
                      <span className={`rounded border px-1.5 py-0 text-[10.5px] ${dm.bg} ${dm.color}`}>{dm.label}</span>
                      <span className="inline-flex items-center gap-0.5 font-mono text-[10.5px] text-[var(--text-muted)]"><Clock className="h-3 w-3" /> {p.estimatedHours}h</span>
                    </div>
                    <p className="mt-2 text-[11.5px] leading-relaxed text-[var(--text-secondary)] line-clamp-2 max-w-md">{p.summary}</p>
                  </td>
                  <td className="px-3 py-4">
                    <div className="text-[10px] font-semibold tracking-widest uppercase text-[var(--text-muted)] mb-1.5">技术栈 · 分层架构</div>
                    <div className="flex flex-wrap gap-1 max-w-sm">
                      {p.stackJson.slice(0, 5).map((s) => (
                        <span key={s} className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">{s}</span>
                      ))}
                      {p.stackJson.length > 5 && <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">+{p.stackJson.length - 5}</span>}
                    </div>
                  </td>
                  <td className="px-3 py-4">
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--text-secondary)] mb-1.5">
                      <span>{p.doneTasks}/{p.totalTasks}</span>
                      <span>{p.progressPct}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                      <div className="h-full bg-[var(--success)]" style={{ width: `${p.progressPct}%` }} />
                    </div>
                  </td>
                  <td className="px-3 py-4 align-top">
                    <Link href={`/projects/${p.slug}`} aria-label={`打开 ${p.title}`}>
                      <ArrowRight className="h-4 w-4 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors" />
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
        <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
        点击任意项目查看完整 PRD、ER 图、API 契约、目录结构、部署方案与分阶段任务。
      </div>
    </div>
  );
}
