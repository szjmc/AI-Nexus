"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, BookOpen, CheckCircle2, History, Search } from "lucide-react";
import { z } from "zod";
import { useApp } from "@/components/providers";
import { emptyJournal, type LearningJournal } from "@/lib/learning/model";
import { readJournal, recordEvent, subscribeJournal } from "@/lib/learning/store";
import { evaluate, makeInterviewEvent, questionSchema, sessionsFromJournal, type Question } from "@/lib/interview/training";
import { vault } from "@/runtime/storage";

const field = "rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm";
const button = "inline-flex items-center justify-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm hover:border-[var(--accent)] disabled:opacity-50";
const panel = "rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)]";
type View = "bank" | "training" | "history";

function InterviewInner() {
  const searchParams = useSearchParams();
  const { user, setAssistantContext } = useApp();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [journal, setJournal] = useState<LearningJournal>(emptyJournal);
  const [view, setView] = useState<View>((searchParams.get("view") as View) || "bank");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [domain, setDomain] = useState(searchParams.get("domain") ?? "");
  const [kind, setKind] = useState(searchParams.get("kind") ?? "");
  const [dimension, setDimension] = useState(searchParams.get("dimension") ?? "");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [count, setCount] = useState(5);
  const [draft, setDraft] = useState("");
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [source, setSource] = useState("题库加载中");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const draftTimer = useRef<number | null>(null);
  // 深链接自动开始：只消费一次，避免筛选变化时重复开会话
  const autoStartDone = useRef(false);
  const sessions = useMemo(() => sessionsFromJournal(journal), [journal]);
  const active = sessions.find(s => s.id === activeId);
  const question = active?.questions[index];
  const result = question && active?.submissions[String(question.id)];

  const reload = useCallback(async () => {
    try { setJournal(await readJournal()); }
    catch { setNotice("本地学习记录读取失败，请检查浏览器存储权限。"); }
  }, []);
  useEffect(() => {
    setAssistantContext({ type: "interview", title: "面试训练" });
    const timer = window.setTimeout(() => void reload(), 0);
    const off = subscribeJournal(() => void reload());
    return () => { window.clearTimeout(timer); off(); };
  }, [reload, setAssistantContext]);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const response = await fetch("/api/interview", { cache: "no-store" });
        if (!response.ok) throw Error("题库服务不可用");
        const data = await response.json();
        const parsed = z.array(questionSchema).parse(data.questions);
        if (!cancelled) { setQuestions(parsed); setSource("平台题库 · 已缓存到本机"); }
        try { await vault<Question[]>("interview-question-bank-v1", () => parsed); } catch { if (!cancelled) setSource("平台题库 · 缓存失败，离线不可用"); }
      } catch {
        try {
          const cached = z.array(questionSchema).parse(await vault<Question[]>("interview-question-bank-v1"));
          if (!cancelled) { setQuestions(cached); setSource("本机缓存题库 · 可能不是最新版本"); }
        } catch { if (!cancelled) setSource("无法加载题库，请联网一次以缓存题目"); }
      }
    };
    void load();
    return () => { cancelled = true; };
  }, []);

  const commit = useCallback((event: Parameters<typeof recordEvent>[0]) => {
    const next = queue.current.catch(() => undefined).then(() => recordEvent(event));
    queue.current = next;
    return next;
  }, []);
  // An answer is debounced into the same event journal as the session. No separate progress store.
  useEffect(() => {
    if (busy || !active || !question || active.completed || result || draft === (active.drafts[String(question.id)] ?? "")) return;
    draftTimer.current = window.setTimeout(() => {
      draftTimer.current = null;
      void commit(makeInterviewEvent("interview.answer.saved", active.id, String(question.id), question.nodeSlug ? [question.nodeSlug] : [], { answer: draft, index }, user ? String(user.id) : null)).catch(() => setNotice("草稿保存失败，请检查本地存储后重试。"));
    }, 600);
    return () => { if (draftTimer.current !== null) window.clearTimeout(draftTimer.current); draftTimer.current = null; };
  }, [active, question, draft, result, commit, user, index, busy]);

  const flushDraft = () => {
    if (!active || !question || active.completed || result || draft === (active.drafts[String(question.id)] ?? "")) return;
    if (draftTimer.current !== null) { window.clearTimeout(draftTimer.current); draftTimer.current = null; }
    void commit(makeInterviewEvent("interview.answer.saved", active.id, String(question.id), question.nodeSlug ? [question.nodeSlug] : [], { answer: draft, index }, user ? String(user.id) : null)).catch(() => setNotice("草稿保存失败，请检查本地存储后重试。"));
  };

  const filtered = useMemo(() => questions.filter(q => (!domain || q.domainSlug === domain) && (!kind || q.questionType === kind) && (!dimension || q.dimension === dimension) && (!search.trim() || `${q.prompt} ${q.nodeTitle ?? ""} ${q.domainSlug}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))), [questions, domain, kind, dimension, search]);
  const domains = useMemo(() => [...new Set(questions.map(q => q.domainSlug))].sort(), [questions]);
  const pageItems = filtered.slice(page * 12, page * 12 + 12);
  const uid = user ? String(user.id) : null;
  const openSession = (id: string) => {
    const selected = sessions.find(s => s.id === id);
    if (!selected) return;
    setActiveId(id); setIndex(selected.currentIndex); setDraft(selected.drafts[String(selected.questions[selected.currentIndex].id)] ?? ""); setView("training"); setNotice("");
  };
  const start = async (chosen: Question[]) => {
    if (!chosen.length) return;
    setBusy(true); setNotice("");
    try {
      const id = crypto.randomUUID();
      await commit(makeInterviewEvent("interview.session.started", id, id, [...new Set(chosen.flatMap(q => q.nodeSlug ? [q.nodeSlug] : []))], { questions: JSON.parse(JSON.stringify(chosen)) }, uid));
      await reload(); setActiveId(id); setIndex(0); setDraft(""); setView("training");
    } catch { setNotice("无法创建训练会话，请检查本地存储。"); } finally { setBusy(false); }
  };
  const navigate = async (nextIndex: number) => {
    if (!active || !question || nextIndex < 0 || nextIndex >= active.questions.length) return;
    if (active.completed) { setIndex(nextIndex); setDraft(active.drafts[String(active.questions[nextIndex].id)] ?? ""); return; }
    setBusy(true);
    try {
      await commit(makeInterviewEvent("interview.answer.saved", active.id, String(question.id), question.nodeSlug ? [question.nodeSlug] : [], { answer: draft, index: nextIndex }, uid));
      const next = active.questions[nextIndex];
      setIndex(nextIndex); setDraft(active.drafts[String(next.id)] ?? "");
      await reload();
    } catch { setNotice("草稿保存失败，未切换题目。"); } finally { setBusy(false); }
  };
  const submit = async () => {
    if (!active || !question || !draft.trim()) { setNotice("请先填写回答。"); return; }
    setBusy(true); setNotice("");
    try {
      const evaluation = evaluate(question, draft);
      await commit(makeInterviewEvent("interview.answer.submitted", active.id, String(question.id), question.nodeSlug ? [question.nodeSlug] : [], { answer: draft, index, evaluation }, uid));
      await reload();
    } catch { setNotice("提交失败，回答尚未记录，请重试。"); } finally { setBusy(false); }
  };
  const finish = async () => {
    if (!active || !question) return;
    setBusy(true);
    try {
      await commit(makeInterviewEvent("interview.answer.saved", active.id, String(question.id), question.nodeSlug ? [question.nodeSlug] : [], { answer: draft, index }, uid));
      await commit(makeInterviewEvent("interview.session.completed", active.id, active.id, [], {}, uid));
      await reload(); setView("history");
    } catch { setNotice("结束会话失败，请检查本地存储。"); } finally { setBusy(false); }
  };

  // 深链接自动开始：?autoStart=1&kind=choice / ?dimension=why / ?practiceIds=1,2,3
  // 只消费一次；指定题目不存在时如实提示，不用随机题冒充错题。
  useEffect(() => {
    if (autoStartDone.current || !questions.length) return;
    const wantsAuto = searchParams.get("autoStart") === "1";
    const practiceIds = searchParams.get("practiceIds");
    if (!wantsAuto && !practiceIds) return;
    autoStartDone.current = true;
    const run = async () => {
      if (practiceIds) {
        const ids = practiceIds.split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n));
        const chosen = questions.filter((q) => ids.includes(q.id));
        if (chosen.length) await start(chosen);
        else setNotice("错题重练：没有找到指定题目，题库可能已更新。可从题库重新选择题目。");
        return;
      }
      const pool = questions.filter((q) =>
        (!domain || q.domainSlug === domain) &&
        (!kind || q.questionType === kind) &&
        (!dimension || q.dimension === dimension));
      if (pool.length) await start(pool.slice(0, count));
      else setNotice("当前筛选条件下没有题目，请调整筛选后开始训练。");
    };
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [questions, searchParams]);

  return <div className="mx-auto max-w-[1440px] px-4 py-6 lg:px-6">
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--border-default)] pb-5"><div><p className="text-xs font-semibold tracking-widest text-[var(--accent-text)]">INTERVIEW WORKSPACE</p><h1 className="mt-1 text-2xl font-semibold">面试训练</h1><p className="mt-1 text-sm text-[var(--text-secondary)]">单题沉浸式训练 · 逐题练习和本地会话恢复</p></div><div className="flex items-center gap-2"><Link href="/train" className={button}>能力训练中心</Link><Link href="/profile" className={button}>我的学习</Link></div></header>
    <div className="grid gap-5 md:grid-cols-[170px_minmax(0,1fr)]">
      <nav aria-label="面试训练导航" className="flex gap-1 overflow-x-auto md:flex-col">{([{ id: "bank", label: "技术题库" }, { id: "training", label: "训练工作台" }, { id: "history", label: "历史记录" }] as const).map(item => <button key={item.id} type="button" aria-current={view === item.id ? "page" : undefined} onClick={() => setView(item.id)} className={`whitespace-nowrap rounded-md px-3 py-2.5 text-left text-sm ${view === item.id ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}>{item.label}</button>)}</nav>
      <section className="min-w-0 space-y-4">
        {notice && <p role="status" className="rounded-md border border-[var(--border-default)] p-3 text-sm">{notice}</p>}
        {view === "bank" && <><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold">技术题库</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">{source}；首次加载需要平台内容服务。单题沉浸式训练：一次只面对一题。</p></div><div className="flex items-center gap-2"><label htmlFor="interview-count" className="text-sm">题量</label><select id="interview-count" className={field} value={count} onChange={e => setCount(Number(e.target.value))}><option value={5}>5</option><option value={10}>10</option><option value={20}>20</option></select><button className={button} type="button" disabled={busy || !filtered.length} onClick={() => void start(filtered.slice(0, count))}>开始专项训练</button></div></div>
          <div className="grid gap-2 sm:grid-cols-4"><label className="relative sm:col-span-1"><span className="sr-only">搜索题目</span><Search size={15} className="absolute left-3 top-3 text-[var(--text-muted)]" /><input className={`${field} w-full pl-9`} placeholder="搜索题目或知识点" value={search} onChange={e => { setSearch(e.target.value); setPage(0); }} /></label><select aria-label="技术领域" className={field} value={domain} onChange={e => { setDomain(e.target.value); setPage(0); }}><option value="">全部领域</option>{domains.map(d => <option key={d} value={d}>{d}</option>)}</select><select aria-label="题目类型" className={field} value={kind} onChange={e => { setKind(e.target.value); setPage(0); }}><option value="">全部题型</option><option value="choice">选择题</option><option value="open">开放题</option></select><select aria-label="考察维度" className={field} value={dimension} onChange={e => { setDimension(e.target.value); setPage(0); }}><option value="">全部维度</option><option value="why">为什么（原理）</option><option value="what">是什么（概念）</option><option value="when">何时用（场景）</option><option value="how">怎么做（实现）</option></select></div>
          <div className={`${panel} divide-y divide-[var(--border-default)]`}>{pageItems.map(q => <div key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div className="min-w-0"><p className="text-sm font-medium">{q.prompt}</p><p className="mt-1 text-xs text-[var(--text-muted)]">{q.domainSlug} · {q.questionType === "choice" ? "选择题" : "开放题"} · {q.difficulty}{q.nodeTitle ? ` · ${q.nodeTitle}` : ""}</p></div><button className={button} type="button" disabled={busy} onClick={() => void start([q])}>练习</button></div>)}{!pageItems.length && <p className="p-6 text-center text-sm text-[var(--text-muted)]">没有符合条件的题目。</p>}</div>
          <div className="flex items-center justify-between text-sm text-[var(--text-secondary)]"><span>共 {filtered.length} 题</span><div className="flex items-center gap-2"><button className={button} type="button" disabled={page === 0} onClick={() => setPage(page - 1)}>上一页</button><span>{page + 1} / {Math.max(1, Math.ceil(filtered.length / 12))}</span><button className={button} type="button" disabled={(page + 1) * 12 >= filtered.length} onClick={() => setPage(page + 1)}>下一页</button></div></div></>}
        {view === "training" && (!active || !question ? <div className={`${panel} p-8 text-center text-sm text-[var(--text-muted)]`}>请从题库开始训练，或在历史记录中恢复会话。</div> : <>
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">{active.completed ? "会话回顾" : "专项训练"}</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">第 {index + 1} / {active.questions.length} 题 · 已提交 {Object.keys(active.submissions).length} 题 · 本地规则模式</p></div>{!active.completed && <button type="button" className={button} disabled={busy} onClick={() => void finish()}>结束并查看记录</button>}</div>
          <div className={`${panel} p-5 sm:p-6`}><p className="text-xs text-[var(--text-muted)]">{question.domainSlug} · {question.questionType === "choice" ? "选择题" : "开放题"} · {question.difficulty}</p><h3 className="mt-3 text-lg font-semibold leading-relaxed">{question.prompt}</h3>{question.nodeSlug && <Link className="mt-2 inline-block text-sm text-[var(--accent-text)]" href={`/knowledge/${question.nodeSlug}`}>关联知识：{question.nodeTitle || question.nodeSlug} ↗</Link>}
            {question.questionType === "choice" ? <fieldset className="mt-5 space-y-2"><legend className="mb-2 text-sm font-medium">选择你的答案</legend>{question.optionsJson.map(option => <label key={option} className="flex cursor-pointer items-start gap-2 rounded-md border border-[var(--border-default)] p-3 text-sm"><input type="radio" name={`question-${question.id}`} value={option.slice(0, 1)} checked={draft === option.slice(0, 1)} disabled={Boolean(result) || active.completed} onChange={e => setDraft(e.target.value)} />{option}</label>)}</fieldset> : <div className="mt-5"><label htmlFor="interview-answer" className="mb-2 block text-sm font-medium">你的回答</label><textarea id="interview-answer" rows={8} maxLength={4000} className={`${field} w-full resize-y`} disabled={Boolean(result) || active.completed} value={draft} onChange={e => setDraft(e.target.value)} onBlur={flushDraft} placeholder="写下你的思路，草稿会自动保存到本机…" /></div>}
            {!result && !active.completed && <button type="button" className="mt-4 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-foreground)] disabled:opacity-50" disabled={busy || !draft.trim()} onClick={() => void submit()}>提交回答</button>}
            {result && <div className="mt-5 border-t border-[var(--border-default)] pt-4 text-sm"><h4 className="font-semibold">本地规则结果</h4>{result.evaluation.kind === "choice" ? <p className="mt-2">{result.evaluation.correct ? "回答正确" : `回答不正确；正确答案：${result.evaluation.answer}`}</p> : <><p className="mt-2 text-[var(--text-secondary)]">仅匹配评分要点的完整字面文本，不判断语义、正确性或专业能力。</p><p className="mt-2">字面命中：{result.evaluation.matched.join("、") || "无"}</p><p className="mt-1">未字面命中：{result.evaluation.missing.join("、") || "无"}</p></>}<details className="mt-3"><summary className="cursor-pointer font-medium">查看参考答案与预设追问</summary><p className="mt-2 whitespace-pre-wrap text-[var(--text-secondary)]">{question.standardAnswer}</p>{question.followUpsJson.map((f, i) => <details key={i} className="mt-2"><summary className="cursor-pointer">{f.q}</summary><p className="mt-1 text-[var(--text-secondary)]">{f.a}</p></details>)}</details></div>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2"><button className={button} type="button" disabled={busy || index === 0} onClick={() => void navigate(index - 1)}><ArrowLeft size={15} /> 上一题</button><span className="text-xs text-[var(--text-muted)]">草稿保存在本机；不等同于服务器同步</span><button className={button} type="button" disabled={busy || index === active.questions.length - 1} onClick={() => void navigate(index + 1)}>下一题 <ArrowRight size={15} /></button></div>
        </>)}
        {view === "history" && <><div><h2 className="text-lg font-semibold">训练历史</h2><p className="mt-1 text-sm text-[var(--text-secondary)]">仅统计本机事件；不计算未记录的回答时间或能力分数。</p></div>{sessions.length ? sessions.map(s => { const answers = Object.values(s.submissions); const choices = answers.filter(a => a.evaluation.kind === "choice"); const correct = choices.filter(a => a.evaluation.kind === "choice" && a.evaluation.correct).length; return <div key={s.id} className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4`}><div><p className="flex items-center gap-2 text-sm font-medium"><History size={15} /> {new Date(s.startedAt).toLocaleString()} · {s.completed ? "已结束" : "进行中"}</p><p className="mt-1 text-xs text-[var(--text-secondary)]">{s.questions.length} 题 · 提交 {answers.length} 题 · 已答选择题 {correct}/{choices.length} 正确 · 开放题不赋能力总分</p></div><button type="button" className={button} onClick={() => openSession(s.id)}>{s.completed ? <BookOpen size={15} /> : <CheckCircle2 size={15} />}{s.completed ? "查看" : "继续"}</button></div>; }) : <div className={`${panel} p-8 text-center text-sm text-[var(--text-muted)]`}>暂无训练记录。</div>}</>}
      </section>
    </div>
  </div>;
}

export default function InterviewPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-16 text-center text-sm text-[var(--text-muted)]">
          正在加载训练工作台…
        </div>
      }
    >
      <InterviewInner />
    </Suspense>
  );
}
