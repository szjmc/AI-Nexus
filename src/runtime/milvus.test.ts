import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { milvus } from "../../agent/milvus";
import { rag, visibleDocuments, visibleSamples } from "./rag";
import { cosineSimilarity } from "../lib/search-utils";
import { agent } from "../../agent/server";
import { sqlite } from "../../agent/store";
import { registry } from "./registry";

test("Milvus contract scopes authorized vectors, handles evaluation, rejects foreign results and cleans transient rows", async () => {
  assert.equal(milvus({}), undefined);
  assert.throws(() =>
    milvus({
      RUNTIME_MILVUS_URL: "http://example.org",
      RUNTIME_MILVUS_TOKEN: randomUUID(),
    }),
  );
  type Vector = { id: string; scope: string; vector: number[] };
  const token = randomUUID();
  const rows: Vector[] = [];
  let bad = false,
    inserted = 0,
    queries = 0,
    cleaned = 0;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const request = JSON.parse(body);
    if (
      req.headers.authorization !== "Bearer " + token ||
      request.collectionName !== "nexus_runtime"
    )
      return res.writeHead(403).end();
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/v2/vectordb/entities/insert") {
      for (const row of request.data) {
        if (
          Object.keys(row).sort().join() !== "id,scope,vector" ||
          row.vector.length !== 128
        )
          return res.writeHead(400).end();
        rows.push(row);
        inserted++;
      }
      return res.end(
        JSON.stringify({ code: 0, data: { insertCount: request.data.length } }),
      );
    }
    if (request.filter !== 'scope == "' + rows[0]?.scope + '"')
      return res.writeHead(400).end();
    if (req.url === "/v2/vectordb/entities/delete") {
      rows.length = 0;
      cleaned++;
      return res.end(JSON.stringify({ code: 0 }));
    }
    if (req.url === "/v2/vectordb/entities/search") {
      queries++;
      const data = rows
        .map((r) => ({
          id: bad ? "foreign" : r.id,
          distance: cosineSimilarity(request.data[0], r.vector),
        }))
        .sort((a, b) => b.distance - a.distance)
        .slice(0, request.limit);
      return res.end(JSON.stringify({ code: 0, data }));
    }
    res.writeHead(404).end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    const vectors = milvus({
      RUNTIME_MILVUS_URL: "http://127.0.0.1:" + addr.port,
      RUNTIME_MILVUS_TOKEN: token,
    });
    const s = rag.seed(false);
    const services = {
      vectors,
      signal: AbortSignal.timeout(6000),
      emit() {},
      log() {},
      query: async () => [],
    };
    const ask = {
      type: "ask",
      input: { question: "差旅报销期限", options: { mode: "dense" } },
    };
    await rag.apply(s, ask, services);
    assert.equal(
      inserted,
      visibleDocuments(s).flatMap((d) => d.index.passages).length,
    );
    assert.ok(inserted < s.documents.length);
    assert.equal(s.result?.hits[0].id, "doc1.v1#1");
    assert.equal(rows.length, 0);
    await rag.apply(s, { type: "evaluate" }, services);
    assert.equal(queries, 1 + visibleSamples(s).length);
    assert.equal(cleaned, 2);
    await rag.apply(
      s,
      {
        type: "retrieve",
        input: { question: "差旅", options: { mode: "bm25" } },
      },
      services,
    );
    assert.equal(cleaned, 2);
    bad = true;
    await assert.rejects(async () => rag.apply(s, ask, services), /向量服务/);
    assert.equal(rows.length, 0);
    assert.equal(cleaned, 3);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
test("Agent rejects cross-process contention and releases lock on validation failure or commit", async () => {
  const store = sqlite(":memory:");
  let conflict = true;
  let available = true;
  const acquired: string[] = [],
    released: string[] = [];
  const token = randomUUID(),
    origin = "http://127.0.0.1:3100";
  const settings = {
    store,
    registry,
    origin,
    host: "",
    users: [
      {
        subject: "alice",
        token,
        projects: ["PRJ-01"] as const,
        expires: Date.now() + 10000,
        write: true,
      },
    ],
    locks: {
      async ping() {
        return available;
      },
      async acquire(id: string) {
        if (conflict) return null;
        acquired.push(id);
        return async () => {
          released.push(id);
        };
      },
    },
  };
  const server = agent(settings);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== "string");
    settings.host = "127.0.0.1:" + addr.port;
    const base = "http://" + settings.host + "/v1/";
    const headers = {
      Origin: origin,
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    };
    const send = (version: number) =>
      fetch(base + "projects/PRJ-01", {
        headers,
        method: "POST",
        body: JSON.stringify({ version, command: { type: "$reset" } }),
      });
    assert.equal((await send(0)).status, 429);
    conflict = false;
    assert.equal((await send(5)).status, 409);
    assert.match(await (await send(0)).text(), /"version":1/);
    assert.deepEqual(acquired, ["alice:PRJ-01", "alice:PRJ-01"]);
    assert.deepEqual(released, acquired);
    available = false;
    assert.equal((await fetch(base + "health", { headers })).status, 503);
  } finally {
    server.close();
    server.closeAllConnections();
    await store.close();
  }
});
