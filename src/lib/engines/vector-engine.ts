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
  tsne2d: [number, number];
  umap2d: [number, number];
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

function normalizeProjection(points: [number, number][]): [number, number][] {
  if (!points.length) return [];
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const spanX = Math.max(1e-8, maxX - minX);
  const spanY = Math.max(1e-8, maxY - minY);
  return points.map(([x, y]) => [Number(((x - minX) / spanX).toFixed(5)), Number(((y - minY) / spanY).toFixed(5))]);
}

/** Exact small-N t-SNE using pairwise distances and a deterministic, seeded-free initialization. */
function computeTsne(vectors: number[][], iterations = 240): [number, number][] {
  const n = vectors.length;
  if (n <= 1) return vectors.map(() => [0.5, 0.5]);
  const distances = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
    if (i === j) return 0;
    let sum = 0;
    for (let d = 0; d < vectors[i].length; d++) sum += (vectors[i][d] - vectors[j][d]) ** 2;
    return sum;
  }));
  const targetEntropy = Math.log(Math.min(4, n - 1));
  const conditionals = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    let beta = 1;
    let lower = -Infinity;
    let upper = Infinity;
    for (let attempt = 0; attempt < 30; attempt++) {
      const row = distances[i].map((distance, j) => j === i ? 0 : Math.exp(-distance * beta));
      const total = row.reduce((sum, value) => sum + value, 0) || 1e-12;
      const entropy = Math.log(total) + beta * row.reduce((sum, value, j) => sum + value * distances[i][j], 0) / total;
      const difference = entropy - targetEntropy;
      if (Math.abs(difference) < 1e-5) break;
      if (difference > 0) {
        lower = beta;
        beta = Number.isFinite(upper) ? (beta + upper) / 2 : beta * 2;
      } else {
        upper = beta;
        beta = Number.isFinite(lower) ? (beta + lower) / 2 : beta / 2;
      }
    }
    const row = distances[i].map((distance, j) => j === i ? 0 : Math.exp(-distance * beta));
    const total = row.reduce((sum, value) => sum + value, 0) || 1e-12;
    for (let j = 0; j < n; j++) conditionals[i][j] = row[j] / total;
  }
  const probabilities = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (conditionals[i][j] + conditionals[j][i]) / (2 * n)));
  let positions: [number, number][] = Array.from({ length: n }, (_, i) => [Math.sin((i + 1) * 2.13) * 0.01, Math.cos((i + 1) * 1.71) * 0.01]);
  let velocity: [number, number][] = Array.from({ length: n }, () => [0, 0]);
  let gains: [number, number][] = Array.from({ length: n }, () => [1, 1]);

  for (let iteration = 0; iteration < iterations; iteration++) {
    const qNumerators = Array.from({ length: n }, () => new Array(n).fill(0));
    let qTotal = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = positions[i][0] - positions[j][0];
      const dy = positions[i][1] - positions[j][1];
      const q = 1 / (1 + dx * dx + dy * dy);
      qNumerators[i][j] = q;
      qNumerators[j][i] = q;
      qTotal += 2 * q;
    }
    const gradients: [number, number][] = Array.from({ length: n }, () => [0, 0]);
    const exaggeration = iteration < 50 ? 4 : 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const q = qNumerators[i][j] / Math.max(qTotal, 1e-12);
      const coefficient = 4 * (probabilities[i][j] * exaggeration - q) * qNumerators[i][j];
      gradients[i][0] += coefficient * (positions[i][0] - positions[j][0]);
      gradients[i][1] += coefficient * (positions[i][1] - positions[j][1]);
    }
    const momentum = iteration < 100 ? 0.5 : 0.8;
    for (let i = 0; i < n; i++) {
      for (let axis = 0; axis < 2; axis++) {
        const changedDirection = Math.sign(gradients[i][axis]) !== Math.sign(velocity[i][axis]);
        gains[i][axis] = Math.max(0.01, changedDirection ? gains[i][axis] + 0.2 : gains[i][axis] * 0.8);
        velocity[i][axis] = momentum * velocity[i][axis] - 18 * gains[i][axis] * gradients[i][axis];
        positions[i][axis] = Math.max(-40, Math.min(40, positions[i][axis] + velocity[i][axis]));
      }
    }
    const meanX = positions.reduce((sum, point) => sum + point[0], 0) / n;
    const meanY = positions.reduce((sum, point) => sum + point[1], 0) / n;
    positions = positions.map(([x, y]) => [x - meanX, y - meanY]);
  }
  return normalizeProjection(positions);
}

