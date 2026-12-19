/**
 * Real Neural Network (MLP with backprop), Clustering (K-Means / DBSCAN),
 * and 2D Optimizer convergence engine for the interactive ML & Math Lab.
 */

export interface DataPoint2D {
  x: number;
  y: number;
  label: number; // 0 or 1
  isVal?: boolean;
}

export type DatasetKind = "circle" | "xor" | "gaussian" | "spiral";
export type ActivationKind = "tanh" | "relu" | "sigmoid";

export function generateDataset2D(kind: DatasetKind, count = 140, noise = 0.12): DataPoint2D[] {
  const pts: DataPoint2D[] = [];
  let seed = kind === "circle" ? 11 : kind === "xor" ? 23 : kind === "gaussian" ? 37 : 53;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randn = () => {
    const u = Math.max(1e-6, rand());
    const v = rand();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  for (let i = 0; i < count; i++) {
    const label = i % 2;
    let x = 0;
    let y = 0;
    if (kind === "circle") {
      const r = label === 0 ? rand() * 0.45 : 0.68 + rand() * 0.25;
      const a = rand() * Math.PI * 2;
      x = r * Math.cos(a) + randn() * noise * 0.35;
      y = r * Math.sin(a) + randn() * noise * 0.35;
    } else if (kind === "xor") {
      const sx = rand() > 0.5 ? 1 : -1;
      const sy = label === 1 ? sx : -sx;
      x = sx * (0.25 + rand() * 0.65) + randn() * noise * 0.4;
      y = sy * (0.25 + rand() * 0.65) + randn() * noise * 0.4;
    } else if (kind === "gaussian") {
      const c = label === 0 ? -0.45 : 0.45;
      x = c + randn() * (0.28 + noise * 0.4);
      y = c + randn() * (0.28 + noise * 0.4);
    } else {
      const n = Math.floor(i / 2) / (count / 2);
      const r = n * 0.85 + 0.08;
      const t = 1.75 * n * 2 * Math.PI + (label === 1 ? Math.PI : 0);
      x = r * Math.sin(t) + randn() * noise * 0.28;
      y = r * Math.cos(t) + randn() * noise * 0.28;
    }
    pts.push({
      x: Math.max(-1.05, Math.min(1.05, Number(x.toFixed(3)))),
      y: Math.max(-1.05, Math.min(1.05, Number(y.toFixed(3)))),
      label,
      isVal: i % 5 === 0,
    });
  }
  return pts;
}

function actFn(x: number, kind: ActivationKind): number {
  if (kind === "relu") return x > 0 ? x : 0;
  if (kind === "sigmoid") return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, x))));
  return Math.tanh(x);
}

function actDeriv(x: number, kind: ActivationKind): number {
  if (kind === "relu") return x > 0 ? 1 : 0;
  if (kind === "sigmoid") {
    const s = actFn(x, "sigmoid");
    return s * (1 - s);
  }
  const t = Math.tanh(x);
  return 1 - t * t;
}

export class MiniMLP {
  sizes: number[];
  activation: ActivationKind;
  weights: number[][][];
  biases: number[][];

