/**
 * Real Vector Embedding, PCA (2D/3D eigen-decomposition via power iteration),
 * similarity metric comparison, and HNSW hierarchical graph simulation engine.
 */

import {
  computeTextEmbedding,
  cosineSimilarity,
  euclideanDistance,
  dotProduct,
} from "@/lib/search-utils";

export interface VectorDocPoint {
  id: string;
  label: string;
  text: string;
  isQuery?: boolean;
  vector: number[];
  pca2d: [number, number];
  pca3d: [number, number, number];
  cosine: number;
  euclidean: number;
  dot: number;
  rank?: number;
}

export interface HnswLayer {
  level: number;
  nodes: { id: string; label: string; x: number; y: number }[];
  edges: { from: string; to: string; visited?: boolean }[];
}

export interface HnswStep {
  step: number;
  level: number;
  currentId: string;
  candidateId: string;
  currentSim: number;
  candidateSim: number;
  action: "move" | "drop_layer" | "enter" | "done";
  note: string;
}

export interface VectorLabResult {
  model: string;
  dim: number;
  modeNote: string;
  queryPoint: VectorDocPoint;
  points: VectorDocPoint[];
  topKIds: string[];
  pairwiseCosine: number[][];
  varianceExplained: [number, number, number];
  hnsw: {
    layers: HnswLayer[];
    steps: HnswStep[];
    visitedIds: string[];
  };
}

export const EMBEDDING_MODELS = [
  { id: "bge-m3-sim", name: "BGE-M3 (教学模拟 64d)", dim: 64, salt: "bge-m3-v1" },
  { id: "openai-3-small-sim", name: "text-embedding-3-small (教学模拟 64d)", dim: 64, salt: "te3s-v1" },
  { id: "e5-multi-sim", name: "multilingual-e5-large (教学模拟 64d)", dim: 64, salt: "e5-large-v1" },
];

function computePCA(vectors: number[][], components = 3): { projected: number[][]; ratios: number[] } {
  const n = vectors.length;
  const d = vectors[0]?.length ?? 1;
  if (n === 0) return { projected: [], ratios: [0, 0, 0] };

  // Center data
  const mean = new Array(d).fill(0);
  for (const v of vectors) {
    for (let j = 0; j < d; j++) mean[j] += v[j] / n;
  }
  const centered = vectors.map((v) => v.map((x, j) => x - mean[j]));

  // Covariance matrix (d x d)
  const cov: number[][] = Array.from({ length: d }, () => new Array(d).fill(0));
  for (const row of centered) {
    for (let i = 0; i < d; i++) {
      for (let j = i; j < d; j++) {
        cov[i][j] += (row[i] * row[j]) / Math.max(1, n - 1);
      }
    }
  }
  for (let i = 0; i < d; i++) {
    for (let j = 0; j < i; j++) cov[i][j] = cov[j][i];
  }

  let totalVar = 0;
  for (let i = 0; i < d; i++) totalVar += cov[i][i];
  totalVar = totalVar || 1;

  const basis: number[][] = [];
  const eigVals: number[] = [];
  const workCov = cov.map((r) => [...r]);

  for (let c = 0; c < components; c++) {
    let b = Array.from({ length: d }, (_, i) => Math.sin((i + 1) * (c + 2) * 1.37));
    let bNorm = Math.sqrt(b.reduce((s, x) => s + x * x, 0)) || 1;
    b = b.map((x) => x / bNorm);

    let lambda = 0;
    for (let iter = 0; iter < 35; iter++) {
      const next = new Array(d).fill(0);
      for (let i = 0; i < d; i++) {
        let s = 0;
        for (let j = 0; j < d; j++) s += workCov[i][j] * b[j];
        next[i] = s;
      }
      bNorm = Math.sqrt(next.reduce((s, x) => s + x * x, 0)) || 1;
      b = next.map((x) => x / bNorm);
      lambda = bNorm;
    }

    basis.push(b);
    eigVals.push(lambda);

    // Hotelling deflation
    for (let i = 0; i < d; i++) {
      for (let j = 0; j < d; j++) {
        workCov[i][j] -= lambda * b[i] * b[j];
      }
    }
  }

  const projected = centered.map((row) =>
    basis.map((axis) => Number(axis.reduce((s, a, j) => s + a * row[j], 0).toFixed(4)))
  );
  const ratios = eigVals.map((ev) => Number(((ev / totalVar) * 100).toFixed(1)));
  return { projected, ratios };
}

