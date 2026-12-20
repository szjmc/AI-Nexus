import { test } from "node:test";
import assert from "node:assert/strict";
import { Registry, type Services, type Snapshot } from "./core";
import { tuning, prepare, demoData, score, type TuningState } from "./tuning";

function setup(train?: Services["train"]) {
  const registry = new Registry().register("PRJ-05", tuning);
  let state = registry.initial("PRJ-05") as Snapshot<TuningState>;
  return {
    read: () => state.data,
    async run(type: string, input: Record<string, unknown> = {}) {
      state = (await registry.dispatch(
        state,
        state.version,
        { type, input },
        {
          train,
          query: async () => [],
          emit() {},
          signal: new AbortController().signal,
        },
      )) as Snapshot<TuningState>;
      return state.data;
    },
  };
}
const config = {
  dataset: 1,
  base: "teaching",
  rank: 8,
  alpha: 16,
  lr: 0.0002,
  epochs: 2,
  method: "LoRA",
  batch: 4,
};
test("cleaned split is stable across input order and free of duplicates", () => {
  const data = prepare({ text: demoData, name: "客服", ratio: 25 }, 1);
  assert.equal(data.train.length, 6);
  assert.equal(data.validation.length, 2);
  assert.equal(data.duplicates, 1);
  assert.equal(data.invalid, 1);
  const train = new Set(data.train.map((r) => r.prompt));
  assert.ok(data.validation.every((r) => !train.has(r.prompt)));
  assert.deepEqual(
    prepare(
      {
        text: demoData.split("\n").reverse().join("\n"),
        name: "客服",
        ratio: 25,
      },
      2,
    ).validation,
    data.validation,
  );
  assert.throws(
    () =>
      prepare(
        {
          text: demoData + '\n{"instruction":"怎么重置密码","output":"冲突"}',
          ratio: 25,
          name: "冲突",
        },
        3,
      ),
    /冲突|不同标注/,
  );
});
test("single-turn ShareGPT and pairwise preferences convert without mixing objectives", async () => {
  const { run } = setup();
  const a = {
    conversations: [
      { from: "human", value: "Q" },
      { from: "gpt", value: "A" },
    ],
  };
  const b = { instruction: "处理", input: "数据", output: "完成" };
  const c = { prompt: "Q2", chosen: "A", rejected: "B" };
  const upload = (rows: unknown[]) =>
    run("dataset", { text: JSON.stringify(rows), name: "教学", ratio: 10 });
  assert.equal((await upload([a, b])).sets[0].kind, "SFT");
  assert.equal((await upload([c, { ...c, prompt: "Q3" }])).sets[0].kind, "DPO");
  await assert.rejects(upload([a, c]), /分别导入/);
  await assert.rejects(upload([a]), /至少/);
});
test("training parameters, simulated epoch progression and cancellation are validated", async () => {
  const { run } = setup();
  for (const change of [
    { batch: 0 },
    { lr: 0 },
    { rank: 257 },
    { method: "unsupported" },
    { epochs: 3.4 },
    { alpha: -1 },
  ])
    await assert.rejects(run("simulate", { ...config, ...change }));
  await assert.rejects(run("submit", config), /训练服务/);
  const id = (await run("simulate", config)).jobs[0].id;
  assert.equal((await run("step", { id })).jobs[0].status, "演练中");
  const done = (await run("step", { id })).jobs[0];
  assert.equal(done.status, "演练完成");
  assert.match(done.logs.at(-1)!, /4 个批次/);
  await assert.rejects(run("step", { id }));
  const id2 = (await run("simulate", { ...config, method: "QLoRA" })).jobs[0]
    .id;
  await run("stop", { id: id2 });
  await assert.rejects(run("step", { id: id2 }));
});
test("remote adapter receives separated train and validation records and only acknowledges a ticket", async () => {
  const { run } = setup(async (input) => {
    assert.equal((input.train as unknown[]).length, 6);
    assert.equal((input.validation as unknown[]).length, 2);
    return "job_2";
  });
  const accepted = (await run("submit", config)).jobs[0];
  assert.equal(accepted.remoteId, "job_2");
  assert.equal(accepted.status, "远端已受理");
  await assert.rejects(run("step", { id: accepted.id }));
});
test("predictions are scored on the fixed validation set and mismatched lengths rejected", async () => {
  const { run, read } = setup();
  const v = read().sets[0].validation;
  const input = {
    dataset: 1,
    name: "model-A",
    text: JSON.stringify(v.map((r) => ({ prediction: r.answer }))),
  };
  const a = (await run("evaluate", input)).reports[0];
  assert.equal(a.f1, 1);
  assert.equal(a.exact, 1);
  assert.equal(score("山山海", "山海海"), 2 / 3);
  await assert.rejects(run("evaluate", input));
  await assert.rejects(
    run("evaluate", { ...input, name: "model-B", text: '{"prediction":"x"}' }),
    /条数/,
  );
  const b = (await run("baseline", { dataset: 1, name: "nearest" })).reports[0];
  assert.equal(b.dataset, a.dataset);
  assert.ok(
    b.predictions.every((p) =>
      read().sets[0].train.some((r) => r.answer === p),
    ),
  );
  assert.equal(read().reports.length, 2);
});
