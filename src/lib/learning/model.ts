import { z } from "zod";

export const eventTypes = ["knowledge.viewed", "knowledge.completed", "quiz.submitted", "experiment.started", "experiment.completed", "experiment.failed", "code.tested", "project.task.completed", "project.task.verified", "interview.submitted", "path.enrolled", "path.switched", "path.node.started", "path.node.completed", "path.node.verified", "path.stage.completed", "interview.session.started", "interview.answer.saved", "interview.answer.submitted", "interview.followup.generated", "interview.evaluation.completed", "interview.session.completed", "interview.mistake.created", "learning.recommendation.created", "review.completed", "note.created", "study.session.completed"] as const;
export const learningEventSchema = z.object({
  event_id: z.string().min(1).max(100), user_id: z.string().nullable(), session_id: z.string().min(1).max(100),
  event_type: z.enum(eventTypes), source_module: z.string().min(1).max(100), resource_id: z.string().min(1).max(200),
  knowledge_ids: z.array(z.string().min(1).max(200)).max(100), runtime_mode: z.enum(["demo", "real", "local"]),
  timestamp: z.iso.datetime(), duration: z.number().nonnegative().finite().nullable(), result: z.record(z.string(), z.json()),
  evidence_id: z.string().max(100).nullable(), schema_version: z.literal(1),
  verification: z.enum(["self_reported", "local_computation", "external_verified"]),
}).strict();
export type LearningEvent = z.infer<typeof learningEventSchema>;
export const journalSchema = z.object({ schema_version: z.literal(1), events: z.array(learningEventSchema).max(100000) }).strict().superRefine((journal, context) => {
  const ids = new Set<string>();
  journal.events.forEach((event, index) => {
    if (ids.has(event.event_id)) context.addIssue({ code: "custom", message: "重复的事件 ID", path: ["events", index, "event_id"] });
    ids.add(event.event_id);
  });
});
export type LearningJournal = z.infer<typeof journalSchema>;
export const emptyJournal = (): LearningJournal => ({ schema_version: 1, events: [] });

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Duplicate deliveries are no-ops; a conflicting ID must not silently overwrite evidence. */
export function appendEvent(journal: LearningJournal, incoming: LearningEvent): LearningJournal {
  const event = learningEventSchema.parse(incoming);
  const previous = journal.events.find((item) => item.event_id === event.event_id);
  if (previous) {
    if (canonical(previous) !== canonical(event)) throw Error("事件 ID 冲突，未覆盖现有记录");
    return journal;
  }
  if (journal.events.length >= 100000) throw Error("事件数量达到本地上限，请备份后清理");
  return { ...journal, events: [...journal.events, event] };
}

export function mergeJournal(current: LearningJournal, incoming: LearningJournal): LearningJournal {
  const validated = journalSchema.parse(incoming);
  return validated.events.reduce(appendEvent, current);
}

export function summarize(journal: LearningJournal) {
  const experiments = journal.events.filter((e) => e.event_type === "experiment.completed");
  const sessions = journal.events.filter((e) => e.event_type === "study.session.completed");
  return { experiments: experiments.length, studyMilliseconds: sessions.reduce((total, e) => total + (e.duration ?? 0), 0), events: journal.events.length };
}
