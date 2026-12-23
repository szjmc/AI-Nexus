import { z } from "zod";
import type { LearningEvent, LearningJournal } from "../learning/model";

export const questionSchema = z.object({
  id: z.number().int().positive(), domainSlug: z.string(), dimension: z.string(), questionType: z.enum(["choice", "open"]),
  difficulty: z.string(), prompt: z.string(), optionsJson: z.array(z.string()), correctAnswer: z.string(),
  standardAnswer: z.string(), scoringRubric: z.array(z.string()), followUpsJson: z.array(z.object({ q: z.string(), a: z.string() })),
  nodeSlug: z.string().nullable(), nodeTitle: z.string().nullable(),
}).strip();
export type Question = z.infer<typeof questionSchema>;

export type Evaluation = { kind: "choice"; correct: boolean; answer: string } | { kind: "coverage"; matched: string[]; missing: string[] };
/** Exact phrase coverage is not semantic evaluation. No score is assigned to open answers. */
export function evaluate(q: Question, answer: string): Evaluation {
  if (!answer.trim()) throw Error("请先填写回答");
  if (q.questionType === "choice") return { kind: "choice", correct: answer.trim().toUpperCase() === q.correctAnswer.trim().toUpperCase(), answer: q.correctAnswer };
  const text = answer.normalize("NFKC").toLocaleLowerCase();
  const rubric = q.scoringRubric.filter(s => s.trim());
  const matched = rubric.filter(s => text.includes(s.normalize("NFKC").toLocaleLowerCase().trim()));
  return { kind: "coverage", matched, missing: rubric.filter(s => !matched.includes(s)) };
}

export interface Session {
  id: string; questions: Question[]; startedAt: string; completed: boolean; currentIndex: number;
  drafts: Record<string, string>; submissions: Record<string, { answer: string; evaluation: Evaluation; timestamp: string }>;
}
const evaluationSchema = z.union([
  z.object({ kind: z.literal("choice"), correct: z.boolean(), answer: z.string() }),
  z.object({ kind: z.literal("coverage"), matched: z.array(z.string()), missing: z.array(z.string()) }),
]);
/** Rebuild session state from immutable, versioned local learning events. */
export function sessionsFromJournal(journal: LearningJournal): Session[] {
  const sessions = new Map<string, Session>();
  for (const event of journal.events) {
    if (event.event_type === "interview.session.started") {
      const parsed = z.array(questionSchema).min(1).max(20).safeParse(event.result.questions);
      if (parsed.success && !sessions.has(event.session_id)) sessions.set(event.session_id, { id: event.session_id, questions: parsed.data, startedAt: event.timestamp, completed: false, currentIndex: 0, drafts: {}, submissions: {} });
      continue;
    }
    const session = sessions.get(event.session_id);
    if (!session || session.completed) continue;
    if (event.event_type === "interview.answer.saved" || event.event_type === "interview.answer.submitted") {
      if (!session.questions.some(q => String(q.id) === event.resource_id)) continue;
      if (typeof event.result.answer !== "string") continue;
      session.drafts[event.resource_id] = event.result.answer;
      if (typeof event.result.index === "number" && Number.isInteger(event.result.index) && event.result.index >= 0 && event.result.index < session.questions.length) session.currentIndex = event.result.index;
      if (event.event_type === "interview.answer.submitted") {
        const evaluation = evaluationSchema.safeParse(event.result.evaluation);
        if (evaluation.success) session.submissions[event.resource_id] = { answer: event.result.answer, evaluation: evaluation.data, timestamp: event.timestamp };
      }
    }
    if (event.event_type === "interview.session.completed") session.completed = true;
  }
  return [...sessions.values()].reverse();
}

export function makeInterviewEvent(type: LearningEvent["event_type"], sessionId: string, resourceId: string, knowledgeIds: string[], result: LearningEvent["result"], userId: string | null): LearningEvent {
  return { event_id: crypto.randomUUID(), user_id: userId, session_id: sessionId, event_type: type, source_module: "interview", resource_id: resourceId, knowledge_ids: knowledgeIds, runtime_mode: "local", timestamp: new Date().toISOString(), duration: null, result, evidence_id: null, schema_version: 1, verification: "local_computation" };
}
