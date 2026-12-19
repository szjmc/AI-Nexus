import test from "node:test";
import assert from "node:assert/strict";
import {
  computeDomainClusterFrames,
  computeDomainPanoramaSummaries,
  computeGraphLayout,
  exploredNodeDistances,
  exploredNodeSlugs,
  findShortestGraphPath,
  effectiveSemanticZoomLevel,
  getSemanticZoomLevel,
  GRAPH_NODE_LAYOUT_METRICS,
  GRAPH_NODE_LAYOUT_SIZE,
  matchesGraphNodeFilters,
  normalizeKnowledgeGraphResponse,
  normalizeStableId,
  validateGraphDomainAssignments,
  type GraphDomain,
  type GraphNode,
  type GraphRelation,
} from "@/lib/knowledge-graph";

const domains: GraphDomain[] = [{ id: 7, slug: "llm", name: "LLM", color: "#615eae", sortOrder: 1 }];
const nodes: GraphNode[] = [
  { id: 1, domainId: 7, topicId: 1, topicDomainId: 7, slug: "tokens", title: "Tokens", enTitle: "Tokens", aliases: [], tags: [], summary: "", difficulty: "beginner", estimatedMinutes: 10, isCore: true, hasLab: false, labRoute: null, domainSlug: "llm", domainName: "LLM", domainColor: "#615eae", domainOrder: 1, masteryLevel: "unlearned", masteryScore: 0, quizPassed: false, labCompleted: false, taskCompleted: false, lastStudiedAt: null },
  { id: 2, domainId: 7, topicId: 2, topicDomainId: 7, slug: "model", title: "Model", enTitle: "Model", aliases: ["LM"], tags: [], summary: "", difficulty: "intermediate", estimatedMinutes: 20, isCore: false, hasLab: true, labRoute: "/labs/ml", domainSlug: "llm", domainName: "LLM", domainColor: "#615eae", domainOrder: 1, masteryLevel: "aware", masteryScore: 35, quizPassed: false, labCompleted: false, taskCompleted: false, lastStudiedAt: null },
  { id: 3, domainId: 7, topicId: 3, topicDomainId: 7, slug: "rag", title: "RAG", enTitle: "Retrieval Augmented Generation", aliases: [], tags: [], summary: "", difficulty: "advanced", estimatedMinutes: 30, isCore: true, hasLab: true, labRoute: "/labs/rag", domainSlug: "llm", domainName: "LLM", domainColor: "#615eae", domainOrder: 1, masteryLevel: "understood", masteryScore: 62, quizPassed: true, labCompleted: false, taskCompleted: false, lastStudiedAt: null },
  { id: 4, domainId: 7, topicId: 4, topicDomainId: 7, slug: "search", title: "Search", enTitle: "Search", aliases: [], tags: [], summary: "", difficulty: "beginner", estimatedMinutes: 15, isCore: false, hasLab: false, labRoute: null, domainSlug: "llm", domainName: "LLM", domainColor: "#615eae", domainOrder: 1, masteryLevel: "unlearned", masteryScore: 0, quizPassed: false, labCompleted: false, taskCompleted: false, lastStudiedAt: null },
];
const relations: GraphRelation[] = [
  { id: 10, sourceNodeId: 1, targetNodeId: 2, relationType: "prerequisite", description: "tokens support models", weight: 1, createdAt: "" },
  { id: 11, sourceNodeId: 2, targetNodeId: 3, relationType: "dependency", description: "model dependency", weight: 1, createdAt: "" },
  { id: 12, sourceNodeId: 3, targetNodeId: 4, relationType: "comparison", description: "", weight: 1, createdAt: "" },
];

function assertNoNodeOverlap(positions: Map<number, { x: number; y: number }>, dataset: GraphNode[], layoutName: string, nodeSize: { width: number; height: number } = GRAPH_NODE_LAYOUT_SIZE) {
  for (let leftIndex = 0; leftIndex < dataset.length; leftIndex++) {
    const left = dataset[leftIndex];
    const leftPoint = positions.get(left.id)!;
    for (let rightIndex = leftIndex + 1; rightIndex < dataset.length; rightIndex++) {
      const right = dataset[rightIndex];
      const rightPoint = positions.get(right.id)!;
      const separated = leftPoint.x + nodeSize.width <= rightPoint.x
        || rightPoint.x + nodeSize.width <= leftPoint.x
        || leftPoint.y + nodeSize.height <= rightPoint.y
        || rightPoint.y + nodeSize.height <= leftPoint.y;
      assert.ok(separated, `${layoutName} overlaps ${left.slug} and ${right.slug}`);
    }
  }
}

