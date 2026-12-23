"use client";

import Link from "next/link";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Activity, BookOpen, FlaskConical, Settings, Download, Upload, Trash2, ArrowRight } from "lucide-react";
import { emptyJournal, summarize, type LearningJournal } from "@/lib/learning/model";
import { clearJournal, importJournal, readJournal, subscribeJournal } from "@/lib/learning/store";

type View = "overview" | "experiments" | "data";
const navigation: { id: View; label: string }[] = [{ id: "overview", label: "学习总览" }, { id: "experiments", label: "实验记录" }, { id: "data", label: "本地数据" }];
const panel = "rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]";
const button = "inline-flex items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs hover:border-[var(--accent)]";

export default function LearningWorkbench() {
  const [view, setView] = useState<View>("overview");
  const [journal, setJournal] = useState<LearningJournal>(emptyJournal);
  const [status, setStatus] = useState("正在读取本地数据…");
  const fileRef = useRef<HTMLInputElement>(null);
  const refresh = useCallback(async () => {
    try { setJournal(await readJournal()); setStatus(""); }
    catch { setStatus("无法读取本地存储，请检查浏览器存储权限。请勿清除浏览器数据。"); }
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    const unsubscribe = subscribeJournal(() => void refresh());
    return () => { window.clearTimeout(timer); unsubscribe(); };
  }, [refresh]);
  const metrics = summarize(journal);
  const experiments = journal.events.filter(e => e.event_type === "experiment.completed").slice().reverse();
  const download = async () => {
    try {
      const latest = await readJournal();
      const url = URL.createObjectURL(new Blob([JSON.stringify(latest, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = "ai-nexus-learning-events.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setStatus("导出失败，请检查浏览器存储权限。"); }
  };
  const upload = async (file?: File) => {
    if (!file) return;
    try {
      await importJournal(JSON.parse(await file.text())); setStatus("导入成功，重复事件已去重。");
    } catch (error) { setStatus(`导入失败：${error instanceof Error ? error.message : "文件无效"}`); }
    if (fileRef.current) fileRef.current.value = "";
  };
  const clear = async () => {
    if (!window.confirm("确定清空本机学习事件？此操作不可撤销，请先导出备份。原个人中心的服务器数据不会被删除。")) return;
    try { await clearJournal(); setStatus("本机学习事件已清空。"); } catch { setStatus("清空失败，请检查浏览器存储权限。"); }
  };
  return <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-default)] pb-5">
      <div><p className="mb-1 text-xs font-semibold tracking-widest text-[var(--accent-text)]">LEARNING WORKSPACE</p><h1 className="text-2xl font-semibold">学习中心</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">本地优先的个人学习工作台 · 早期版本</p></div>
      <Link href="/profile/settings" className={button}><Settings size={15} /> 原个人中心与设置</Link>
    </div>
    <div className="grid gap-5 lg:grid-cols-[190px_minmax(0,1fr)]">
      <nav aria-label="学习中心导航" className="flex gap-1 overflow-x-auto lg:flex-col">
        {navigation.map(item => <button key={item.id} type="button" aria-current={view === item.id ? "page" : undefined} onClick={() => setView(item.id)} className={`whitespace-nowrap rounded-md px-3 py-2.5 text-left text-sm ${view === item.id ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}>{item.label}</button>)}
        <Link href="/paths" className="whitespace-nowrap rounded-md px-3 py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]">学习路线 ↗</Link>
        <Link href="/interview" className="whitespace-nowrap rounded-md px-3 py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]">面试训练 ↗</Link>
      </nav>
      <section className="min-w-0 space-y-5">
        {status && <p role="status" className="rounded-md border border-[var(--border-default)] px-3 py-2 text-sm text-[var(--text-secondary)]">{status}</p>}
        {view === "overview" && <>
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">学习总览</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">只展示已记录的本机学习活动，不推断掌握程度。</p></div><Link href="/labs/rag" className={button}>前往 RAG 实验室 <ArrowRight size={14} /></Link></div>
          <div className="grid gap-3 sm:grid-cols-3">{[{ label: "本机学习事件", value: metrics.events, icon: Activity }, { label: "已记录实验", value: metrics.experiments, icon: FlaskConical }, { label: "学习会话时长", value: `${Math.floor(metrics.studyMilliseconds / 60000)} 分钟`, icon: BookOpen }].map(({ label, value, icon: Icon }) => <div key={label} className={`${panel} p-4`}><div className="flex items-center gap-2 text-xs text-[var(--text-muted)]"><Icon size={15} />{label}</div><p className="mt-3 text-2xl font-semibold">{value}</p></div>)}</div>
          <div className={`${panel} p-5`}><h3 className="font-semibold">下一步</h3><p className="mt-2 text-sm text-[var(--text-secondary)]">在 RAG 实验室点击“重新执行”后，实际输入、参数与结果会保存在本机。实验运行不等于能力验证，也不会自动计算学习时长。</p><div className="mt-4 flex flex-wrap gap-2"><Link href="/labs/rag" className={button}>开始实验</Link><Link href="/profile/settings" className={button}>查看原有笔记、收藏与设置</Link></div></div>
          <div className={`${panel} p-5`}><h3 className="font-semibold">最近实验</h3>{experiments.length ? <ul className="mt-3 divide-y divide-[var(--border-default)]">{experiments.slice(0, 5).map(e => <li key={e.event_id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{e.resource_id} · {e.verification === "local_computation" ? "本地计算" : e.verification}</span><time className="text-xs text-[var(--text-muted)]">{new Date(e.timestamp).toLocaleString()}</time></li>)}</ul> : <p className="mt-3 text-sm text-[var(--text-muted)]">尚无本机实验记录。新用户不会自动生成示例成绩。</p>}</div>
        </>}
        {view === "experiments" && <><div><h2 className="text-lg font-semibold">实验记录</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">当前仅接入 RAG 实验室的“重新执行”；记录是本地计算，不是可信审计证明。</p></div>{experiments.length ? experiments.map(e => <details key={e.event_id} className={`${panel} p-4`}><summary className="cursor-pointer text-sm font-medium">RAG 实验 · {new Date(e.timestamp).toLocaleString()} · 本地计算</summary><div className="mt-3 space-y-2 text-xs text-[var(--text-secondary)]"><p>知识点：{e.knowledge_ids.join("、") || "未关联"} · 耗时：{e.duration === null ? "未记录" : `${Math.round(e.duration)} ms`}</p><p>问题：{String(e.result.query ?? "")}</p><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all rounded bg-[var(--bg-canvas)] p-3">{JSON.stringify(e.result, null, 2)}</pre></div></details>) : <div className={`${panel} p-8 text-center text-sm text-[var(--text-muted)]`}>暂无实验记录。<Link className="ml-2 text-[var(--accent-text)]" href="/labs/rag">去执行实验 →</Link></div>}</>}
        {view === "data" && <div className={`${panel} p-5`}><h2 className="text-lg font-semibold">本地数据与备份</h2><p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">数据保存在当前浏览器的 IndexedDB，与账号同步尚未接入；同一浏览器的使用者共用该本地事件库。备份包含实验输入和结果，请妥善保管，勿上传敏感资料。清除浏览器站点数据会删除本地记录。</p><div className="mt-5 flex flex-wrap gap-2"><button type="button" className={button} onClick={() => void download()}><Download size={15} />导出 JSON</button><button type="button" className={button} onClick={() => fileRef.current?.click()}><Upload size={15} />导入并合并</button><input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={e => void upload(e.target.files?.[0])} /><button type="button" className={button} onClick={() => void clear()}><Trash2 size={15} />清空本机事件</button></div></div>}
      </section>
    </div>
  </div>;
}
