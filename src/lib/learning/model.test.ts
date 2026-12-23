import { test } from "node:test";
import assert from "node:assert/strict";
import { appendEvent, emptyJournal, journalSchema, mergeJournal, summarize, type LearningEvent } from "./model";

const event: LearningEvent = { event_id: "one", user_id: null, session_id: "session", event_type: "experiment.completed", source_module: "rag", resource_id: "rag", knowledge_ids: ["hybrid-retrieval-rrf"], runtime_mode: "local", timestamp: "2026-01-01T00:00:00.000Z", duration: null, result: { topK: 3 }, evidence_id: null, schema_version: 1, verification: "local_computation" };
test("event delivery is idempotent and conflicting IDs are rejected", () => {
  const journal = appendEvent(emptyJournal(), event);
  assert.equal(appendEvent(journal, event).events.length, 1);
  assert.throws(() => appendEvent(journal, { ...event, resource_id: "other" }));
});
test("import merges without duplicating and rejects unsupported versions", () => {
  const journal = appendEvent(emptyJournal(), event);
  assert.equal(mergeJournal(journal, journal).events.length, 1);
  assert.throws(() => journalSchema.parse({ schema_version: 2, events: [] }));
});
test("statistics count only actual events and explicit study sessions", () => {
  const journal = appendEvent(emptyJournal(), { ...event, duration: 2000 });
  assert.deepEqual(summarize(journal), { events: 1, experiments: 1, studyMilliseconds: 0 });
  assert.equal(summarize(appendEvent(journal, { ...event, event_id: "two", event_type: "study.session.completed", duration: 5000 })).studyMilliseconds, 5000);
});
