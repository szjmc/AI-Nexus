import { test } from "node:test";
import assert from "node:assert/strict";
import { query } from "./sql";

const rows = [
  { name: "欧阳", dept: "研发", score: 6 },
  { name: "徐", dept: "财务", score: 8 },
  { name: "田", dept: "研发", score: 2 },
];
test("SQLite WASM aggregates, ordering and parameter binding", async () => {
  assert.deepEqual(
    await query(
      rows,
      "SELECT dept, COUNT(*) AS n, AVG(score) AS average FROM records GROUP BY dept ORDER BY n DESC",
      [],
    ),
    [
      { dept: "研发", n: 2, average: 4 },
      { dept: "财务", n: 1, average: 8 },
    ],
  );
  assert.deepEqual(
    await query(
      rows,
      "SELECT name FROM records WHERE dept LIKE ? AND score >= ? ORDER BY score DESC LIMIT ?",
      ["研%", 1, 1],
    ),
    [{ name: "欧阳" }],
  );
  assert.deepEqual(
    await query([], "SELECT count(*) AS n FROM records WHERE dept = ?", [
      "研发",
    ]),
    [{ n: 0 }],
  );
  assert.deepEqual(
    await query(rows, "SELECT * FROM records WHERE dept = ?", ["' OR '1'='1"]),
    [],
  );
});
test("SQLite rejects unbound values, field injection and arbitrary statements", async () => {
  for (const sql of [
    "select name from accounts",
    "select * from records; DROP TABLE records",
    "select missing from records",
    "select (select 1) from records",
    "select * from records where dept='研发'",
    "select * from records where dept = ?",
    "select * from records limit 201",
    "select sqlite_version() from records",
    "select * from records UNION ALL SELECT * FROM records",
  ]) {
    await assert.rejects(query(rows, sql, []));
  }
  await assert.rejects(
    query([{ "x);drop table records": 1 }], "select * from records", []),
  );
  await assert.rejects(
    query([{ value: Infinity }], "select * from records", []),
  );
});