test("semantic zoom thresholds use hysteresis and respect density caps", () => {
  assert.equal(getSemanticZoomLevel(0.2, "overview"), "overview");
  assert.equal(getSemanticZoomLevel(1.04, "overview"), "browse");
  assert.equal(getSemanticZoomLevel(0.94, "browse"), "browse", "small reversals near the first threshold do not flash back to overview");
  assert.equal(getSemanticZoomLevel(0.89, "browse"), "overview");
  assert.equal(getSemanticZoomLevel(1.9, "overview"), "focus", "a zoom jump can advance through multiple levels");
  assert.equal(getSemanticZoomLevel(1.26, "focus"), "read");
  assert.equal(effectiveSemanticZoomLevel("focus", "reading"), "read");
  assert.equal(effectiveSemanticZoomLevel("focus", "overview"), "overview");
  assert.equal(effectiveSemanticZoomLevel("read", "detailed"), "read");
});

test("every graph layout stays collision-free at every content density and direction", () => {
  const layoutCases = [
    ["network", "LR"], ["clusters", "LR"], ["hierarchy", "LR"], ["hierarchy", "TB"],
    ["evolution", "LR"], ["local", "LR"], ["local", "TB"],
  ] as const;
  for (const [density, metrics] of Object.entries(GRAPH_NODE_LAYOUT_METRICS)) {
    for (const [layout, direction] of layoutCases) {
      const positions = computeGraphLayout(layout, nodes, relations, domains, "model", direction, metrics);
      assert.equal(positions.size, nodes.length, `${layout}/${direction}/${density} positions every input node`);
      assertNoNodeOverlap(positions, nodes, `${layout}/${direction}/${density}`, metrics);
    }
  }
});

test("relationship paths keep stored direction and only make comparison edges mutual", () => {
  assert.deepEqual(findShortestGraphPath("tokens", "rag", nodes, relations, ["prerequisite", "dependency"], "relations"), {
    nodeSlugs: ["tokens", "model", "rag"], relationIds: [10, 11],
  });
  assert.equal(findShortestGraphPath("rag", "tokens", nodes, relations, ["prerequisite", "dependency"], "relations"), null);
  assert.deepEqual(findShortestGraphPath("search", "rag", nodes, relations, ["comparison"], "relations"), {
    nodeSlugs: ["search", "rag"], relationIds: [12],
  });
});

test("dependency path excludes unrelated relation types", () => {
  assert.equal(findShortestGraphPath("tokens", "search", nodes, relations, ["prerequisite", "dependency", "comparison"], "dependencies"), null);
});

test("exploration adds only neighbors of explicitly expanded nodes", () => {
  assert.deepEqual([...exploredNodeSlugs("tokens", ["tokens"], nodes, relations)].sort(), ["model", "tokens"]);
  assert.deepEqual([...exploredNodeSlugs("tokens", ["tokens", "model"], nodes, relations)].sort(), ["model", "rag", "tokens"]);
});

test("a local exploration stays within one or two real relationship hops", () => {
  const distances = exploredNodeDistances("tokens", ["tokens", "model", "rag"], nodes, relations, 2);
  assert.deepEqual([...distances.entries()].sort((a, b) => a[1] - b[1]), [["tokens", 0], ["model", 1], ["rag", 2]]);
  assert.equal(distances.has("search"), false, "a two-hop node is not allowed to expand a third hop");
});

test("filters use normalized numeric domain IDs and stored node attributes", () => {
  assert.equal(matchesGraphNodeFilters(nodes[2], { domainId: 7, difficulty: "advanced", mastery: "understood", coreOnly: true, labOnly: true, relationTypes: [] }), true);
  assert.equal(matchesGraphNodeFilters(nodes[2], { domainId: 8, difficulty: "", mastery: "", coreOnly: false, labOnly: false, relationTypes: [] }), false);
  assert.equal(matchesGraphNodeFilters(nodes[0], { domainId: null, difficulty: "advanced", mastery: "", coreOnly: false, labOnly: false, relationTypes: [] }), false);
});

