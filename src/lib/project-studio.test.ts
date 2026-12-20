import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { PROJECTS_SEED } from "../db/seed-data/projects";
import {
  plan,
  progress,
  stage,
  stages,
  supplemental,
  type Project,
} from "./project-studio";
import { schema, setup, insert } from "./project-schema";
import { contracts, simulateIncident } from "./project-fixtures";
import { traces, examples, coreComponents } from "./project-examples";

const init = createRequire(import.meta.url)("sql.js");
test("all project schemas and cross-module references resolve", async () => {
  const sql = await init();
  assert.equal(PROJECTS_SEED.length, 6);
  for (const [id, seed] of PROJECTS_SEED.entries()) {
    const p = { ...seed, id } as unknown as Project;
    const tables = schema(p),
      db = new sql.Database();
    try {
      db.exec(setup(tables));
      assert.equal(db.exec("PRAGMA foreign_key_check").length, 0);
      assert.ok(db.exec(plan(p).query)[0].values.length, p.code);
      const t = tables[0];
      db.exec(insert(t, 2));
      db.exec("DELETE FROM " + t.name + " WHERE id=2");
      assert.throws(() => db.exec("SELECT * FROM missing_table"));
    } finally {
      db.close();
    }
    const spec = p.specJson;
    const [layer, component] = coreComponents[p.code];
    assert.ok(spec.archLayers[layer].components[component]);
    for (const api of spec.apis) assert.ok(contracts[api.path], api.path);
    for (const path of traces[p.code]) {
      assert.ok(spec.apis[path.api]);
      for (const [l, c] of path.steps)
        assert.ok(spec.archLayers[l].components[c], p.code);
    }
    for (const [a, t] of plan(p).links) {
      assert.ok(spec.apis[a]);
      assert.ok(tables[t]);
    }
    assert.ok(examples[p.code].source);
    const titles = seed.tasks.map((t) => t.title);
    titles.push(...supplemental(p, titles).map((t) => t.title));
    assert.equal(new Set(titles.map(stage)).size, stages.length);
    assert.deepEqual(supplemental(p, titles), []);
  }
});
test("only completed tasks count and paused work remains visible", () => {
  const state = progress([
    { title: "测试验证 · 压测", status: "paused" },
    { title: "业务分析 · 目标", status: "done" },
  ]);
  assert.equal(state.currentPhase, "测试验证");
  assert.equal(state.progressPct, 50);
  assert.equal(state.started, true);
});

test("simulated fixes change the observable outcome for every case", () => {
  for (const id of [...PROJECTS_SEED.map((p) => p.code), "SSE"]) {
    const n = id === "PRJ-04" ? 130 : 8;
    assert.notEqual(
      simulateIncident(id, false, n),
      simulateIncident(id, true, n),
    );
  }
  assert.match(simulateIncident("PRJ-03", true, 6), /写入 1 次/);
});

import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { features, initial, run } from "./evidence";
const pack = JSON.parse(readFileSync("public/studio/rag.json", "utf8"));
test("PRJ-01 requirements resolve to distinct FastAPI operations, tables, source and tests", () => {
  const api = JSON.parse(pack.files["openapi.json"]);
  assert.equal(new Set(features.map((f) => f.req)).size, features.length);
  assert.equal(
    Object.values(api.paths).flatMap((x) => Object.keys(x as object)).length,
    features.length,
  );
  for (const f of features) {
    assert.ok(
      api.paths[f.path][f.method.toLowerCase()].operationId.startsWith(
        f.id + "_",
      ),
    );
    assert.ok(pack.files["main.py"].includes("def " + f.id + "("));
    assert.ok(pack.files["test_flow.py"].includes("def " + f.test + "("));
    for (const t of f.tables) assert.ok(pack.tables[t]);
  }
  for (const t of Object.keys(pack.tables))
    assert.ok(
      features.some((f) => f.tables.includes(t)),
      t,
    );
  for (const name of [
    "main.py",
    "repository.py",
    "models.py",
    "retrieval.py",
    "worker.py",
    "auth.py",
    "test_flow.py",
  ])
    assert.equal(
      pack.files[name],
      readFileSync("reference/rag/" + name, "utf8")
        .replace(/^\uFEFF/, "")
        .replaceAll("\r\n", "\n"),
    );
});
test("PRJ-01 install exported PostgreSQL DDL inside disposable PGlite", async () => {
  const db = new PGlite();
  try {
    await db.exec(pack.files["001.sql"]);
    const result = await db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname='public'",
    );
    assert.deepEqual(
      result.rows.map((x) => x.tablename).sort(),
      Object.keys(pack.tables).sort(),
    );
    await assert.rejects(
      db.exec(
        "INSERT INTO departments (tenant_id,name) VALUES (999,'missing')",
      ),
    );
  } finally {
    await db.close();
  }
});
test("PRJ-01 role and version boundaries", () => {
  const s = initial();
  function call(id: string, uid: number, x = {}) {
    const f = features.find((t) => t.id === id)!;
    return run(s, f, uid, { ...f.input, ...x });
  }
  assert.throws(() => call("upload", 3), /403/);
  assert.throws(() => call("grant", 1, { user_id: 5 }), /404/);
  assert.throws(() => call("ask", 3, { k: 11 }), /422/);
  assert.deepEqual(call("evaluate", 4), { ranks: [1, 1] });
  call("ask", 3);
  assert.deepEqual(call("cite", 3), { "2": "差旅报销期限为30天" });
  assert.throws(() => call("cite", 5), /404/);
  call("replace", 2);
  assert.deepEqual(call("cite", 3), {});
  assert.deepEqual(call("evaluate", 4), { ranks: [0, 0] });
  assert.match(JSON.stringify(call("ask", 5)), /60天/);
  assert.match(
    JSON.stringify(call("ask", 3, { question: "薪酬" })),
    /没有可用证据/,
  );
  call("grant", 1);
  assert.match(JSON.stringify(call("ask", 3, { question: "薪酬" })), /财务/);
});