function buildHnswDemo(points: VectorDocPoint[], queryVec: number[]) {
  if (points.length === 0) return { layers: [], steps: [], visitedIds: [] };

  // Normalize 2D coords to [60, 540] x [40, 170]
  const xs = points.map((p) => p.pca2d[0]);
  const ys = points.map((p) => p.pca2d[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs) === minX ? minX + 1 : Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys) === minY ? minY + 1 : Math.max(...ys);

  const mapPt = (p: VectorDocPoint) => ({
    id: p.id,
    label: p.label,
    x: Math.round(70 + ((p.pca2d[0] - minX) / (maxX - minX)) * 460),
    y: Math.round(35 + ((p.pca2d[1] - minY) / (maxY - minY)) * 120),
  });

  const level2 = points.filter((_, i) => i === 0 || i === Math.floor(points.length / 2));
  const level1 = points.filter((_, i) => i % 2 === 0 || i === points.length - 1);
  const level0 = points;

  const connectK = (subset: VectorDocPoint[], k: number) => {
    const edges: { from: string; to: string; visited?: boolean }[] = [];
    const seen = new Set<string>();
    for (const a of subset) {
      const neighbors = subset
        .filter((b) => b.id !== a.id)
        .map((b) => ({ id: b.id, sim: cosineSimilarity(a.vector, b.vector) }))
        .sort((x, y) => y.sim - x.sim)
        .slice(0, Math.min(k, subset.length - 1));
      for (const nb of neighbors) {
        const key = [a.id, nb.id].sort().join("--");
        if (!seen.has(key)) {
          seen.add(key);
          edges.push({ from: a.id, to: nb.id });
        }
      }
    }
    return edges;
  };

  const layers: HnswLayer[] = [
    { level: 2, nodes: level2.map(mapPt), edges: connectK(level2, 1) },
    { level: 1, nodes: level1.map(mapPt), edges: connectK(level1, 2) },
    { level: 0, nodes: level0.map(mapPt), edges: connectK(level0, 3) },
  ];

  const ptMap = new Map(points.map((p) => [p.id, p]));
  let current = level2[0] ?? points[0];
  let currentSim = cosineSimilarity(current.vector, queryVec);
  const steps: HnswStep[] = [];
  const visitedIds = new Set<string>([current.id]);
  let stepNo = 1;

  steps.push({
    step: stepNo++,
    level: 2,
    currentId: current.id,
    candidateId: current.id,
    currentSim: Number(currentSim.toFixed(4)),
    candidateSim: Number(currentSim.toFixed(4)),
    action: "enter",
    note: `从最高层 Layer 2 入口节点 ${current.label} 开始贪心搜索`,
  });

  for (const layer of layers) {
    let improved = true;
    while (improved) {
      improved = false;
      const neighborIds = layer.edges
        .filter((e) => e.from === current.id || e.to === current.id)
        .map((e) => (e.from === current.id ? e.to : e.from));

      let best = current;
      let bestSim = currentSim;
      for (const nid of neighborIds) {
        const cand = ptMap.get(nid);
        if (!cand) continue;
        visitedIds.add(nid);
        const sim = cosineSimilarity(cand.vector, queryVec);
        if (sim > bestSim + 0.0001) {
          best = cand;
          bestSim = sim;
        }
      }

      if (best.id !== current.id) {
        const edge = layer.edges.find(
          (e) =>
            (e.from === current.id && e.to === best.id) ||
            (e.to === current.id && e.from === best.id)
        );
        if (edge) edge.visited = true;
        steps.push({
          step: stepNo++,
          level: layer.level,
          currentId: current.id,
          candidateId: best.id,
          currentSim: Number(currentSim.toFixed(4)),
          candidateSim: Number(bestSim.toFixed(4)),
          action: "move",
          note: `Layer ${layer.level} 跳跃：${current.label} → ${best.label}（相似度 ${currentSim.toFixed(3)} → ${bestSim.toFixed(3)}）`,
        });
        current = best;
        currentSim = bestSim;
        improved = true;
      }
    }
    if (layer.level > 0) {
      steps.push({
        step: stepNo++,
        level: layer.level - 1,
        currentId: current.id,
        candidateId: current.id,
        currentSim: Number(currentSim.toFixed(4)),
        candidateSim: Number(currentSim.toFixed(4)),
        action: "drop_layer",
        note: `Layer ${layer.level} 局部最优，下降至 Layer ${layer.level - 1}（保持节点 ${current.label}）`,
      });
    }
  }

  steps.push({
    step: stepNo,
    level: 0,
    currentId: current.id,
    candidateId: current.id,
    currentSim: Number(currentSim.toFixed(4)),
    candidateSim: Number(currentSim.toFixed(4)),
    action: "done",
    note: `搜索收敛，最近邻候选为 ${current.label}（共访问 ${visitedIds.size}/${points.length} 个节点）`,
  });

  return { layers, steps, visitedIds: Array.from(visitedIds) };
}