test("stable database IDs normalize to positive integers only", () => {
  assert.equal(normalizeStableId(" 7 "), 7);
  assert.equal(normalizeStableId(7), 7);
  for (const invalid of [null, undefined, 0, -2, 1.5, Number.MAX_SAFE_INTEGER + 1, "7.0", "domain-7"]) {
    assert.equal(normalizeStableId(invalid), null);
  }
});

test("API graph normalization keeps numeric foreign keys and validates domain and topic ownership", () => {
  const payload = {
    domains: [{ ...domains[0], id: "7" }],
    nodes: nodes.slice(0, 2).map((node) => ({ ...node, id: String(node.id), domainId: "7", topicId: String(node.topicId), topicDomainId: "7" })),
    relations: [{ ...relations[0], id: "10", sourceNodeId: "1", targetNodeId: "2" }],
    paths: [{ id: "1", slug: "starter", title: "Starter" }],
    pathNodeMap: { starter: ["1", "2"] },
  };
  const normalized = normalizeKnowledgeGraphResponse(payload);
  assert.equal(normalized.domains[0].id, 7);
  assert.equal(normalized.nodes[0].domainId, 7);
  assert.equal(normalized.nodes[0].topicId, 1);
  assert.deepEqual(normalized.paths[0].nodeIds, [1, 2]);
  assert.deepEqual(validateGraphDomainAssignments(normalized.domains, normalized.nodes), []);

  const mismatched = structuredClone(payload);
  mismatched.nodes[0].topicDomainId = "8";
  assert.throws(() => normalizeKnowledgeGraphResponse(mismatched), /领域归属校验失败/);
});

test("API graph normalization rejects dangling real relation endpoints instead of hiding them", () => {
  const payload = {
    domains,
    nodes: nodes.slice(0, 2),
    relations: [{ ...relations[0], targetNodeId: 99 }],
    paths: [],
    pathNodeMap: {},
  };
  assert.throws(() => normalizeKnowledgeGraphResponse(payload), /关系端点校验失败/);
});

test("all five graph layouts position every supplied node deterministically without overlap", () => {
  for (const layout of ["network", "hierarchy", "clusters", "evolution", "local"] as const) {
    const first = computeGraphLayout(layout, nodes, relations, domains, "model");
    const second = computeGraphLayout(layout, nodes, relations, domains, "model");
    assert.equal(first.size, nodes.length, `${layout} positions every node`);
    for (const node of nodes) {
      assert.deepEqual(first.get(node.id), second.get(node.id), `${layout} stable position for ${node.slug}`);
      assert.ok(Number.isFinite(first.get(node.id)?.x) && Number.isFinite(first.get(node.id)?.y));
    }
    assertNoNodeOverlap(first, nodes, layout);
  }
});

test("dependency layering follows stored direction horizontally and vertically", () => {
  const leftToRight = computeGraphLayout("hierarchy", nodes, relations, domains, "tokens", "LR");
  const topToBottom = computeGraphLayout("hierarchy", nodes, relations, domains, "tokens", "TB");
  assert.ok(leftToRight.get(1)!.x < leftToRight.get(2)!.x);
  assert.ok(leftToRight.get(2)!.x < leftToRight.get(3)!.x);
  assert.ok(topToBottom.get(1)!.y < topToBottom.get(2)!.y);
  assert.ok(topToBottom.get(2)!.y < topToBottom.get(3)!.y);
  assertNoNodeOverlap(leftToRight, nodes, "hierarchy LR");
  assertNoNodeOverlap(topToBottom, nodes, "hierarchy TB");
});

test("hierarchy condenses directed cycles into one bounded strongly connected layer", () => {
  const cyclicRelations = [...relations, { id: 13, sourceNodeId: 3, targetNodeId: 1, relationType: "prerequisite", description: "cycle fixture", weight: 1, createdAt: "" }];
  const positions = computeGraphLayout("hierarchy", nodes, cyclicRelations, domains, "", "LR");
  assert.equal(positions.get(1)!.x, positions.get(2)!.x);
  assert.equal(positions.get(2)!.x, positions.get(3)!.x);
  assert.ok(Math.max(...[1, 2, 3, 4].map((id) => positions.get(id)!.x)) < 700, "a cycle cannot inflate ranks across the graph");
  assertNoNodeOverlap(positions, nodes, "cyclic hierarchy");
});

