import { test } from "node:test";
import assert from "node:assert/strict";
import { evaluate, sessionsFromJournal, type Question } from "./training";
import { appendEvent, emptyJournal, type LearningEvent } from "../learning/model";
const question: Question = { id: 7, domainSlug: "rag", dimension: "why", questionType: "open", difficulty: "intermediate", prompt: "为什么", optionsJson: [], correctAnswer: "", standardAnswer: "参考", scoringRubric: ["BM25", "向量检索"], followUpsJson: [], nodeSlug: "hybrid-retrieval-rrf", nodeTitle: "RRF" };
const base: LearningEvent = { event_id: "1", user_id: null, session_id: "s", event_type: "interview.session.started", source_module: "interview", resource_id: "s", knowledge_ids: [], runtime_mode: "local", timestamp: "2026-01-01T00:00:00.000Z", duration: null, result: { questions: [question] }, evidence_id: null, schema_version: 1, verification: "local_computation" };
test("open answers only report literal rubric matches", () => { assert.deepEqual(evaluate(question, "使用 BM25"), { kind: "coverage", matched: ["BM25"], missing: ["向量检索"] }); });
test("choice is actually checked against the correct option", () => { assert.deepEqual(evaluate({ ...question, questionType: "choice", correctAnswer: "A" }, "B"), { kind: "choice", correct: false, answer: "A" }); });
test("event journal restores drafts and submitted results without invented time", () => {
  let journal = appendEvent(emptyJournal(), base);
  journal = appendEvent(journal, { ...base, event_id: "2", event_type: "interview.answer.saved", resource_id: "7", result: { answer: "草稿", index: 0 } });
  assert.equal(sessionsFromJournal(journal)[0].drafts["7"], "草稿");
  const evaluation = evaluate(question, "BM25");
  journal = appendEvent(journal, { ...base, event_id: "3", event_type: "interview.answer.submitted", resource_id: "7", result: { answer: "BM25", evaluation } });
  assert.deepEqual(sessionsFromJournal(journal)[0].submissions["7"].evaluation, evaluation);
});
