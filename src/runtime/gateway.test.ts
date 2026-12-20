import assert from "node:assert/strict";
import { test } from "node:test";
import { gateway } from "./gateway";
const service = {
  signal: new AbortController().signal,
  emit() {},
  log() {},
  query: async () => [],
};
const request = { key: "lesson", prompt: "中文 prompt", maximum: 8 };
test("网关轮询、故障转移、熔断和吊销", async () => {
  const s = gateway.seed(false);
  const send = (type = "request", input: Record<string, unknown> = request) =>
    gateway.apply(s, { type, input }, service);
  await send();
  await send();
  assert.deepEqual(
    s.records.map((x) => x.model),
    ["local-b", "local-a"],
  );
  await send("configure", { name: "local-a", down: true });
  await send("policy", { ...s.rules, qps: 10, threshold: 1 });
  await send();
  assert.equal(s.records[0].attempts.length, 2);
  assert.ok(s.models[0].until > Date.now());
  await send("request", { ...request, target: "local-a" });
  assert.deepEqual(s.records[0].attempts, ["local-b 成功"]);
  await send("revoke", { id: "lesson" });
  await send();
  assert.equal(s.records[0].status, 401);
});
test("先校验预算，超限不会调用上游，未配置不回落到演示", async () => {
  const s = gateway.seed(false);
  const send = () =>
    gateway.apply(s, { type: "request", input: request }, service);
  s.rules.tpm = 3;
  await send();
  assert.equal(s.records[0].status, 429);
  s.rules.tpm = 100;
  s.rules.rpm = 1;
  await send();
  await send();
  assert.match(s.response, /RPM/);
  s.rules.rpm = 10;
  await gateway.apply(
    s,
    { type: "request", input: { ...request, remote: true } },
    service,
  );
  assert.equal(s.records[0].status, 503);
});
test("远端用量和计价取自 API，首选服务失败按策略转移", async () => {
  const s = gateway.seed(false);
  const svc = {
    ...service,
    upstreams: ["primary", "fallback"],
    infer: async (pool: string) => {
      if (pool === "primary") throw Error("down");
      return { text: "已执行", input: 7, output: 2 };
    },
  };
  for (const pool of svc.upstreams)
    await gateway.apply(
      s,
      { type: "model", input: { name: pool, pool, rate: 2 } },
      svc,
    );
  await gateway.apply(
    s,
    { type: "request", input: { ...request, remote: true } },
    svc,
  );
  assert.equal(s.tokens, 9);
  assert.equal(s.cost, 0.018);
  assert.equal(s.records[0].estimated, false);
});