export function runVectorLab(
  texts: string[],
  query: string,
  modelId: string,
  topK: number,
  metric: "cosine" | "euclidean" | "dot" = "cosine"
): VectorLabResult {
  const model = EMBEDDING_MODELS.find((m) => m.id === modelId) ?? EMBEDDING_MODELS[0];
  const cleanTexts = texts.map((t) => t.trim()).filter(Boolean).slice(0, 16);
  const queryVec = computeTextEmbedding(query, model.dim, model.salt);
  const docVecs = cleanTexts.map((t) => computeTextEmbedding(t, model.dim, model.salt));

  const allVecs = [queryVec, ...docVecs];
  const { projected, ratios } = computePCA(allVecs, 3);

  const queryPoint: VectorDocPoint = {
    id: "Q",
    label: "Query",
    text: query,
    isQuery: true,
    vector: queryVec,
    pca2d: [projected[0]?.[0] ?? 0, projected[0]?.[1] ?? 0],
    pca3d: [projected[0]?.[0] ?? 0, projected[0]?.[1] ?? 0, projected[0]?.[2] ?? 0],
    cosine: 1,
    euclidean: 0,
    dot: Number(dotProduct(queryVec, queryVec).toFixed(4)),
  };

  const points: VectorDocPoint[] = cleanTexts.map((text, idx) => {
    const v = docVecs[idx];
    const p = projected[idx + 1] ?? [0, 0, 0];
    return {
      id: `D${idx + 1}`,
      label: `D${idx + 1}`,
      text,
      vector: v,
      pca2d: [p[0], p[1]],
      pca3d: [p[0], p[1], p[2]],
      cosine: Number(cosineSimilarity(queryVec, v).toFixed(4)),
      euclidean: Number(euclideanDistance(queryVec, v).toFixed(4)),
      dot: Number(dotProduct(queryVec, v).toFixed(4)),
    };
  });

  const sorted = [...points].sort((a, b) => {
    if (metric === "euclidean") return a.euclidean - b.euclidean;
    if (metric === "dot") return b.dot - a.dot;
    return b.cosine - a.cosine;
  });

  sorted.forEach((pt, idx) => {
    const orig = points.find((x) => x.id === pt.id);
    if (orig) orig.rank = idx + 1;
  });

  const topKIds = sorted.slice(0, Math.max(1, Math.min(topK, points.length))).map((p) => p.id);

  const pairwiseCosine = points.map((a) =>
    points.map((b) => Number(cosineSimilarity(a.vector, b.vector).toFixed(3)))
  );

  const hnsw = buildHnswDemo(points, queryVec);

  return {
    model: model.name,
    dim: model.dim,
    modeNote: "Embedding 由确定性中英文语义子空间+特征哈希教学模型生成；PCA 降维、余弦/欧氏/点积及 HNSW 图搜索均为真实数学计算。",
    queryPoint,
    points,
    topKIds,
    pairwiseCosine,
    varianceExplained: [ratios[0] ?? 0, ratios[1] ?? 0, ratios[2] ?? 0],
    hnsw,
  };
}
