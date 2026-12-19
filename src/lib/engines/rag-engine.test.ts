import assert from "node:assert/strict";
import test from "node:test";
import {
  chunkDocument,
  DEFAULT_PROMPT_TEMPLATE,
  runRagPipeline,
  type RagConfig,
} from "./rag-engine";

const documentText = `# Alpha retrieval\n\nVector search uses embeddings and cosine similarity to retrieve semantically related passages. Dense retrieval can find paraphrases, while lexical search is useful for exact identifiers.\n\n# Beta operations\n\nThe operations section describes deployment approvals, audit trails, and incident response procedures. It is intentionally not about vector search.`;

const config: RagConfig = {
  chunkStrategy: "heading",
  chunkSize: 240,
  chunkOverlap: 0,
  embeddingModel: "bge-m3-sim",
  retrievalMode: "hybrid",
  hybridAlpha: 0.6,
  rrfK: 60,
  fusionMethod: "rrf",
  enableQueryRewrite: false,
  enableReranker: false,
  topK: 2,
  scoreThreshold: 0,
  promptTemplate: DEFAULT_PROMPT_TEMPLATE,
  documentName: "evaluation-fixture.md",
};

test("RAG only exposes ground-truth retrieval metrics when labels exist", () => {
  const chunks = chunkDocument(documentText, config);
  assert.equal(chunks.length, 2);
  assert.equal(chunks[0].source, "evaluation-fixture.md");

  const unlabelled = runRagPipeline(documentText, "vector search embeddings", config);
  assert.equal(unlabelled.metrics.contextPrecision, null);
  assert.equal(unlabelled.metrics.contextRecall, null);
  assert.equal(unlabelled.metrics.mrr, null);
  assert.equal(unlabelled.metrics.ndcgAtK, null);
  assert.equal(unlabelled.metrics.faithfulness, null);
  assert.equal(unlabelled.metrics.answerRelevancy, null);

  const labelled = runRagPipeline(documentText, "vector search embeddings", config, [chunks[0].id]);
  const relevantRetrieved = labelled.finalContext.filter((item) => item.chunk.id === chunks[0].id).length;
  assert.equal(labelled.metrics.evaluationLabels, 1);
  assert.equal(labelled.metrics.contextPrecision, relevantRetrieved / config.topK);
  assert.equal(labelled.metrics.contextRecall, relevantRetrieved);
  assert.ok((labelled.metrics.ndcgAtK ?? -1) >= 0 && (labelled.metrics.ndcgAtK ?? 2) <= 1);
});

test("hybrid RRF contributions use the configured standard formula", () => {
  const alpha = 0.35;
  const rrfK = 17;
  const result = runRagPipeline(documentText, "vector search embeddings", {
    ...config,
    hybridAlpha: alpha,
    rrfK,
  });

  assert.ok(result.fusedTop.length > 0);
  for (const item of result.fusedTop) {
    assert.equal(item.denseRrfContribution, alpha / (rrfK + item.denseRank));
    assert.equal(item.bm25RrfContribution, (1 - alpha) / (rrfK + item.bm25Rank));
    assert.equal(item.fusedScore, Number((item.denseRrfContribution + item.bm25RrfContribution).toFixed(8)));
  }
  assert.ok(Number.isFinite(result.metrics.totalLatencyMs));
  assert.ok(result.metrics.totalLatencyMs >= 0);
  assert.ok(result.stages.every((stage) => stage.durationMs >= 0));
});
