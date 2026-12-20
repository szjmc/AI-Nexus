import assert from "node:assert/strict";
import test from "node:test";
import { traceArchitecture } from "./architecture-trace";

const nodes = ["input", "a", "b", "output"].map(id => ({
  id, data: { kind: ["a", "b"].includes(id) ? "technology" : id },
}));
const edge = (source: string, target: string) => ({ source, target });

test("disabling a serial component breaks the only route without modifying the design", () => {
  const edges = [edge("input", "a"), edge("a", "b"), edge("b", "output")];
  assert.deepEqual(traceArchitecture(nodes, edges, "b").path, []);
  assert.deepEqual(traceArchitecture(nodes, edges).path, ["input", "a", "b", "output"]);
});

test("an alternate path remains available", () => {
  const edges = ["a", "b"].flatMap(id => [edge("input", id), edge(id, "output")]);
  assert.deepEqual(traceArchitecture(nodes, edges, "a").path, ["input", "b", "output"]);
  assert.deepEqual(traceArchitecture(nodes, edges).disconnected, []);
});

test("cycles, reversed links and missing nodes cannot establish a route", () => {
  const edges = [edge("input", "a"), edge("a", "b"), edge("b", "a"), edge("output", "b"),
    edge("a", "missing"), edge("missing", "output")];
  assert.deepEqual(traceArchitecture(nodes, edges), { path: [], disconnected: ["a", "b"] });
  assert.deepEqual(traceArchitecture([], []), { path: [], disconnected: [] });
});
