import assert from "node:assert/strict";
import { test } from "node:test";
import { Registry, type Services, type Snapshot } from "./core";
import {
  rag,
  visibleDocuments,
  visibleLibraries,
  visibleSamples,
  type RagState,
} from "./rag";

function setup(generate?: Services["generate"]) {
  const registry = new Registry().register("PRJ-01", rag);
  let current = registry.initial("PRJ-01") as Snapshot<RagState>;
  let tokens: string[] = [];
  const dispatch = async (
    type: string,
    input: Record<string, unknown> = {},
  ) => {
    tokens = [];
    current = (await registry.dispatch(
      current,
      current.version,
      { type, input },
      {
        emit: (t) => tokens.push(t),
        signal: new AbortController().signal,
        query: async () => [],
        generate,
      },
    )) as Snapshot<RagState>;
    return current.data;
  };
  return {
    dispatch,
    data: () => current.data,
    tokenStream: () => tokens.join(""),
    history: () => current.history,
  };
}

test("RAG lifecycle from text through citation, release, rollback and removal", async () => {
  const { dispatch, tokenStream, data, history } = setup();
  await dispatch("library", { name: "差旅制度" });
  const libraryId = data().libraries.at(-1)!.id;
  const content = "\uFEFF  住宿标准为每人每天583元。\r\n审批单要附发票。";
  const state = await dispatch("upload", {
    name: "酒店.txt",
    text: content,
    libraryId,
    options: { strategy: "parent_child", size: 40, overlap: 5 },
  });
  const doc = state.documents[0];
  assert.equal(doc.index.text, "住宿标准为每人每天583元。\n审批单要附发票。");
  assert.equal(doc.libraryId, libraryId);
  const hit = doc.index.passages[0];
  assert.equal(hit.vector.length, 128);
  assert.equal(hit.text, doc.index.text.slice(hit.start, hit.end));
  assert.ok(hit.parent);
  const q = await dispatch("ask", { question: "住宿标准", libraryId });
  const turn = q.chats[0].turns[0];
  assert.match(turn.answer, /583元/);
  assert.deepEqual(turn.refs, [hit.id]);
  assert.equal(tokenStream(), turn.answer);
  await dispatch("feedback", { id: turn.id, rating: 1 });
  assert.equal(data().chats[0].turns[0].rating, 1);
  await dispatch("ask", { question: "那审批单呢", chatId: q.chats[0].id });
  assert.match(data().result!.query, /住宿标准 那审批单呢/);
  assert.equal(data().chats.length, 1);
  assert.equal(data().chats[0].turns.length, 2);
  await dispatch("reparse", { id: doc.id });
  assert.equal(data().documents[0].history.length, 1);
  assert.equal(data().documents[0].index.key, "doc" + doc.id + ".v2");
  assert.doesNotMatch(data().chats[0].turns[0].answer, /583元/);
  assert.equal(data().chats[0].turns[0].quotes.length, 0);
  assert.match(history()[0].notes.at(-1)!, /复用 1 个向量/);
  await dispatch("upload", {
    id: doc.id,
    name: "限额修订",
    text: "住宿标准为700元。",
  });
  await dispatch("ask", { question: "住宿标准", libraryId });
  assert.match(data().chats[0].turns[0].answer, /700元/);
  await dispatch("reparse", { id: doc.id, version: doc.index.key });
  assert.equal(data().documents[0].index.text, doc.index.text);
  await dispatch("toggle", { id: doc.id });
  await dispatch("reparse", { id: doc.id });
  assert.equal(data().documents[0].enabled, false);
  assert.equal(
    (await dispatch("retrieve", { question: "住宿标准", libraryId })).result!
      .hits.length,
    0,
  );
  await dispatch("remove", { id: doc.id });
  assert.ok(!visibleDocuments(data()).some((d) => d.id === doc.id));
  assert.equal(data().result, undefined);
});

test("Tenant filters precede lexical and vector search. Disabled material is never forwarded to a model", async () => {
  let calls = 0;
  const { dispatch, data } = setup(async (prompt) => {
    calls++;
    assert.match(prompt, /30天/);
    assert.doesNotMatch(prompt, /60天|工资明细/);
    return "30天 [1]";
  });
  await dispatch("identity", { id: 3 });
  assert.deepEqual(
    visibleDocuments(data()).map((d) => d.id),
    [1, 2],
  );
  for (const mode of ["dense", "bm25", "hybrid"]) {
    const r = await dispatch("retrieve", {
      question: "薪酬复核",
      options: { mode, threshold: 0, topK: 10 },
    });
    assert.equal(r.result!.total, 2);
    assert.ok(r.result!.hits.every((h) => !h.key.startsWith("doc3")));
  }
  await dispatch("ask", { question: "薪酬复核", model: true });
  assert.equal(data().chats[0].turns[0].refs.length, 0);
  await dispatch("ask", { question: "差旅报销期限", model: true });
  assert.equal(calls, 1);
  const chat = data().chats[0];
  assert.equal(chat.turns[0].model, true);
  await dispatch("identity", { id: 5 });
  assert.deepEqual(
    visibleLibraries(data()).map((l) => l.id),
    [2],
  );
  assert.equal(data().result, undefined);
  assert.equal(data().lastChat, undefined);
  await assert.rejects(
    dispatch("feedback", { id: chat.turns[0].id, rating: 1 }),
    /无权/,
  );
  await assert.rejects(
    dispatch("ask", { question: "差旅", chatId: chat.id }),
    /无权/,
  );
  await assert.rejects(
    dispatch("retrieve", { question: "差旅", libraryId: 1 }),
    /无权/,
  );
  await dispatch("ask", { question: "差旅报销期限" });
  assert.match(data().chats[0].turns[0].answer, /60天/);
  await dispatch("identity", { id: 1 });
  await dispatch("toggle", { id: 1 });
  await dispatch("identity", { id: 3 });
  await dispatch("ask", { question: "差旅报销期限", model: true });
  assert.equal(calls, 1);
});

