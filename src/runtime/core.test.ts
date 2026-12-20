import { test } from "node:test";
import assert from "node:assert/strict";
import {
  Registry,
  Manager,
  projectCode,
  validateCommand,
  type Adapter,
} from "./core";
const registry = new Registry().register("PRJ-01", {
  seed: (empty) => ({ n: empty ? 0 : 1 }),
  apply(data, c, s) {
    data.n++;
    s.log("计数");
    if (c.type === "error") throw Error("拒绝");
  },
});
const opts = {
  signal: new AbortController().signal,
  emit() {},
  query: async () => [],
};
test("registry isolation, reset, rollback & stale version", async () => {
  const prev = registry.initial("PRJ-01");
  await assert.rejects(
    registry.dispatch(prev, 0, { type: "error" }, opts),
    /拒绝/,
  );
  const next = await registry.dispatch(prev, 0, { type: "inc" }, opts);
  assert.deepEqual(prev.data, { n: 1 });
  assert.deepEqual(next.data, { n: 2 });
  assert.equal(next.history[0].notes[0], "计数");
  await assert.rejects(
    registry.dispatch(next, 0, { type: "inc" }, opts),
    /其他窗口/,
  );
  assert.deepEqual(
    (await registry.dispatch(next, 1, { type: "$clear" }, opts)).data,
    { n: 0 },
  );
  assert.throws(() => projectCode("other"));
  assert.throws(() => validateCommand({ type: "inc", input: [] }));
});
test("manager rejects cross-project data, concurrent work and cancelled results", async () => {
  const adapter: Adapter = {
    health: async () => ({ name: "test", capabilities: [] }),
    read: async () => registry.initial("PRJ-01"),
    execute: async () => registry.initial("PRJ-01"),
  };
  const m = new Manager(adapter, "PRJ-02");
  await assert.rejects(m.perform(), /响应/);
  const p = m.perform({ type: "inc" });
  const q = m.perform();
  m.cancel();
  await assert.rejects(q, /等待/);
  await assert.rejects(p, /abort/i);
});
