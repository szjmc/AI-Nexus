import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeDependencies } from "./graph";
test("sorts prerequisites and excludes missing external dependencies", () => {
  const graph = analyzeDependencies(["b", "a", "c"], [{ source: "a", target: "b" }, { source: "external", target: "c" }], new Set());
  assert.ok(graph.order.indexOf("a") < graph.order.indexOf("b"));
  assert.deepEqual(graph.available, ["a"]);
  assert.deepEqual(graph.missing.c, ["external"]);
  assert.deepEqual(analyzeDependencies(["a", "b"], [{ source: "a", target: "b" }], new Set(["a"])).available, ["b"]);
});
test("reports cycles and affected nodes instead of recommending them", () => {
  const graph = analyzeDependencies(["a", "b", "c"], [{ source: "a", target: "b" }, { source: "b", target: "a" }, { source: "b", target: "c" }], new Set());
  assert.deepEqual(graph.cycleOrBlocked, ["a", "b", "c"]);
  assert.deepEqual(graph.available, []);
});