test("Learner role and department changes immediately restrict actions and historical citations", async () => {
  const { dispatch, data } = setup();
  await dispatch("member", {
    name: "培训讲师",
    role: "editor",
    department: "培训",
  });
  const id = data().users.at(-1)!.id;
  await dispatch("identity", { id });
  await dispatch("ask", { question: "差旅报销期限" });
  await assert.rejects(
    dispatch("member", { name: "X", role: "reader", department: "研发" }),
    /权限/,
  );
  await assert.rejects(
    dispatch("upload", { name: "X", text: "条款", libraryId: 2 }),
    /无权/,
  );
  await dispatch("identity", { id: 1 });
  await dispatch("access", { target: "document", id: 1, department: "研发" });
  assert.doesNotMatch(data().chats[0].turns[0].answer, /30天/);
  await dispatch("member", {
    id,
    name: "培训讲师",
    role: "reader",
    department: "培训",
  });
  await dispatch("identity", { id });
  assert.deepEqual(
    visibleDocuments(data()).map((d) => d.id),
    [2],
  );
  await assert.rejects(
    dispatch("upload", { name: "X", text: "条款", libraryId: 1 }),
    /权限/,
  );
  await assert.rejects(dispatch("evaluate"), /权限/);
  await dispatch("identity", { id: 1 });
  await dispatch("access", { target: "library", id: 1, department: "财务" });
  await dispatch("identity", { id });
  assert.equal(visibleDocuments(data()).length, 0);
  assert.equal(visibleLibraries(data()).length, 0);
});

test("Golden set scores use visible versioned samples, stay reproducible and hide obsolete excerpts", async () => {
  const { dispatch, data } = setup();
  const result = await dispatch("evaluate", { options: { topK: 2 } });
  assert.equal(result.reports[0].rows.length, 2);
  assert.equal(result.reports[0].means.recall, 1);
  assert.equal(result.reports[0].means.precision, 0.5);
  const example = {
    question: "薪酬复核",
    passageId: "doc3.v1#1",
    reference: "财务经理审批",
    fact: "审批",
  };
  await dispatch("golden", example);
  await assert.rejects(dispatch("golden", example), /已有/);
  await assert.rejects(
    dispatch("golden", { ...example, question: "薪酬审核", fact: "不存在" }),
    /存在/,
  );
  await dispatch("evaluate", { options: { topK: 1 } });
  const report = data().reports[0];
  assert.equal(report.rows.length, 3);
  assert.equal(report.means.mrr, 1);
  await dispatch("evaluate", { options: { topK: 1 } });
  assert.deepEqual(
    data().reports[0].rows.map((r) => r.ids),
    report.rows.map((r) => r.ids),
  );
  await dispatch("identity", { id: 3 });
  assert.equal(visibleSamples(data()).length, 2);
  await dispatch("identity", { id: 1 });
  await dispatch("remove", { id: 3 });
  assert.equal(visibleSamples(data()).length, 2);
  assert.equal(data().reports[0].means.mrr, 1);
  assert.equal(data().reports[0].rows.at(-1)?.answer, "来源已失效");
});

test("Failures roll back state, invalid versions are rejected, reset restores the initial workspace", async () => {
  const { dispatch, data } = setup();
  const prev = data();
  await assert.rejects(dispatch("reparse", { id: 1, version: "doc2.v1" }));
  await assert.rejects(
    dispatch("upload", { id: 1, libraryId: 2, name: "禁止移动", text: "文本" }),
    /跨库/,
  );
  await assert.rejects(dispatch("upload", { name: "空文档", text: "  " }));
  await assert.rejects(
    dispatch("ask", { question: "差旅报销期限", model: true }),
    /模型/,
  );
  assert.equal(data(), prev);
  await dispatch("$clear");
  assert.equal(data().documents.length, 0);
  assert.equal(data().chats.length, 0);
  assert.equal(data().samples.length, 0);
  await dispatch("$reset");
  assert.deepEqual(
    data().documents.map((d) => d.name),
    prev.documents.map((d) => d.name),
  );
});
