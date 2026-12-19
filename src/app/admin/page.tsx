"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Shield, Plus, Edit3, RotateCcw, AlertTriangle, CheckCircle2, FileText, History } from "lucide-react";
import { useApp } from "@/components/providers";
import { formatRelativeDate } from "@/lib/utils";

interface CmsNode {
  id: number; slug: string; title: string; enTitle: string; summary: string;
  difficulty: string; status: string; isOutdated: boolean; techVersion: string;
  currentVersion: number; domainName: string; updatedAt: string;
}
interface Domain { id: number; slug: string; name: string; }
interface Topic { id: number; domainId: number; name: string; }
interface AuditLog { id: number; action: string; resourceType: string; resourceId: string; actorName: string | null; createdAt: string; }

export default function AdminCmsPage() {
  const { user, setAuthOpen, toast } = useApp();
  const [tab, setTab] = useState<"nodes" | "create" | "audit">("nodes");
  const [nodes, setNodes] = useState<CmsNode[]>([]);
  const [domains, setDomains] = useState<Domain[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [chunkCount, setChunkCount] = useState(0);
  const [filterQ, setFilterQ] = useState("");

  // Create form
  const [title, setTitle] = useState("");
  const [enTitle, setEnTitle] = useState("");
  const [domainId, setDomainId] = useState(0);
  const [topicId, setTopicId] = useState(0);
  const [summary, setSummary] = useState("");
  const [difficulty, setDifficulty] = useState("intermediate");
  const [status, setStatus] = useState("draft");
  const [markdownBody, setMarkdownBody] = useState("");

  // Edit modal
  const [editing, setEditing] = useState<{ slug: string; title: string; summary: string; status: string; isOutdated: boolean; techVersion: string; markdownBody: string; versions: { versionNumber: number; changeSummary: string; createdAt: string }[] } | null>(null);
  const [changeSummary, setChangeSummary] = useState("修订内容与版本适配");

  const isAllowed = user && (user.roleCode === "admin" || user.roleCode === "editor");

  const loadAll = useCallback(async () => {
    if (!isAllowed) return;
    const [kRes, aRes] = await Promise.all([
      fetch("/api/knowledge?all=1", { cache: "no-store" }),
      fetch("/api/admin/audit", { cache: "no-store" }),
    ]);
    if (kRes.ok) {
      const kd = await kRes.json();
      setNodes(kd.nodes || []);
      setDomains(kd.domains || []);
      setTopics(kd.topics || []);
      if (kd.domains?.[0] && !domainId) {
        setDomainId(kd.domains[0].id);
        const firstT = (kd.topics || []).find((t: Topic) => t.domainId === kd.domains[0].id);
        if (firstT) setTopicId(firstT.id);
      }
    }
    if (aRes.ok) {
      const ad = await aRes.json();
      setLogs(ad.logs || []);
      setChunkCount(ad.chunkCount || 0);
    }
  }, [isAllowed, domainId]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadAll(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAll]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/knowledge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domainId, topicId, title, enTitle, summary, difficulty, status, markdownBody }),
    });
    const d = await res.json();
    if (!res.ok) { toast(d.error || "创建失败", "error"); return; }
    toast(`知识点「${d.node.title}」已创建并建立 RAG 索引`, "success");
    setTitle(""); setEnTitle(""); setSummary(""); setMarkdownBody("");
    setTab("nodes");
    loadAll();
  };

  const openEditor = async (slug: string) => {
    const res = await fetch(`/api/knowledge/${encodeURIComponent(slug)}`, { cache: "no-store" });
    if (!res.ok) return;
    const d = await res.json();
    setEditing({
      slug: d.node.slug,
      title: d.node.title,
      summary: d.node.summary,
      status: d.node.status,
      isOutdated: d.node.isOutdated,
      techVersion: d.node.techVersion,
      markdownBody: d.node.markdownBody || "",
      versions: d.versions || [],
    });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const res = await fetch(`/api/knowledge/${encodeURIComponent(editing.slug)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: editing.title,
        summary: editing.summary,
        status: editing.status,
        isOutdated: editing.isOutdated,
        techVersion: editing.techVersion,
        markdownBody: editing.markdownBody,
        changeSummary,
      }),
    });
    if (!res.ok) { toast("保存失败", "error"); return; }
    toast("已保存新版本并增量重建向量索引", "success");
    setEditing(null);
    loadAll();
  };

  const rollback = async (slug: string, versionNumber: number) => {
    const res = await fetch(`/api/knowledge/${encodeURIComponent(slug)}/rollback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ versionNumber }),
    });
    if (res.ok) {
      toast(`已回滚至 v${versionNumber}`, "success");
      setEditing(null);
      loadAll();
    }
  };

  if (!isAllowed) {
    return (
      <div className="mx-auto max-w-lg py-24 px-4 text-center space-y-4">
        <Shield className="mx-auto h-10 w-10 text-[var(--warning)]" />
        <h1 className="text-xl font-bold">知识内容管理后台 (CMS)</h1>
        <p className="text-xs text-[var(--text-secondary)]">
          该页面受 RBAC 权限保护，仅限管理员（admin）或知识编辑（editor）访问。可点击下方使用预置管理员账号 <code className="font-mono">admin@ainexus.dev</code> 一键登录体验。
        </p>
        <button type="button" onClick={() => setAuthOpen(true)} className="rounded-md bg-[var(--accent)] px-5 py-2 text-xs font-medium text-white">
          管理员登录
        </button>
      </div>
    );
  }

  const domainTopics = topics.filter((t) => t.domainId === domainId);
  const filteredNodes = nodes.filter((n) => !filterQ.trim() || `${n.title} ${n.slug} ${n.domainName}`.toLowerCase().includes(filterQ.trim().toLowerCase()));

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase">KNOWLEDGE ADMIN · CMS</div>
          <h1 className="text-xl font-bold text-[var(--text-primary)]">知识内容管理与版本更新后台 (CMS)</h1>
          <p className="text-xs text-[var(--text-muted)]">支持草稿/审核/发布工作流、版本历史回滚、过时标记与增量 RAG 切片索引重建</p>
        </div>
        <div className="flex items-center gap-3 font-mono text-xs">
          <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5">总知识点: {nodes.length}</span>
          <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5">RAG 索引切片: {chunkCount}</span>
        </div>
      </div>

      <div className="flex gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 text-xs w-fit">
        <button type="button" aria-pressed={tab === "nodes"} onClick={() => setTab("nodes")} className={`rounded px-3 py-1.5 font-medium ${tab === "nodes" ? "bg-[var(--accent)] text-white" : ""}`}><FileText className="inline h-3.5 w-3.5 mr-1" />知识点管理</button>
        <button type="button" aria-pressed={tab === "create"} onClick={() => setTab("create")} className={`rounded px-3 py-1.5 font-medium ${tab === "create" ? "bg-[var(--accent)] text-white" : ""}`}><Plus className="inline h-3.5 w-3.5 mr-1" />新增知识点</button>
        <button type="button" aria-pressed={tab === "audit"} onClick={() => setTab("audit")} className={`rounded px-3 py-1.5 font-medium ${tab === "audit" ? "bg-[var(--accent)] text-white" : ""}`}><History className="inline h-3.5 w-3.5 mr-1" />审计日志 ({logs.length})</button>
      </div>

      {tab === "nodes" && (
        <div className="space-y-3 text-xs">
          <input aria-label="搜索知识点标题、slug 或领域" value={filterQ} onChange={(e) => setFilterQ(e.target.value)} placeholder="搜索标题 / slug / 领域..." className="w-full max-w-sm rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5" />
          <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)]">
            <table className="w-full text-left">
              <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] text-[var(--text-muted)]">
                <tr><th className="p-2.5">标题</th><th className="p-2.5">领域</th><th className="p-2.5">状态</th><th className="p-2.5">版本</th><th className="p-2.5">更新</th><th className="p-2.5 text-right">操作</th></tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {filteredNodes.map((n) => (
                  <tr key={n.slug} className="hover:bg-[var(--bg-surface)]/50">
                    <td className="p-2.5 font-medium">
                      <Link href={`/knowledge/${n.slug}`} className="hover:text-[var(--accent-text)]">{n.title}</Link>
                      {n.isOutdated && <span className="nx-state-warning ml-1.5 inline-flex items-center gap-0.5 rounded px-1 text-[10px]"><AlertTriangle className="h-2.5 w-2.5" /> 待复核</span>}
                    </td>
                    <td className="p-2.5 text-[var(--text-muted)]">{n.domainName}</td>
                    <td className="p-2.5">
                      <span className={`inline-flex items-center gap-1 rounded border border-transparent px-1.5 py-0.5 text-[10.5px] ${n.status === "published" ? "nx-state-success" : "bg-[var(--surface-inset)] text-[var(--text-muted)]"}`}>
                        {n.status === "published" && <CheckCircle2 className="h-3 w-3" />} {n.status}
                      </span>
                    </td>
                    <td className="p-2.5 font-mono">v{n.currentVersion} · {n.techVersion}</td>
                    <td className="p-2.5 text-[var(--text-muted)]">{formatRelativeDate(n.updatedAt)}</td>
                    <td className="p-2.5 text-right">
                      <button type="button" onClick={() => openEditor(n.slug)} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2 py-1 hover:border-[var(--accent)]">
                        <Edit3 className="h-3 w-3" /> 编辑/版本
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "create" && (
        <form onSubmit={handleCreate} className="max-w-2xl rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 space-y-3 text-xs">
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className="mb-1 block font-medium">中文标题 *</label><input required value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5" /></div>
            <div><label className="mb-1 block font-medium">英文术语</label><input value={enTitle} onChange={(e) => setEnTitle(e.target.value)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5" /></div>
            <div>
              <label className="mb-1 block font-medium">所属领域</label>
              <select value={domainId} onChange={(e) => { const id = Number(e.target.value); setDomainId(id); const ft = topics.find((t) => t.domainId === id); if (ft) setTopicId(ft.id); }} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                {domains.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">所属主题</label>
              <select value={topicId} onChange={(e) => setTopicId(Number(e.target.value))} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                {domainTopics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">难度</label>
              <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="beginner">入门</option><option value="intermediate">进阶</option><option value="advanced">高级</option><option value="expert">专家</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-medium">发布状态</label>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="draft">草稿 (draft)</option><option value="review">待审核 (review)</option><option value="published">立即发布 (published)</option>
              </select>
            </div>
          </div>
          <div><label className="mb-1 block font-medium">核心摘要 *</label><textarea required rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5" /></div>
          <div><label className="mb-1 block font-medium">Markdown 正文补充</label><textarea rows={5} value={markdownBody} onChange={(e) => setMarkdownBody(e.target.value)} placeholder="支持 Markdown 与 LaTeX 公式 $$...$$" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 font-mono" /></div>
          <button type="submit" className="rounded bg-[var(--accent)] px-5 py-2 font-medium text-white">创建并建立 RAG 索引</button>
        </form>
      )}

      {tab === "audit" && (
        <div className="overflow-x-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] text-xs">
          <table className="w-full text-left font-mono">
            <thead className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] text-[11px] font-sans text-[var(--text-muted)]">
              <tr><th className="p-2.5">时间</th><th className="p-2.5">操作人</th><th className="p-2.5">动作</th><th className="p-2.5">资源</th></tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="p-2.5 text-[var(--text-muted)]">{formatRelativeDate(l.createdAt)}</td>
                  <td className="p-2.5 font-sans">{l.actorName || "system"}</td>
                  <td className="p-2.5 text-[var(--accent-text)]">{l.action}</td>
                  <td className="p-2.5">{l.resourceType}:{l.resourceId}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Edit & Version Rollback Modal */}
      {editing && (
        <div className="nx-backdrop fixed inset-0 z-[80] flex items-center justify-center p-4" onClick={() => setEditing(null)}>
          <div role="dialog" aria-modal="true" aria-label={`编辑知识点 ${editing.slug}`} className="nx-overlay w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 shadow-md space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
            <h2 className="text-base font-bold">编辑知识点：{editing.slug}</h2>
            <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-semibold" />
            <div className="grid grid-cols-3 gap-2">
              <select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5">
                <option value="draft">draft</option><option value="review">review</option><option value="published">published</option><option value="archived">archived</option>
              </select>
              <input value={editing.techVersion} onChange={(e) => setEditing({ ...editing, techVersion: e.target.value })} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono" />
              <label className="flex items-center gap-1.5 px-2"><input type="checkbox" checked={editing.isOutdated} onChange={(e) => setEditing({ ...editing, isOutdated: e.target.checked })} /> 标记待复核</label>
            </div>
            <textarea rows={2} value={editing.summary} onChange={(e) => setEditing({ ...editing, summary: e.target.value })} className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2" />
            <textarea rows={4} value={editing.markdownBody} onChange={(e) => setEditing({ ...editing, markdownBody: e.target.value })} placeholder="补充 Markdown 修订说明" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 font-mono" />
            <input value={changeSummary} onChange={(e) => setChangeSummary(e.target.value)} placeholder="本次变更摘要" className="w-full rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5" />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded border border-[var(--border-default)] px-3 py-1.5">取消</button>
              <button type="button" onClick={saveEdit} className="rounded bg-[var(--accent)] px-4 py-1.5 font-medium text-white">保存新版本并重建索引</button>
            </div>

            <div className="border-t border-[var(--border-default)] pt-3">
              <h3 className="font-semibold mb-2">版本历史与一键回滚</h3>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {editing.versions.map((v) => (
                  <div key={v.versionNumber} className="flex items-center justify-between rounded bg-[var(--bg-surface)] px-2.5 py-1.5">
                    <span><strong className="font-mono">v{v.versionNumber}</strong> · {v.changeSummary} <span className="text-[var(--text-muted)]">({formatRelativeDate(v.createdAt)})</span></span>
                    <button type="button" onClick={() => rollback(editing.slug, v.versionNumber)} className="inline-flex items-center gap-1 text-[var(--accent-text)] hover:underline"><RotateCcw className="h-3 w-3" /> 回滚</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