/** Small-N UMAP-style projection: fuzzy kNN memberships followed by cross-entropy layout optimization. */
function computeUmap(vectors: number[][], initial: number[][], epochs = 160): [number, number][] {
  const n = vectors.length;
  if (n <= 1) return vectors.map(() => [0.5, 0.5]);
  const distances = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
    if (i === j) return 0;
    let sum = 0;
    for (let d = 0; d < vectors[i].length; d++) sum += (vectors[i][d] - vectors[j][d]) ** 2;
    return Math.sqrt(sum);
  }));
  const k = Math.min(5, n - 1);
  const directed = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    const neighbors = distances[i].map((distance, j) => ({ distance, j })).filter(({ j }) => j !== i).sort((a, b) => a.distance - b.distance).slice(0, k);
    const rho = neighbors.find(({ distance }) => distance > 1e-6)?.distance ?? 0;
    const target = Math.log2(k);
    let lo = 1e-4, hi = Math.max(1, ...neighbors.map(({ distance }) => distance)) * 8;
    for (let attempt = 0; attempt < 32; attempt++) {
      const sigma = (lo + hi) / 2;
      const membershipSum = neighbors.reduce((sum, neighbor) => sum + Math.exp(-Math.max(0, neighbor.distance - rho) / sigma), 0);
      if (membershipSum > target) hi = sigma;
      else lo = sigma;
    }
    const sigma = Math.max(1e-5, (lo + hi) / 2);
    for (const neighbor of neighbors) directed[i][neighbor.j] = Math.exp(-Math.max(0, neighbor.distance - rho) / sigma);
  }
  const graph = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => {
    const a = directed[i][j], b = directed[j][i];
    return a + b - a * b;
  }));
  let positions: [number, number][] = initial.map((point) => [point[0] ?? 0, point[1] ?? 0]);
  const meanX = positions.reduce((sum, point) => sum + point[0], 0) / n;
  const meanY = positions.reduce((sum, point) => sum + point[1], 0) / n;
  positions = positions.map(([x, y]) => [(x - meanX) * 2, (y - meanY) * 2]);
  const a = 1.5769, b = 0.895;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const learningRate = 0.06 * (1 - epoch / epochs) + 0.005;
    const delta: [number, number][] = Array.from({ length: n }, () => [0, 0]);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const dx = positions[i][0] - positions[j][0];
      const dy = positions[i][1] - positions[j][1];
      const distance2 = dx * dx + dy * dy + 1e-3;
      const edge = graph[i][j];
      const attraction = 2 * a * b * Math.pow(distance2, b - 1) / (1 + a * Math.pow(distance2, b)) * edge;
      const repulsion = -2 * b / (distance2 * (1 + a * Math.pow(distance2, b))) * (1 - edge) * 0.05;
      const gx = (attraction + repulsion) * dx;
      const gy = (attraction + repulsion) * dy;
      delta[i][0] += gx;
      delta[i][1] += gy;
      delta[j][0] -= gx;
      delta[j][1] -= gy;
    }
    positions = positions.map(([x, y], index) => [
      Math.max(-40, Math.min(40, x - learningRate * delta[index][0])),
      Math.max(-40, Math.min(40, y - learningRate * delta[index][1])),
    ]);
  }
  return normalizeProjection(positions);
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
  const tsneProjection = computeTsne(allVecs);
  const umapProjection = computeUmap(allVecs, projected);

  const queryPoint: VectorDocPoint = {
    id: "Q",
    label: "Query",
    text: query,
    isQuery: true,
    vector: queryVec,
    pca2d: [projected[0]?.[0] ?? 0, projected[0]?.[1] ?? 0],
    pca3d: [projected[0]?.[0] ?? 0, projected[0]?.[1] ?? 0, projected[0]?.[2] ?? 0],
    tsne2d: tsneProjection[0] ?? [0.5, 0.5],
    umap2d: umapProjection[0] ?? [0.5, 0.5],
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
      tsne2d: tsneProjection[idx + 1] ?? [0.5, 0.5],
      umap2d: umapProjection[idx + 1] ?? [0.5, 0.5],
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
    modeNote: "Embedding 为确定性教学模拟（非真实模型服务输出）；PCA、精确小样本 t-SNE、基于模糊 kNN 图的 UMAP 教学投影、余弦/欧氏/点积与 HNSW 搜索均由本地计算生成。",
    queryPoint,
    points,
    topKIds,
    pairwiseCosine,
    varianceExplained: [ratios[0] ?? 0, ratios[1] ?? 0, ratios[2] ?? 0],
    hnsw,
  };
}
