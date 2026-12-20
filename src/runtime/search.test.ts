import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildIndex,
  extractAnswer,
  retrieve,
  evaluate,
  cleanText,
} from "./search";

const a = buildIndex("差旅报销期限为30天。发票需要原件。", "a.v1");
const b = buildIndex("员工公积金调整。差旅费用由主管复核。", "b.v1");
test("fixed, recursive & parent-child chunk spans retain short tails, overlap and no split surrogates", () => {
  for (const strategy of ["fixed", "recursive", "parent_child"] as const) {
    const raw =
      "\uFEFF " + ("A".repeat(39) + "😊\n审批流程。\r\n").repeat(20) + "末段";
    const x = buildIndex(raw, "x", { strategy, size: 40, overlap: 10 });
    const offsets = new Set<number>();
    for (const p of x.passages) {
      assert.equal(p.text, x.text.slice(p.start, p.end));
      assert.ok(!/[\uD800-\uDFFF]/u.test(p.text));
      if (strategy === "parent_child")
        assert.ok(
          p.parent && p.start >= p.parent.start && p.end <= p.parent.end,
        );
      for (let i = p.start; i < p.end; i++) offsets.add(i);
    }
    assert.equal(offsets.size, cleanText(raw).length);
    assert.ok(x.passages[0].end > x.passages[1].start);
  }
});
test("index survives serialization and unchanged text reuses vector", () => {
  const restored = JSON.parse(JSON.stringify(a));
  assert.deepEqual(
    retrieve([a], "报销").hits,
    retrieve([restored], "报销").hits,
  );
  const v2 = buildIndex(a.text, "a.v2", {}, a);
  assert.equal(v2.passages[0].vector, a.passages[0].vector);
  assert.notEqual(v2.passages[0].id, a.passages[0].id);
});
test("BM25 uses corpus document frequency and term saturation", () => {
  const passages = [
    buildIndex("book book", "A"),
    buildIndex("table lamp", "B"),
  ];
  const h = retrieve(passages, "book", { mode: "bm25", threshold: 0 }).hits[0];
  assert.ok(Math.abs(h.bm25 - (Math.log(2) * 5) / 3.5) < 0.000001);
  assert.equal(h.cosine, 0);
  assert.equal(h.rrf, 1 / 61);
});
test("hybrid RRF, dense-only search and top-k", () => {
  const h = retrieve([a, b], "发票", { topK: 1 }).hits;
  assert.equal(h.length, 1);
  assert.equal(h[0].id, "a.v1#1");
  assert.equal(h[0].rrf, 2 / 61);
  const dense = retrieve([a, b], "报销", { mode: "dense", threshold: 0 }).hits;
  assert.ok(dense[0].cosine > 0);
  assert.equal(dense[0].bm25, 0);
  assert.equal(retrieve([a, b], "发票", { threshold: 1 }).hits.length, 0);
});
test("no match refuses even when vector hash collides, exact quote maps to source", () => {
  const unknown = extractAnswer(
    retrieve([a, b], "火星引力", { threshold: 0, rerank: false }),
  );
  assert.equal(unknown.sources.length, 0);
  assert.equal(
    extractAnswer(retrieve([a], "哪些证件需要带？")).sources.length,
    0,
  );
  const answer = extractAnswer(retrieve([a], "差旅报销"));
  assert.match(answer.answer, /30天/);
  assert.ok(a.text.includes(answer.quotes[0]));
});
test("golden metrics with missing and relevant passages, measured time, no unlabelled scores", () => {
  const gold = [
    {
      question: "发票",
      relevant: ["a.v1#1", "missing"],
      reference: "发票需要原件。",
      facts: ["原件", "失效"],
    },
  ];
  const result = evaluate([a], gold, { topK: 3 });
  assert.equal(result.means.recall, 0.5);
  assert.equal(result.means.contextRecall, 0.5);
  assert.equal(result.means.precision, 1 / 3);
  assert.equal(result.means.mrr, 1);
  assert.equal(result.means.relevancy, 1);
  assert.equal(result.means.faithfulness, 1);
  assert.equal(result.means.ndcg, 1 / (1 + 1 / Math.log2(3)));
  assert.ok(result.means.ms !== null && result.means.ms >= 0);
  assert.equal(evaluate([], gold).means.faithfulness, null);
  assert.throws(() => evaluate([a], []));
});
test("limits, cancelled build and prototype key safety", () => {
  assert.throws(() => buildIndex("", "x"));
  assert.throws(() => buildIndex("body", "x", { size: 0 }));
  assert.throws(() => buildIndex("body", "x", { overlap: 200 }));
  assert.throws(() => retrieve([a], "x", { topK: Number.NaN }));
  assert.throws(() =>
    buildIndex(a.text, "x", {}, undefined, AbortSignal.abort()),
  );
  assert.equal(retrieve([a], "constructor", { mode: "bm25" }).hits.length, 0);
});