  constructor(hiddenLayers: number[], activation: ActivationKind = "tanh") {
    this.sizes = [2, ...hiddenLayers.filter((n) => n >= 1), 1];
    this.activation = activation;
    this.weights = [];
    this.biases = [];
    let seed = 42;
    const rand = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let l = 0; l < this.sizes.length - 1; l++) {
      const fanIn = this.sizes[l];
      const fanOut = this.sizes[l + 1];
      const scale = Math.sqrt(2 / (fanIn + fanOut)) * 1.4;
      this.weights.push(
        Array.from({ length: fanOut }, () =>
          Array.from({ length: fanIn }, () => (rand() * 2 - 1) * scale)
        )
      );
      this.biases.push(Array.from({ length: fanOut }, () => (rand() * 2 - 1) * 0.1));
    }
  }

  forward(input: [number, number]): { prob: number; zs: number[][]; as: number[][] } {
    const as: number[][] = [[input[0], input[1]]];
    const zs: number[][] = [];
    for (let l = 0; l < this.weights.length; l++) {
      const prev = as[l];
      const W = this.weights[l];
      const b = this.biases[l];
      const z: number[] = [];
      const a: number[] = [];
      const isOut = l === this.weights.length - 1;
      for (let i = 0; i < W.length; i++) {
        let sum = b[i];
        for (let j = 0; j < prev.length; j++) sum += W[i][j] * prev[j];
        z.push(sum);
        a.push(isOut ? 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, sum)))) : actFn(sum, this.activation));
      }
      zs.push(z);
      as.push(a);
    }
    return { prob: as[as.length - 1][0], zs, as };
  }

  restoreParameters(weights: number[][][], biases: number[][]): boolean {
    if (weights.length !== this.weights.length || biases.length !== this.biases.length) return false;
    const validWeights = weights.every((layer, layerIndex) =>
      Array.isArray(layer) && layer.length === this.sizes[layerIndex + 1] && layer.every((row) =>
        Array.isArray(row) && row.length === this.sizes[layerIndex] && row.every(Number.isFinite),
      ),
    );
    const validBiases = biases.every((layer, layerIndex) =>
      Array.isArray(layer) && layer.length === this.sizes[layerIndex + 1] && layer.every(Number.isFinite),
    );
    if (!validWeights || !validBiases) return false;
    this.weights = weights.map((layer) => layer.map((row) => [...row]));
    this.biases = biases.map((layer) => [...layer]);
    return true;
  }

  evaluate(data: DataPoint2D[]): { trainLoss: number; valLoss: number; acc: number } {
    let trainLoss = 0;
    let trainCount = 0;
    let valLoss = 0;
    let valCount = 0;
    let correct = 0;
    for (const point of data) {
      const probability = Math.max(1e-6, Math.min(1 - 1e-6, this.forward([point.x, point.y]).prob));
      const loss = -(point.label * Math.log(probability) + (1 - point.label) * Math.log(1 - probability));
      if (point.isVal) {
        valLoss += loss;
        valCount++;
      } else {
        trainLoss += loss;
        trainCount++;
        if ((probability >= 0.5 ? 1 : 0) === point.label) correct++;
      }
    }
    return {
      trainLoss: Number((trainLoss / Math.max(1, trainCount)).toFixed(4)),
      valLoss: Number((valLoss / Math.max(1, valCount)).toFixed(4)),
      acc: Number(((correct / Math.max(1, trainCount)) * 100).toFixed(1)),
    };
  }

  trainEpoch(data: DataPoint2D[], lr: number, l2: number): { trainLoss: number; valLoss: number; acc: number } {
    const L = this.weights.length;
    const dW = this.weights.map((layer) => layer.map((row) => row.map(() => 0)));
    const dB = this.biases.map((layer) => layer.map(() => 0));

    let trainLoss = 0;
    let trainCount = 0;
    let valLoss = 0;
    let valCount = 0;
    let correct = 0;

    for (const pt of data) {
      const { prob, zs, as } = this.forward([pt.x, pt.y]);
      const p = Math.max(1e-6, Math.min(1 - 1e-6, prob));
      const loss = -(pt.label * Math.log(p) + (1 - pt.label) * Math.log(1 - p));
      if (pt.isVal) {
        valLoss += loss;
        valCount++;
        continue;
      }
      trainLoss += loss;
      trainCount++;
      if ((p >= 0.5 ? 1 : 0) === pt.label) correct++;

      // Backprop (BCE + sigmoid => delta_L = p - y)
      let delta = [p - pt.label];
      for (let l = L - 1; l >= 0; l--) {
        const prevA = as[l];
        for (let i = 0; i < delta.length; i++) {
          dB[l][i] += delta[i];
          for (let j = 0; j < prevA.length; j++) {
            dW[l][i][j] += delta[i] * prevA[j];
          }
        }
        if (l > 0) {
          const nextDelta = new Array(this.sizes[l]).fill(0);
          for (let j = 0; j < this.sizes[l]; j++) {
            let s = 0;
            for (let i = 0; i < delta.length; i++) s += this.weights[l][i][j] * delta[i];
            nextDelta[j] = s * actDeriv(zs[l - 1][j], this.activation);
          }
          delta = nextDelta;
        }
      }
    }

    const n = Math.max(1, trainCount);
    for (let l = 0; l < L; l++) {
      for (let i = 0; i < this.weights[l].length; i++) {
        this.biases[l][i] -= (lr * dB[l][i]) / n;
        for (let j = 0; j < this.weights[l][i].length; j++) {
          this.weights[l][i][j] -= lr * (dW[l][i][j] / n + l2 * this.weights[l][i][j]);
        }
      }
    }

    return {
      trainLoss: Number((trainLoss / n).toFixed(4)),
      valLoss: Number((valLoss / Math.max(1, valCount)).toFixed(4)),
      acc: Number(((correct / n) * 100).toFixed(1)),
    };
  }
}

