import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { codes } from "./core";
import { examples } from "./datasets";
import { registry } from "./registry";
import { query } from "./sql";
import { integrations } from "../../agent/integrations";
import type { GatewayState } from "./gateway";

for (const code of codes)
  test(code + " · 导入模板，整批回滚，SQL 验证，清空和还原", async () => {
    const services = { signal: AbortSignal.timeout(5000), emit() {}, query };
    const start = registry.initial(code);
    const before = JSON.stringify(start);
    const item = examples[code];
    const load = (items: unknown[]) =>
      registry.dispatch(
        start,
        0,
        { type: "$dataset", input: { items } },
        services,
      );
    await assert.rejects(load([item, { type: "$clear" }]), /只导入新增记录/);
    assert.equal(JSON.stringify(start), before);
    const imported = await load([item]);
    assert.notDeepEqual(imported.data, start.data);
    assert.equal(imported.history[0].type, "$dataset");
    const checked = await registry.dispatch(
      imported,
      1,
      {
        type: "$history",
        input: { sql: "SELECT type, COUNT(*) AS n FROM records GROUP BY type" },
      },
      services,
    );
    assert.deepEqual(checked.rows, [{ type: "$dataset", n: 1 }]);
    const blank = await registry.dispatch(
      checked,
      2,
      { type: "$clear" },
      services,
    );
    assert.notDeepEqual(blank.data, imported.data);
    assert.equal(blank.history.length, 1);
    assert.equal(blank.rows, undefined);
    const reset = await registry.dispatch(
      blank,
      3,
      { type: "$reset" },
      services,
    );
    assert.equal(reset.version, 4);
    assert.equal(reset.history[0].type, "$reset");
    assert.deepEqual(
      Object.keys(reset.data as object),
      Object.keys(start.data as object),
    );
    assert.equal(JSON.stringify(start), before);
  });

test("网关通过独立的 HTTP 主备路由重试，按上游用量计费", async () => {
  const requests: {
    path: string | undefined;
    model: string;
    valid: boolean;
    maximum: number;
  }[] = [];
  const token = randomUUID(),
    second = randomUUID();
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const json = JSON.parse(body);
    requests.push({
      path: req.url,
      model: json.model,
      valid:
        req.headers.authorization ===
        "Bearer " + (req.url === "/a" ? token : second),
      maximum: json.max_tokens,
    });
    if (req.url === "/a") {
      res.writeHead(503);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [{ message: { content: "第二条线路" } }],
        usage: { prompt_tokens: 8, completion_tokens: 6 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    const base = "http://127.0.0.1:" + addr.port;
    const init = integrations({
      RUNTIME_LLM_URL: base + "/a",
      RUNTIME_LLM_TOKEN: token,
      RUNTIME_LLM_MODEL: "test1",
      RUNTIME_FALLBACK_URL: base + "/b",
      RUNTIME_FALLBACK_TOKEN: second,
      RUNTIME_FALLBACK_MODEL: "test2",
    });
    const signal = AbortSignal.timeout(4000);
    const services = {
      query,
      signal,
      emit() {},
      ...init(signal, "local-test"),
    };
    let state = registry.initial("PRJ-06");
    for (const pool of ["primary", "fallback"])
      state = await registry.dispatch(
        state,
        state.version,
        { type: "model", input: { pool, rate: 2, name: pool } },
        services,
      );
    const result = await registry.dispatch(
      state,
      state.version,
      {
        type: "request",
        input: { prompt: "测试", maximum: 11, remote: true, key: "lesson" },
      },
      services,
    );
    const s = result.data as GatewayState;
    assert.deepEqual(requests, [
      { path: "/a", model: "test1", valid: true, maximum: 11 },
      { path: "/b", model: "test2", valid: true, maximum: 11 },
    ]);
    assert.equal(s.response, "第二条线路");
    assert.equal(s.cost, 0.028);
    assert.equal(s.records[0].estimated, false);
    assert.ok(!JSON.stringify(s).includes(second));
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
