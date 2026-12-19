"use client";

import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import { GraduationCap, CheckCircle2, XCircle, Send, ChevronDown, ChevronUp, Loader2, Trash2 } from "lucide-react";
import { DIFFICULTY_META } from "@/lib/utils";
import { useApp } from "@/components/providers";

interface Question {
  id: number; domainSlug: string; dimension: string; questionType: "choice" | "open";
  difficulty: string; prompt: string; optionsJson: string[]; correctAnswer: string;
  standardAnswer: string; projectExample: string; commonMistakes: string[];
  scoringRubric: string[]; followUpsJson: { q: string; a: string }[];
  nodeSlug: string | null; nodeTitle: string | null;
}
interface Assessment { id: number; questionId: number; isCorrect: boolean; score: number; isWrongBook: boolean; userAnswer: string; createdAt: string; }

const DIM_LABEL: Record<string, string> = { why: "为什么使用", what: "它是什么", when: "何时适用", how: "如何落地" };

export default function InterviewPage() {
  const { user, setAssistantContext, toast } = useApp();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [mode, setMode] = useState<"quiz" | "open" | "wrong">("quiz");
  const [domain, setDomain] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [results, setResults] = useState<Record<number, { isCorrect: boolean; score: number; feedback: string; standardAnswer: string; scoringRubric: string[]; followUps: { q: string; a: string }[] }>>({});
  const [submitting, setSubmitting] = useState<number | null>(null);
  const [openFU, setOpenFU] = useState<Record<number, boolean>>({});

  const load = () => {
    fetch("/api/interview", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setQuestions(d.questions || []);
        setAssessments(d.assessments || []);
      });
  };

  useEffect(() => {
    setAssistantContext({ type: "interview", title: "AI 面试训练与能力测评" });
    load();
  }, [user?.id, setAssistantContext]);

  const domains = useMemo(() => Array.from(new Set(questions.map((q) => q.domainSlug))).sort(), [questions]);
  const wrongIds = useMemo(() => new Set(assessments.filter((a) => a.isWrongBook).map((a) => a.questionId)), [assessments]);

  const visible = useMemo(() => {
    return questions.filter((q) => {
      if (domain && q.domainSlug !== domain) return false;
      if (mode === "quiz") return q.questionType === "choice";
      if (mode === "open") return q.questionType === "open";
      return wrongIds.has(q.id);
    });
  }, [questions, domain, mode, wrongIds]);

  const submitAnswer = async (q: Question, ans: string) => {
    if (!ans.trim()) { toast("请先作答", "info"); return; }
    setSubmitting(q.id);
    try {
      const res = await fetch("/api/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: q.questionType === "choice" ? "quiz" : "open_eval", questionId: q.id, userAnswer: ans }),
      });
      const d = await res.json();
      if (res.ok) {
        setResults((prev) => ({ ...prev, [q.id]: d }));
        if (d.savedToProfile) load();
      }
    } finally {
      setSubmitting(null);
    }
  };

  const removeWrong = async (questionId: number) => {
    const res = await fetch("/api/interview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "remove_wrong", questionId }),
    });
    if (res.ok) {
      toast("已移出错题本", "success");
      load();
    }
  };

  const answeredCount = Object.keys(results).length;
  const correctCount = Object.values(results).filter((r) => r.isCorrect).length;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-7 lg:px-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-default)] pb-4">
        <div>
          <div className="text-[10.5px] font-semibold tracking-widest text-[var(--text-muted)] mb-1.5 font-mono uppercase flex items-center gap-1.5">
            <GraduationCap className="h-3.5 w-3.5 text-[var(--accent)]" /> INTERVIEW & ASSESSMENT
          </div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">AI 面试训练与能力测评</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            客观题测验自动判分并同步知识点掌握度（<code className="font-mono text-xs">quizPassed</code>）与错题本；开放题围绕四维递进追问与评分标准自评。
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono">
            本次作答 {correctCount}/{answeredCount}
          </span>
          <label htmlFor="interview-domain-filter" className="sr-only">按领域筛选面试题</label>
          <select id="interview-domain-filter" value={domain} onChange={(e) => setDomain(e.target.value)} className="rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5">
            <option value="">全部领域</option>
            {domains.map((d) => <option key={d} value={d}>{d.toUpperCase()}</option>)}
          </select>
        </div>
      </div>

      <div className="flex gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-1 text-xs w-fit">
        {[
          { id: "quiz", label: `能力测评 · 选择题 (${questions.filter((q) => q.questionType === "choice").length})` },
          { id: "open", label: `模拟面试 · 开放追问 (${questions.filter((q) => q.questionType === "open").length})` },
          { id: "wrong", label: `错题本 (${wrongIds.size})` },
        ].map((t) => (
          <button key={t.id} type="button" aria-pressed={mode === t.id} onClick={() => setMode(t.id as typeof mode)} className={`rounded-md px-3.5 py-2 font-medium ${mode === t.id ? "bg-[var(--accent)] text-white" : "text-[var(--text-secondary)]"}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {visible.map((q, idx) => {
          const dm = DIFFICULTY_META[q.difficulty] ?? DIFFICULTY_META.intermediate;
          const r = results[q.id];
          return (
            <div key={q.id} className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono font-bold text-[var(--text-muted)]">#{idx + 1}</span>
                  <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-medium text-[var(--accent-text)]">{DIM_LABEL[q.dimension] || q.dimension}</span>
                  <span className={`rounded border px-1.5 py-0 ${dm.bg} ${dm.color}`}>{dm.label}</span>
                  <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0 font-mono text-[10.5px] uppercase">{q.domainSlug}</span>
                  {q.nodeSlug && <Link href={`/knowledge/${q.nodeSlug}`} className="text-[11px] text-[var(--accent-text)] hover:underline">→ 复习《{q.nodeTitle}》</Link>}
                </div>
                {mode === "wrong" && (
                  <button type="button" onClick={() => removeWrong(q.id)} className="nx-text-error inline-flex items-center gap-1 text-[11px] hover:underline">
                    <Trash2 className="h-3 w-3" /> 移出错题本
                  </button>
                )}
              </div>

              <p className="text-sm font-semibold text-[var(--text-primary)] leading-relaxed">{q.prompt}</p>

              {q.questionType === "choice" ? (
                <div className="grid gap-2">
                  {q.optionsJson.map((opt) => {
                    const letter = opt.slice(0, 1);
                    const picked = answers[q.id] === letter;
                    const isRight = r && q.correctAnswer === letter;
                    const isWrongPick = r && picked && !r.isCorrect;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => {
                          setAnswers({ ...answers, [q.id]: letter });
                          if (!r) submitAnswer(q, letter);
                        }}
                        className={`rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                          isRight
                            ? "nx-state-success"
                            : isWrongPick
                            ? "nx-state-error"
                            : picked
                            ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                            : "border-[var(--border-default)] hover:border-[var(--accent)]"
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  <label htmlFor={`interview-answer-${q.id}`} className="sr-only">回答面试题：{q.prompt}</label>
                  <textarea
                    id={`interview-answer-${q.id}`}
                    rows={3}
                    value={answers[q.id] || ""}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                    placeholder="用结构化思路写出你的面试回答（原理 + 权衡 + 工程落地）..."
                    className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs leading-relaxed focus:border-[var(--accent)] focus:outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submitting === q.id}
                      onClick={() => submitAnswer(q, answers[q.id] || "")}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent)] px-3.5 py-1.5 font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                    >
                      {submitting === q.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      提交并查看评分与追问
                    </button>
                    <button type="button" onClick={() => setOpenFU({ ...openFU, [q.id]: !openFU[q.id] })} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] px-2.5 py-1.5 text-[var(--text-secondary)]">
                      {openFU[q.id] ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      参考答案与 3 轮追问
                    </button>
                  </div>
                </div>
              )}

              {r && (
                <div className={`rounded-lg border p-3 ${r.isCorrect ? "nx-state-success" : "nx-state-error"}`}>
                  <div className="flex items-center gap-1.5 font-semibold mb-1">
                    {r.isCorrect ? <CheckCircle2 className="h-4 w-4 text-[var(--success)]" /> : <XCircle className="h-4 w-4 text-[var(--danger)]" />}
                    <span>{r.isCorrect ? `通过 · ${r.score} 分` : `待加强 · ${r.score} 分`}</span>
                  </div>
                  <p className="text-[var(--text-secondary)] leading-relaxed">{r.feedback}</p>
                </div>
              )}

              {(openFU[q.id] || (r && q.questionType === "open")) && (
                <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 space-y-2.5">
                  <div><strong className="text-[var(--text-primary)]">标准回答：</strong><p className="mt-0.5 text-[var(--text-secondary)] leading-relaxed">{q.standardAnswer}</p></div>
                  {q.scoringRubric.length > 0 && (
                    <div><strong className="text-[var(--success)]">评分依据：</strong><ul className="list-disc ml-4 text-[var(--text-secondary)]">{q.scoringRubric.map((sr, i) => <li key={i}>{sr}</li>)}</ul></div>
                  )}
                  {q.followUpsJson.map((fu, i) => (
                    <div key={i} className="rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] p-2.5">
                      <p className="font-semibold text-[var(--accent-text)]">递进追问 {i + 1}：{fu.q}</p>
                      <p className="mt-1 text-[var(--text-secondary)]">{fu.a}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {visible.length === 0 && (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] py-16 text-center text-xs text-[var(--text-muted)]">
            {mode === "wrong" ? "错题本为空！登录后答错的题目会自动收录于此。" : "当前筛选下暂无题目。"}
          </div>
        )}
      </div>
    </div>
  );
}