export interface OptimizerRacePoint {
  step: number;
  sgd: number;
  momentum: number;
  adamw: number;
}

/** Real 2D anisotropic bowl f(x, y) = 0.08*x^2 + 3.2*y^2 */
export function runOptimizerRace(steps = 45, lr = 0.22): {
  curves: OptimizerRacePoint[];
  trajectories: Record<"sgd" | "momentum" | "adamw", [number, number][]>;
} {
  const loss = (x: number, y: number) => 0.15 * x * x + 2.8 * y * y;
  const grad = (x: number, y: number): [number, number] => [0.3 * x, 5.6 * y];

  let sgd: [number, number] = [-3.2, 1.3];
  let mom: [number, number] = [-3.2, 1.3];
  let vMom: [number, number] = [0, 0];
  let adam: [number, number] = [-3.2, 1.3];
  let mA: [number, number] = [0, 0];
  let vA: [number, number] = [0, 0];

  const trajectories: Record<"sgd" | "momentum" | "adamw", [number, number][]> = {
    sgd: [[...sgd]],
    momentum: [[...mom]],
    adamw: [[...adam]],
  };
  const curves: OptimizerRacePoint[] = [];

  for (let t = 1; t <= steps; t++) {
    const [gx1, gy1] = grad(sgd[0], sgd[1]);
    sgd = [sgd[0] - lr * gx1, sgd[1] - lr * gy1];
    trajectories.sgd.push([Number(sgd[0].toFixed(3)), Number(sgd[1].toFixed(3))]);

    const [gx2, gy2] = grad(mom[0], mom[1]);
    vMom = [0.85 * vMom[0] + gx2, 0.85 * vMom[1] + gy2];
    mom = [mom[0] - lr * 0.55 * vMom[0], mom[1] - lr * 0.55 * vMom[1]];
    trajectories.momentum.push([Number(mom[0].toFixed(3)), Number(mom[1].toFixed(3))]);

    const [gx3, gy3] = grad(adam[0], adam[1]);
    mA = [0.9 * mA[0] + 0.1 * gx3, 0.9 * mA[1] + 0.1 * gy3];
    vA = [0.999 * vA[0] + 0.001 * gx3 * gx3, 0.999 * vA[1] + 0.001 * gy3 * gy3];
    const mh = [mA[0] / (1 - Math.pow(0.9, t)), mA[1] / (1 - Math.pow(0.9, t))];
    const vh = [vA[0] / (1 - Math.pow(0.999, t)), vA[1] / (1 - Math.pow(0.999, t))];
    const wd = 0.01;
    adam = [
      adam[0] * (1 - lr * wd) - lr * (mh[0] / (Math.sqrt(vh[0]) + 1e-8)),
      adam[1] * (1 - lr * wd) - lr * (mh[1] / (Math.sqrt(vh[1]) + 1e-8)),
    ];
    trajectories.adamw.push([Number(adam[0].toFixed(3)), Number(adam[1].toFixed(3))]);

    curves.push({
      step: t,
      sgd: Number(loss(sgd[0], sgd[1]).toFixed(4)),
      momentum: Number(loss(mom[0], mom[1]).toFixed(4)),
      adamw: Number(loss(adam[0], adam[1]).toFixed(4)),
    });
  }

  return { curves, trajectories };
}