test("wide hierarchy layers pack into readable lanes and large cycles stay compact", () => {
  const wideNodes = Array.from({ length: 70 }, (_, index) => ({
    ...nodes[0],
    id: index + 1,
    slug: `wide-${index + 1}`,
    title: `Wide node ${index + 1}`,
  }));
  const fanRelations: GraphRelation[] = wideNodes.slice(1).map((node, index) => ({
    id: index + 1,
    sourceNodeId: wideNodes[0].id,
    targetNodeId: node.id,
    relationType: "prerequisite",
    description: "fan-out fixture",
    weight: 1,
    createdAt: "",
  }));
  const cycleRelations: GraphRelation[] = wideNodes.map((node, index) => ({
    id: index + 100,
    sourceNodeId: node.id,
    targetNodeId: wideNodes[(index + 1) % wideNodes.length].id,
    relationType: "dependency",
    description: "large cycle fixture",
    weight: 1,
    createdAt: "",
  }));
  for (const direction of ["LR", "TB"] as const) {
    const fanPositions = computeGraphLayout("hierarchy", wideNodes, fanRelations, domains, "", direction);
    assertNoNodeOverlap(fanPositions, wideNodes, `wide hierarchy ${direction}`);
    const fanWidth = Math.max(...wideNodes.map((node) => fanPositions.get(node.id)!.x + GRAPH_NODE_LAYOUT_SIZE.width)) - Math.min(...wideNodes.map((node) => fanPositions.get(node.id)!.x));
    const fanHeight = Math.max(...wideNodes.map((node) => fanPositions.get(node.id)!.y + GRAPH_NODE_LAYOUT_SIZE.height)) - Math.min(...wideNodes.map((node) => fanPositions.get(node.id)!.y));
    assert.ok(direction === "LR" ? fanHeight <= 2400 : fanWidth <= 2400, `${direction} fan-out is bounded on its cross axis`);

    const cyclePositions = computeGraphLayout("hierarchy", wideNodes, cycleRelations, domains, "", direction);
    assertNoNodeOverlap(cyclePositions, wideNodes, `large cyclic hierarchy ${direction}`);
    const cycleWidth = Math.max(...wideNodes.map((node) => cyclePositions.get(node.id)!.x + GRAPH_NODE_LAYOUT_SIZE.width)) - Math.min(...wideNodes.map((node) => cyclePositions.get(node.id)!.x));
    const cycleHeight = Math.max(...wideNodes.map((node) => cyclePositions.get(node.id)!.y + GRAPH_NODE_LAYOUT_SIZE.height)) - Math.min(...wideNodes.map((node) => cyclePositions.get(node.id)!.y));
    assert.ok(cycleWidth <= 2400 && cycleHeight <= 2400, `${direction} keeps a large strongly connected component compact`);
  }
});

