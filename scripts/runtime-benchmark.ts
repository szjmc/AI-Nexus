// Local algorithm timing. No browser, network, external model or persistence included.
import assert from "node:assert/strict";
import { buildIndex, retrieve } from "../src/runtime/search";
import { registry } from "../src/runtime/registry";
import { query } from "../src/runtime/sql";
import { checkSize } from "../src/runtime/core";
import type { RagState } from "../src/runtime/rag";
import { version } from "node:process";
async function run() {
  const text = Array.from(
    { length: 850 },
    (_, i) =>
      "第" +
      (i + 1) +
      "条　技术服务组提交工单前，应按规定确认设备编号、问题现象和责任部门。处理完成后由值班主管验收并关闭工单。",
  ).join("\n");
  const source = text + "\n差旅报销期限为30天。";
  const before = performance.now();
  const index = buildIndex(source, "sample");
  const indexed = performance.now() - before;
  const times: number[] = [];
  for (let i = 0; i < 55; i++) {
    const res = retrieve(
      [index],
      i % 2 ? "差旅报销期限" : "责任部门和设备编号",
    );
    assert.ok(res.hits.length);
    if (i >= 5) times.push(res.ms);
  }
  times.sort((a, b) => a - b);
  const services = { query, signal: AbortSignal.timeout(20000), emit() {} };
  const initial = registry.initial("PRJ-01");
  const calculated = await registry.dispatch(
    initial,
    0,
    { type: "evaluate" },
    services,
  );
  const report = (calculated.data as RagState).reports[0];
  const stats = {
    node: version,
    characters: source.length,
    passages: index.passages.length,
    bytes: checkSize(index),
    indexMs: indexed,
    warmup: 5,
    iterations: times.length,
    p50Ms: times[24],
    p95Ms: times[47],
    golden: { count: report.rows.length, k: report.k, means: report.means },
  };
  console.log(JSON.stringify(stats, null, 2));
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
