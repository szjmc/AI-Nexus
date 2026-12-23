"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { User, Bookmark, StickyNote, KeyRound, Trash2, Plus, ShieldCheck, History, Settings } from "lucide-react";
import { MASTERY_META, formatRelativeDate } from "@/lib/utils";
import { useApp } from "@/components/providers";

interface ProfilePayload {
  user: { id: number; email: string; username: string; displayName: string; roleCode: string; roleName: string; targetRole: string | null; dailyGoalMinutes: number; bio: string | null } | null;
  isDemoPreview: boolean;
  bookmarks: { id: number; title: string; route: string; targetType: string; createdAt: string }[];
  notes: { id: number; title: string; content: string; nodeSlug: string | null; nodeTitle: string | null; updatedAt: string }[];
  modelConfigs: { id: number; name: string; baseUrl: string; modelName: string; maskedKey: string; isDefault: boolean }[];
  masteries: { id: number; slug: string; title: string; domainName: string; level: string; score: number; quizPassed: boolean; labCompleted: boolean; nextReviewAt: string | null }[];
  wrongBook: { id: number; prompt: string; standardAnswer: string; domainSlug: string }[];
  experimentRuns: { id: number; title: string; expName: string; expSlug: string; mode: string; createdAt: string }[];
}

export default function ProfilePage() {
  const { user, setAuthOpen, refreshUser, setAssistantContext, toast } = useApp();
  const [data, setData] = useState<ProfilePayload | null>(null);
  const [loadStatus, setLoadStatus] = useState<"loading" | "loaded" | "error">("loading");
  const [tab, setTab] = useState<"mastery" | "notes" | "bookmarks" | "models" | "runs">("mastery");

  // Note form
  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");

  // Model config form
  const [mcName, setMcName] = useState("自定义 OpenAI 兼容");
  const [mcUrl, setMcUrl] = useState("https://api.openai.com/v1");
  const [mcModel, setMcModel] = useState("gpt-4o-mini");
  const [mcKey, setMcKey] = useState("");

  // Goal form
  const [targetRole, setTargetRole] = useState("AI 应用开发工程师");
  const [dailyGoal, setDailyGoal] = useState(45);

  const load = useCallback(() => {
    fetch("/api/profile", { cache: "no-store" })
      .then(async (r) => {
        const payload = await r.json();
        if (!r.ok) throw new Error(payload.error || "加载个人中心失败");
        return payload as ProfilePayload;
      })
      .then((d) => {
        setData(d);
        setLoadStatus("loaded");
        if (d.user) {
          setTargetRole(d.user.targetRole || "AI 应用开发工程师");
          setDailyGoal(d.user.dailyGoalMinutes || 45);
        }
      })
      .catch(() => {
        setData(null);
        setLoadStatus("error");
      });
  }, []);

  useEffect(() => {
    setAssistantContext({ type: "profile", title: "个人学习中心" });
    load();
  }, [user?.id, setAssistantContext, load]);

  const addNote = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (!noteTitle.trim() || !noteContent.trim()) return;
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_note", title: noteTitle.trim(), content: noteContent.trim() }),
    });
    if (res.ok) { setNoteTitle(""); setNoteContent(""); toast("笔记已保存", "success"); load(); }
  };

  const deleteNote = async (id: number) => {
    await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete_note", id }) });
    toast("笔记已删除", "info");
    load();
  };

  const addModel = async () => {
    if (!user) { setAuthOpen(true); return; }
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save_model_config", name: mcName, baseUrl: mcUrl, modelName: mcModel, apiKey: mcKey, isDefault: true }),
    });
    const d = await res.json();
    if (!res.ok) { toast(d.error || "保存失败", "error"); return; }
    setMcKey("");
    toast("模型配置已 AES-256-GCM 加密保存", "success");
    load();
  };

  const saveGoal = async () => {
    if (!user || !data?.user) { setAuthOpen(true); return; }
    const res = await fetch("/api/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_profile", displayName: data.user.displayName, targetRole, dailyGoalMinutes: dailyGoal, bio: data.user.bio || "" }),
    });
    if (res.ok) { toast("学习目标已更新", "success"); refreshUser(); load(); }
  };

  if (loadStatus === "loading") return <div className="p-12 text-center text-xs text-[var(--text-muted)]" role="status">正在加载个人学习中心...</div>;
  if (loadStatus === "error") {
    return (
      <div className="nx-state-warning mx-auto mt-10 max-w-lg rounded-lg border p-5 text-center text-sm" role="alert">
        <p className="font-semibold">个人学习中心暂时无法连接数据服务。</p>
        <p className="mt-2 text-xs opacity-80">请确认数据库已启动后重试；其他无需数据库的实验室页面仍可继续使用。</p>
        <button type="button" onClick={() => { setLoadStatus("loading"); load(); }} className="mt-4 rounded-md bg-[var(--accent)] px-4 py-2 text-xs font-medium text-white">重新加载</button>
      </div>
    );
  }
  if (!data?.user) return <div className="p-12 text-center text-xs text-[var(--text-muted)]">请登录以查看个人学习中心。</div>;
  const u = data.user;

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-7 lg:px-6 space-y-6">
      <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-[var(--accent)] text-lg font-bold text-white">
            <User className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-[var(--text-primary)]">{u.displayName}</h1>
              <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--accent-text)]">{u.roleName}</span>
              {data.isDemoPreview && <span className="nx-state-warning rounded px-2 py-0.5 text-[10.5px]">演示预览（登录可编辑）</span>}
            </div>
            <p className="text-xs text-[var(--text-muted)]">{u.email} · {u.bio || "持续精进 AI 算法与系统架构"}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link className="rounded border px-3 py-2" href="/projects/runtime">运行环境管理 →</Link>
          {data.isDemoPreview ? (
            <button type="button" onClick={() => setAuthOpen(true)} className="rounded-md bg-[var(--accent)] px-4 py-2 font-medium text-white">登录 / 注册我的账号</button>
          ) : (
            <>
              <select value={targetRole} onChange={(e) => setTargetRole(e.target.value)} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5">
                {["AI 初学者", "AI 应用开发工程师", "RAG 开发工程师", "Agent 开发工程师", "大模型算法工程师", "AI 推理部署工程师", "AI 系统架构师"].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <input type="number" min={15} max={240} value={dailyGoal} onChange={(e) => setDailyGoal(Number(e.target.value))} className="w-20 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono" />
              <span className="text-[var(--text-muted)]">分/天</span>
              <button type="button" onClick={saveGoal} className="rounded bg-[var(--accent)] px-3 py-1.5 font-medium text-white">保存计划</button>
              {(u.roleCode === "admin" || u.roleCode === "editor") && (
                <Link href="/admin" className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5"><Settings className="h-3.5 w-3.5" /> CMS 后台</Link>
              )}
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 text-xs w-fit">
        {[
          { id: "mastery", label: `知识掌握度 (${data.masteries.length})` },
          { id: "notes", label: `学习笔记 (${data.notes.length})` },
          { id: "bookmarks", label: `收藏夹 (${data.bookmarks.length})` },
          { id: "runs", label: `实验记录 (${data.experimentRuns.length})` },
          { id: "models", label: `模型 API 配置 (${data.modelConfigs.length})` },
        ].map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id as typeof tab)} className={`rounded-md px-3 py-1.5 font-medium ${tab === t.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)]"}`}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "mastery" && (
        <div className="overflow-x-auto nx-card text-sm">
          <table className="w-full text-left">
            <thead className="max-md:sr-only whitespace-nowrap border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
              <tr><th className="p-3">知识点</th><th className="p-3">领域</th><th className="p-3">掌握状态</th><th className="p-3">验证依据</th><th className="p-3 text-right">得分</th></tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {data.masteries.map((m) => {
                const mm = MASTERY_META[m.level] ?? MASTERY_META.unlearned;
                return (
                  <tr key={m.id} className="hover:bg-[var(--bg-hover)] max-md:grid max-md:grid-cols-[1fr_auto_auto] max-md:items-center max-md:gap-2 max-md:p-4 max-md:[&>td]:p-0">
                    <td className="p-3 font-medium max-md:col-span-2"><Link href={`/knowledge/${m.slug}`} className="hover:text-[var(--accent-text)]">{m.title}</Link></td>
                    <td className="p-3 max-md:text-xs text-[var(--text-muted)]">{m.domainName}</td>
                    <td className="p-3"><span className={`whitespace-nowrap rounded px-2 py-0.5 text-xs ${mm.bg} ${mm.color}`}>{mm.label}</span></td>
                    <td className="p-3 whitespace-nowrap text-xs text-[var(--text-secondary)]">{m.quizPassed ? "测验✓ " : ""}{m.labCompleted ? "实验✓" : !m.quizPassed ? "自评" : ""}</td>
                    <td className="p-3 max-md:col-start-3 max-md:row-start-1 text-right font-mono font-semibold">{m.score}<span className="md:hidden"> 分</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {tab === "notes" && (
        <div className="grid gap-4 lg:grid-cols-12 text-xs">
          <div className="lg:col-span-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-2.5 h-fit">
            <h2 className="flex items-center gap-1.5 font-bold"><StickyNote className="h-4 w-4 text-[var(--accent)]" /> 新建学习笔记</h2>
            <input value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="笔记标题" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5" />
            <textarea rows={5} value={noteContent} onChange={(e) => setNoteContent(e.target.value)} placeholder="记录公式推导、面试速记或排查复盘..." className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5" />
            <button type="button" onClick={addNote} className="inline-flex w-full items-center justify-center gap-1 rounded bg-[var(--accent)] py-1.5 font-medium text-white"><Plus className="h-3.5 w-3.5" /> 保存笔记</button>
          </div>
          <div className="lg:col-span-8 space-y-3">
            {data.notes.map((n) => (
              <div key={n.id} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{n.title}</span>
                  {!data.isDemoPreview && <button type="button" onClick={() => deleteNote(n.id)} className="nx-text-error hover:opacity-75"><Trash2 className="h-3.5 w-3.5" /></button>}
                </div>
                <p className="whitespace-pre-wrap leading-relaxed text-[var(--text-secondary)]">{n.content}</p>
                <div className="text-[10.5px] text-[var(--text-muted)]">{n.nodeTitle ? `关联：${n.nodeTitle} · ` : ""}{formatRelativeDate(n.updatedAt)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "bookmarks" && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {data.bookmarks.map((b) => (
            <Link key={b.id} href={b.route} className="flex items-center gap-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 hover:border-[var(--accent)]">
              <Bookmark className="h-4 w-4 text-[var(--accent)] shrink-0" />
              <div className="min-w-0">
                <div className="truncate font-semibold">{b.title}</div>
                <div className="text-[10.5px] text-[var(--text-muted)]">{b.targetType} · {formatRelativeDate(b.createdAt)}</div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {tab === "runs" && (
        <div className="space-y-2 text-xs">
          {data.experimentRuns.map((r) => (
            <Link key={r.id} href={`/labs/${r.expSlug}`} className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 hover:border-[var(--accent)]">
              <span className="inline-flex items-center gap-2 font-medium"><History className="h-3.5 w-3.5 text-[var(--accent)]" /> {r.title} <span className="text-[var(--text-muted)]">({r.expName})</span></span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">{formatRelativeDate(r.createdAt)}</span>
            </Link>
          ))}
          {data.experimentRuns.length === 0 && <p className="py-10 text-center text-[var(--text-muted)]">暂无保存的实验运行记录。</p>}
        </div>
      )}

      {tab === "models" && (
        <div className="grid gap-4 lg:grid-cols-12 text-xs">
          <div className="lg:col-span-5 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-2.5">
            <h2 className="flex items-center gap-1.5 font-bold"><KeyRound className="h-4 w-4 text-[var(--accent)]" /> 添加 OpenAI 兼容模型（可选）</h2>
            <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-[var(--success)] shrink-0" /> API Key 仅在服务端以 AES-256-GCM 加密存储，列表仅展示掩码。</p>
            <input value={mcName} onChange={(e) => setMcName(e.target.value)} placeholder="配置名称" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5" />
            <input value={mcUrl} onChange={(e) => setMcUrl(e.target.value)} placeholder="https://api.openai.com/v1" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono" />
            <input value={mcModel} onChange={(e) => setMcModel(e.target.value)} placeholder="模型名（如 gpt-4o-mini / deepseek-chat）" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono" />
            <input type="password" value={mcKey} onChange={(e) => setMcKey(e.target.value)} placeholder="sk-..." className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono" />
            <button type="button" onClick={addModel} className="w-full rounded bg-[var(--accent)] py-1.5 font-medium text-white">加密保存为默认模型</button>
          </div>
          <div className="lg:col-span-7 space-y-2.5">
            {data.modelConfigs.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5">
                <div>
                  <div className="font-bold">{c.name} {c.isDefault && <span className="nx-state-success ml-1 rounded px-1.5 py-0 text-[10px]">默认</span>}</div>
                  <div className="font-mono text-[11px] text-[var(--text-muted)]">{c.modelName} · {c.baseUrl} · Key: {c.maskedKey}</div>
                </div>
                <button type="button" onClick={async () => { await fetch("/api/profile", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete_model_config", id: c.id }) }); load(); }} className="nx-text-error"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            {data.modelConfigs.length === 0 && <p className="py-10 text-center text-[var(--text-muted)]">未配置外部模型时，AI 学习助手将自动使用站内知识库 RAG 检索合成模式。</p>}
          </div>
        </div>
      )}
    </div>
  );
}