export function runKMeans(
  points: { x: number; y: number }[],
  k: number,
  iterations = 10
): { assignments: number[]; centroids: { x: number; y: number }[] } {
  const K = Math.max(2, Math.min(6, k));
  let centroids = Array.from({ length: K }, (_, i) => {
    const p = points[Math.floor((i * points.length) / K)] ?? { x: 0, y: 0 };
    return { x: p.x, y: p.y };
  });
  let assignments = new Array(points.length).fill(0);

  for (let it = 0; it < iterations; it++) {
    assignments = points.map((p) => {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < K; c++) {
        const d = (p.x - centroids[c].x) ** 2 + (p.y - centroids[c].y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      return best;
    });

    centroids = centroids.map((old, c) => {
      const members = points.filter((_, idx) => assignments[idx] === c);
      if (members.length === 0) return old;
      return {
        x: members.reduce((s, p) => s + p.x, 0) / members.length,
        y: members.reduce((s, p) => s + p.y, 0) / members.length,
      };
    });
  }
  return { assignments, centroids };
}

export interface DbscanResult {
  labels: number[];
  coreIndices: number[];
  clusterCount: number;
  noiseCount: number;
}

/** Density-based spatial clustering with Euclidean neighborhood search. -1 labels noise. */
export function runDbscan(points: { x: number; y: number }[], eps = 0.32, minPoints = 4): DbscanResult {
  const radius = Math.max(0.01, eps);
  const minSamples = Math.max(2, Math.floor(minPoints));
  const labels = new Array<number>(points.length).fill(-2); // -2 = unvisited
  const coreIndices: number[] = [];
  const neighborsOf = (index: number) => points.map((point, candidate) => ({ point, candidate }))
    .filter(({ point }) => Math.hypot(point.x - points[index].x, point.y - points[index].y) <= radius)
    .map(({ candidate }) => candidate);
  let cluster = 0;

  for (let index = 0; index < points.length; index++) {
    if (labels[index] !== -2) continue;
    const neighbors = neighborsOf(index);
    if (neighbors.length < minSamples) {
      labels[index] = -1;
      continue;
    }
    coreIndices.push(index);
    labels[index] = cluster;
    const queue = [...neighbors];
    const queued = new Set(queue);
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const candidate = queue[cursor];
      if (labels[candidate] === -1) labels[candidate] = cluster;
      if (labels[candidate] !== -2) continue;
      labels[candidate] = cluster;
      const candidateNeighbors = neighborsOf(candidate);
      if (candidateNeighbors.length >= minSamples) {
        coreIndices.push(candidate);
        for (const neighbor of candidateNeighbors) {
          if (!queued.has(neighbor)) {
            queued.add(neighbor);
            queue.push(neighbor);
          }
        }
      }
    }
    cluster++;
  }
  return { labels, coreIndices: Array.from(new Set(coreIndices)), clusterCount: cluster, noiseCount: labels.filter((label) => label === -1).length };
}

/** Principal component projection for 2D teaching datasets; returns centered coordinates and variance ratios. */
export function runPca2D(points: { x: number; y: number }[]): { projected: [number, number][]; explainedVariance: [number, number] } {
  if (!points.length) return { projected: [], explainedVariance: [0, 0] };
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const centered = points.map((point) => [point.x - meanX, point.y - meanY] as [number, number]);
  const xx = centered.reduce((sum, [x]) => sum + x * x, 0) / Math.max(1, points.length - 1);
  const yy = centered.reduce((sum, [, y]) => sum + y * y, 0) / Math.max(1, points.length - 1);
  const xy = centered.reduce((sum, [x, y]) => sum + x * y, 0) / Math.max(1, points.length - 1);
  const trace = xx + yy;
  const root = Math.sqrt(Math.max(0, (xx - yy) ** 2 + 4 * xy * xy));
  const lambda1 = Math.max(0, (trace + root) / 2);
  const lambda2 = Math.max(0, (trace - root) / 2);
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const axis1: [number, number] = [Math.cos(angle), Math.sin(angle)];
  const axis2: [number, number] = [-axis1[1], axis1[0]];
  const projected = centered.map(([x, y]) => [x * axis1[0] + y * axis1[1], x * axis2[0] + y * axis2[1]] as [number, number]);
  return {
    projected,
    explainedVariance: [Number((lambda1 / (trace || 1)).toFixed(4)), Number((lambda2 / (trace || 1)).toFixed(4))],
  };
}
