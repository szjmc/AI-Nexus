import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Registry } from "./core";
import { Real, endpoint } from "./real";
import { agent, type Credential } from "../../agent/server";
import { sqlite } from "../../agent/store";
import { randomUUID } from "node:crypto";
import { integrations, probes } from "../../agent/integrations";
import { postgres } from "../../agent/store";
import { createServer } from "node:http";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

test("only the explicit agent loopback and HTTPS domain origins are admitted", () => {
  assert.equal(
    endpoint("https://Host.Runtime.net/"),
    "https://host.runtime.net",
  );
  assert.equal(endpoint("http://127.0.0.1:8110"), "http://127.0.0.1:8110");
  for (const address of [
    "http://localhost:8110",
    "http://runtime.org",
    "https://10.1.2.3",
    "https://svc.local",
    "https://runtime.net?a=b",
    "https://x:y@runtime.net",
    "https://runtime.net/a",
    "http://127.1:8110",
    "https://2130706433",
    "https://[::1]",
    "http://127.0.0.1:3000",
  ])
    assert.throws(() => endpoint(address));
});
test("HTTP Agent enforces identity, scopes, expiry, source and version, streams before commit and persists SQLite", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "nexus-"));
  const path = join(root, "agent.db");
  const store = sqlite(path);
  const entered = Promise.withResolvers<void>();
  let unblock = () => {};
  const gate = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  const registry = new Registry().register("PRJ-01", {
    seed: () => ({ n: 0 }),
    async apply(state, command, services) {
      state.n++;
      if (command.type === "fail") throw Error("secret database details");
      if (command.type === "increment") {
        services.emit("你好");
        await gate;
        services.emit("世界");
      }
    },
  });
  const users: Credential[] = ["amy", "ben", "reader", "expired"].map(
    (subject) => ({
      subject,
      token: randomUUID(),
      expires: subject === "expired" ? 1 : Date.now() + 60000,
      projects: ["PRJ-01"],
      write: subject !== "reader",
    }),
  );
  const origin = "http://127.0.0.1:3100";
  const settings = { registry, store, users, host: "", origin };
  const server = agent(settings);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  settings.host = "127.0.0.1:" + addr.port;
  const local = "http://" + settings.host;
  const canonical = "http://127.0.0.1:8110";
  const request = globalThis.fetch;
  const transport = t.mock.method(
    globalThis,
    "fetch",
    (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers);
      headers.set("Origin", origin);
      return request(url.replace(canonical, local), { ...init, headers });
    },
  );
  const signal = AbortSignal.timeout(5000);
  try {
    const [a, b, reader, expired] = users.map(
      (user) => new Real(canonical, user.token),
    );
    const health = await a.health(signal);
    assert.equal(health.name, "AI Nexus Agent");
    assert.equal(health.write, true);
    assert.ok(!health.capabilities.includes("llm"));
    assert.ok(!JSON.stringify(a).includes(users[0].token));
    assert.equal(
      (
        await request(local + "/v1/health", {
          headers: {
            Origin: "https://untrusted.org",
            Authorization: "Bearer " + users[0].token,
          },
        })
      ).status,
      403,
    );
    await assert.rejects(expired.health(signal), /401/);
    await assert.rejects(a.read("PRJ-02", signal), /403/);
    const chunk: string[] = [];
    const opts = {
      signal,
      onChunk: (value: string) => {
        chunk.push(value);
        entered.resolve();
      },
    };
    await assert.rejects(
      reader.execute("PRJ-01", 0, { type: "inc" }, opts),
      /403/,
    );
    // Before discovery the Agent enforces the scope. After discovery no
    // command, including history queries, should leave the browser at all.
    assert.equal((await reader.health(signal)).write, false);
    assert.deepEqual((await reader.read("PRJ-01", signal)).data, { n: 0 });
    const calls = transport.mock.callCount();
    for (const type of ["inc", "$clear", "$reset", "$dataset", "$history"]) {
      await assert.rejects(
        reader.execute("PRJ-01", 0, { type }, opts),
        /只允许查看/,
      );
    }
    assert.equal(transport.mock.callCount(), calls);
    await assert.rejects(
      a.execute("PRJ-01", 0, { type: "fail" }, opts),
      /任务执行失败/,
    );
    const running = a.execute("PRJ-01", 0, { type: "increment" }, opts);
    await Promise.race([entered.promise, running]);
    try {
      await assert.rejects(
        a.execute("PRJ-01", 0, { type: "other" }, opts),
        /429/,
      );
      assert.deepEqual((await a.read("PRJ-01", signal)).data, { n: 0 });
      assert.deepEqual(chunk, ["你好"]);
    } finally {
      unblock();
    }
    const next = await running;
    assert.deepEqual(chunk, ["你好", "世界"]);
    assert.equal(next.version, 1);
    assert.deepEqual(next.data, { n: 1 });
    assert.deepEqual((await b.read("PRJ-01", signal)).data, { n: 0 });
    await assert.rejects(
      a.execute("PRJ-01", 0, { type: "increment" }, opts),
      /409/,
    );
    const another = sqlite(path);
    try {
      assert.deepEqual(await another.read("amy", "PRJ-01"), next);
    } finally {
      await another.close();
    }
    const report = await a.execute(
      "PRJ-01",
      1,
      {
        type: "$history",
        input: { sql: "SELECT type, COUNT(*) AS n FROM records GROUP BY type" },
      },
      opts,
    );
    assert.deepEqual(report.rows, [{ type: "increment", n: 1 }]);
    assert.deepEqual((await a.read("PRJ-01", signal)).rows, report.rows);
    const empty = await a.execute("PRJ-01", 2, { type: "$clear" }, opts);
    assert.equal(empty.rows, undefined);
    assert.equal(empty.history.length, 1);
    assert.equal(empty.history[0].type, "$clear");
    assert.deepEqual(empty.data, { n: 0 });
    const reset = await a.execute("PRJ-01", 3, { type: "$reset" }, opts);
    assert.equal(reset.history[0].type, "$reset");
    assert.equal(reset.version, 4);
  } finally {
    server.close();
    server.closeAllConnections();
    await store.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("Agent drops an interrupted write and never grants access based on CORS alone", async () => {
  const store = sqlite(":memory:");
  const cancelled = Promise.withResolvers<void>();
  const registry = new Registry().register("PRJ-01", {
    seed: () => ({ n: 0 }),
    async apply(state, _command, services) {
      state.n++;
      services.emit("working");
      await once(services.signal, "abort");
      cancelled.resolve();
    },
  });
  const token = randomUUID();
  const origin = "http://127.0.0.1:3100";
  const settings = {
    origin,
    host: "",
    registry,
    store,
    users: [
      {
        subject: "test",
        write: true,
        token,
        projects: ["PRJ-01"] as const,
        expires: Date.now() + 60000,
      },
    ],
  };
  const server = agent(settings);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    settings.host = "127.0.0.1:" + addr.port;
    const url = "http://" + settings.host + "/v1/projects/PRJ-01";
    const signal = AbortSignal.timeout(5000);
    const publicHeaders = { Origin: origin };
    const preflight = await fetch(url, {
      method: "OPTIONS",
      headers: publicHeaders,
      signal,
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(
      (await fetch(url, { headers: publicHeaders, signal })).status,
      401,
    );
    const headers = {
      ...publicHeaders,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    };
    assert.equal(
      (await fetch(url, { method: "POST", headers, body: "{}", signal }))
        .status,
      400,
    );
    const ctl = new AbortController();
    const response = await fetch(url, {
      method: "POST",
      headers,
      signal: AbortSignal.any([signal, ctl.signal]),
      body: JSON.stringify({ version: 0, command: { type: "interrupt" } }),
    });
    assert.equal(response.status, 200);
    assert.match(
      new TextDecoder().decode((await response.body!.getReader().read()).value),
      /working/,
    );
    ctl.abort();
    await Promise.race([
      cancelled.promise,
      once(signal, "abort").then(() => assert.fail("Agent did not cancel")),
    ]);
    assert.equal(await store.read("test", "PRJ-01"), undefined);
  } finally {
    server.close();
    server.closeAllConnections();
    await store.close();
  }
});

test("Agent PostgreSQL adapter uses versioned transactions and audit entries on isolated PGlite", async () => {
  await assert.rejects(postgres("postgresql://remote.invalid/project"), /校验/);
  for (const malformed of [
    "postgresql://remote.invalid/project?sslmode=verify-full&sslmode=disable",
    "postgresql://127.0.0.1/project?host=remote.invalid",
    "postgresql://remote.invalid/project?sslmode=verify-full&ssl=false",
  ])
    await assert.rejects(postgres(malformed), /校验/);
  const db = await PGlite.create();
  const socket = new PGLiteSocketServer({ db, port: 0, host: "127.0.0.1" });
  try {
    await socket.start();
    const store = await postgres(
      "postgresql://postgres:postgres@" + socket.getServerConn() + "/postgres",
    );
    try {
      const registry = new Registry().register("PRJ-06", {
        seed: () => ({ n: 0 }),
        apply(s) {
          s.n++;
        },
      });
      const next = await registry.dispatch(
        registry.initial("PRJ-06"),
        0,
        { type: "count" },
        {
          signal: new AbortController().signal,
          emit() {},
          query: async () => [],
        },
      );
      assert.equal(await store.commit("amy", next), true);
      assert.equal(await store.commit("amy", next), false);
      assert.deepEqual(
        await store.read("amy", "PRJ-06"),
        JSON.parse(JSON.stringify(next)),
      );
      assert.equal(await store.read("ben", "PRJ-06"), undefined);
      await store.audit("amy", "PRJ-06", "read", 200);
    } finally {
      await store.close();
    }
    assert.deepEqual(
      (await db.query("SELECT operation FROM nexus_events ORDER BY operation"))
        .rows,
      [{ operation: "count" }, { operation: "read" }],
    );
  } finally {
    await socket.stop();
    await db.close();
  }
});

test("server-only model, training and probe connections accept only a fixed destination and validate responses", async () => {
  const calls: {
    url: string | undefined;
    auth: string | undefined;
    body: string;
    key: unknown;
  }[] = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    calls.push({
      url: req.url,
      auth: req.headers.authorization,
      body,
      key: req.headers["idempotency-key"],
    });
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/redirect") {
      res.writeHead(307, { Location: "/invalid" });
      res.end();
    } else if (req.url === "/train")
      res.end(JSON.stringify({ jobId: "work-42" }));
    else if (req.url === "/probe") res.end("{}");
    else if (req.url === "/oversize") res.end("X".repeat(300000));
    else if (req.url === "/malformed")
      res.end(JSON.stringify({ error: "upstream details" }));
    else
      res.end(
        JSON.stringify({ choices: [{ message: { content: "已验证响应" } }] }),
      );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr === "object");
    const base = "http://127.0.0.1:" + addr.port;
    const modelToken = randomUUID(),
      workerToken = randomUUID();
    const env = {
      RUNTIME_LLM_URL: base + "/v1/chat/completions",
      RUNTIME_LLM_MODEL: "lesson",
      RUNTIME_LLM_TOKEN: modelToken,
      RUNTIME_TRAIN_URL: base + "/train",
      RUNTIME_TRAIN_TOKEN: workerToken,
      RUNTIME_MILVUS_HEALTH_URL: base + "/probe",
      RUNTIME_MILVUS_HEALTH_TOKEN: workerToken,
    };
    const signal = AbortSignal.timeout(5000);
    const service = integrations(env)(signal, "owner:PRJ-05:3");
    assert.equal(await service.generate!("示例"), "已验证响应");
    assert.equal(calls[0].auth, "Bearer " + modelToken);
    assert.deepEqual(JSON.parse(calls[0].body), {
      model: "lesson",
      stream: false,
      messages: [{ role: "user", content: "示例" }],
    });
    assert.equal(await service.train!({ epochs: 2 }), "work-42");
    assert.equal(calls[1].auth, "Bearer " + workerToken);
    assert.ok(calls[1].key);
    await service.train!({ epochs: 2 });
    assert.equal(calls[2].key, calls[1].key);
    assert.deepEqual(await probes(env)(signal), ["MILVUS 探针正常"]);
    for (const suffix of ["/redirect", "/oversize", "/malformed"]) {
      const api = integrations({ ...env, RUNTIME_LLM_URL: base + suffix })(
        signal,
        "test",
      );
      await assert.rejects(api.generate!("test"), /上游服务|推理返回/);
    }
    assert.equal(
      calls.some((c) => c.url === "/invalid"),
      false,
    );
    for (const url of [
      "http://api.example.org/v1",
      "file:///config",
      "https://name:token@example.org",
      "https://example.org/api?token=t",
    ])
      assert.throws(() => integrations({ ...env, RUNTIME_LLM_URL: url }));
    assert.deepEqual(integrations({})(signal, "test"), {});
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