test("domain frames count only actual nodes and stored internal/cross-domain relations", () => {
  const mathDomain: GraphDomain = { id: 2, slug: "math", name: "Math", color: "#2878c7", sortOrder: 0 };
  const externalNode: GraphNode = { ...nodes[0], id: 5, domainId: mathDomain.id, topicId: 5, topicDomainId: mathDomain.id, slug: "vectors", title: "Vectors", domainSlug: mathDomain.slug, domainName: mathDomain.name, domainColor: mathDomain.color, domainOrder: mathDomain.sortOrder };
  const fixtureNodes = [...nodes, externalNode];
  const fixtureRelations = [...relations, { id: 14, sourceNodeId: 1, targetNodeId: 5, relationType: "application", description: "actual cross-domain fixture", weight: 1, createdAt: "" }];
  const fixtureDomains = [mathDomain, ...domains];
  const positions = computeGraphLayout("network", fixtureNodes, fixtureRelations, fixtureDomains, "");
  const frames = computeDomainClusterFrames(fixtureNodes, fixtureRelations, fixtureDomains, positions);
  assert.equal(frames.length, 2);
  assert.deepEqual(frames.map(({ id, nodeCount, internalRelationCount, crossDomainRelationCount }) => ({ id, nodeCount, internalRelationCount, crossDomainRelationCount })), [
    { id: 2, nodeCount: 1, internalRelationCount: 0, crossDomainRelationCount: 1 },
    { id: 7, nodeCount: 4, internalRelationCount: 3, crossDomainRelationCount: 1 },
  ]);
  assert.throws(
    () => computeDomainClusterFrames(fixtureNodes, [...fixtureRelations, { ...fixtureRelations[0], id: 99, targetNodeId: 999 }], fixtureDomains, positions),
    /指向未布局节点/,
  );
  const missingPosition = new Map(positions);
  missingPosition.delete(fixtureNodes[0].id);
  assert.throws(() => computeDomainClusterFrames(fixtureNodes, fixtureRelations, fixtureDomains, missingPosition), /缺少有效布局坐标/);
  assert.throws(() => computeDomainClusterFrames([{ ...fixtureNodes[0], domainId: 999 }], [], fixtureDomains, positions), /未知 domainId=999/);
});

test("domain panorama joins real nodes and relation endpoints by stable domain ID", () => {
  const mathDomain: GraphDomain = { id: 2, slug: "math", name: "Math", color: "#2878c7", sortOrder: 0 };
  const vectorNode: GraphNode = {
    ...nodes[0],
    id: 5,
    domainId: mathDomain.id,
    topicId: 5,
    topicDomainId: mathDomain.id,
    slug: "vectors",
    title: "Vectors",
    domainSlug: mathDomain.slug,
    domainName: mathDomain.name,
    domainColor: mathDomain.color,
    domainOrder: mathDomain.sortOrder,
  };
  const fixtureNodes = [nodes[0], nodes[1], vectorNode];
  const crossDomainRelation: GraphRelation = {
    id: 14,
    sourceNodeId: nodes[0].id,
    targetNodeId: vectorNode.id,
    relationType: "application",
    description: "stored cross-domain relation",
    weight: 1,
    createdAt: "",
  };
  const summaries = computeDomainPanoramaSummaries([mathDomain, ...domains], fixtureNodes, [relations[0], crossDomainRelation]);
  const math = summaries.find((summary) => summary.id === mathDomain.id)!;
  const llm = summaries.find((summary) => summary.id === domains[0].id)!;

  assert.deepEqual(math.nodes.map((node) => node.title), ["Vectors"]);
  assert.equal(math.internalRelationCount, 0);
  assert.equal(math.crossDomainRelationCount, 1);
  assert.deepEqual(math.connections, [{ domainId: 7, domainName: "LLM", domainColor: "#615eae", relationCount: 1 }]);
  assert.deepEqual(math.crossDomainRelations.map(({ relation, source, target }) => ({
    relationId: relation.id,
    source: source.title,
    target: target.title,
  })), [{ relationId: 14, source: "Tokens", target: "Vectors" }]);
  assert.equal(llm.internalRelations[0].relation.id, relations[0].id);
  assert.equal(llm.internalRelations[0].source.title, "Tokens");
  assert.equal(llm.internalRelations[0].target.title, "Model");
  assert.equal(summaries.reduce((sum, summary) => sum + summary.crossDomainRelationCount, 0) / 2, 1);
});

test("domain panorama reports filtered empty domains and rejects unknown nodes or dangling relations", () => {
  const emptySummaries = computeDomainPanoramaSummaries([domains[0]], [], []);
  assert.equal(emptySummaries[0].nodeCount, 0);
  assert.equal(emptySummaries[0].internalRelationCount, 0);
  assert.equal(emptySummaries[0].crossDomainRelationCount, 0);
  assert.deepEqual(emptySummaries[0].nodes, []);

  assert.throws(
    () => computeDomainPanoramaSummaries(domains, [{ ...nodes[0], domainId: 999 }], []),
    /未知 domainId=999/,
  );
  assert.throws(
    () => computeDomainPanoramaSummaries(domains, [nodes[0]], [relations[0]]),
    /指向未显示节点/,
  );
});
