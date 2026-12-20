import type { Scores } from "./core";
import {
  computeTextEmbedding,
  cosineSimilarity,
  tokenizeBilingual,
} from "../lib/search-utils";

export type IndexOptions = {
  strategy: "fixed" | "recursive" | "parent_child";
  size: number;
  overlap: number;
};
export type SearchOptions = {
  mode: "hybrid" | "dense" | "bm25";
  topK: number;
  threshold: number;
  rerank: boolean;
};
export const defaultIndex: IndexOptions = {
  strategy: "parent_child",
  size: 200,
  overlap: 32,
};
export const defaultSearch: SearchOptions = {
  mode: "hybrid",
  topK: 3,
  threshold: 0.24,
  rerank: true,
};
type Span = { start: number; end: number };
export type Passage = Span & {
  id: string;
  parent?: Span;
  text: string;
  vector: number[];
  terms: Record<string, number>;
  length: number;
};
export type SearchIndex = {
  key: string;
  text: string;
  options: IndexOptions;
  passages: Passage[];
};
export type Hit = Omit<Passage, "terms" | "length" | "vector"> & {
  key: string;
  bm25: number;
  cosine: number;
  denseRank: number;
  sparseRank: number;
  rrf: number;
  coverage: number;
  score: number;
};
export type SearchResult = {
  query: string;
  hits: Hit[];
  total: number;
  dense: number;
  sparse: number;
  ms: number;
  options: SearchOptions;
};
export const embed = (text: string) =>
  computeTextEmbedding(text, 128, "nexus-runtime-v1");
const terms = (text: string) =>
  tokenizeBilingual(text).filter(
    (t) =>
      ![
        "的",
        "了",
        "吗",
        "是",
        "和",
        "在",
        "有",
        "或",
        "how",
        "the",
        "a",
        "of",
        "to",
        "what",
        "is",
        "i",
        "can",
      ].includes(t),
  );
const salient = (text: string) => {
  // Interrogatives must not qualify an otherwise unrelated answer as evidence.
  const content = text.replace(
    /请问|需要|什么|多少|如何|怎么|哪些|多久|可以|是否|为什么|有没有|谁能|告诉我/g,
    " ",
  );
  const tokens = Array.from(new Set(terms(content)));
  const phrases = tokens.filter((t) => t.length > 1);
  return phrases.length ? phrases : tokens;
};

export function cleanText(raw: string) {
  return raw
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u200B\uFEFF]/g, "")
    .replace(/[ \t\u00A0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// All offsets refer to the cleaned UTF-16 source. Keep complete code points when splitting.
function split(
  text: string,
  from: number,
  to: number,
  size: number,
  overlap: number,
  recursive: boolean,
) {
  const spans: Span[] = [];
  for (let start = from; start < to;) {
    let end = Math.min(to, start + size);
    if (end < to && recursive) {
      const gap = Math.max(Math.ceil(size * 0.48), overlap + 8);
      const tail = text.slice(start + gap, end);
      for (const marker of [
        "\n\n",
        "\n",
        "。",
        "！",
        "？",
        ". ",
        "；",
        "，",
        " ",
      ]) {
        const at = tail.lastIndexOf(marker);
        if (at >= 0) {
          end = start + gap + at + marker.length;
          break;
        }
      }
    }
    if (/[\uDC00-\uDFFF]/.test(text.charAt(end))) end--;
    if (text.slice(start, end).trim()) spans.push({ start, end });
    if (end === to) break;
    start = end - overlap;
    if (/[\uDC00-\uDFFF]/.test(text.charAt(start))) start--;
  }
  return spans;
}

export function buildIndex(
  source: string,
  key: string,
  config: Partial<IndexOptions> = {},
  previous?: SearchIndex,
  signal?: AbortSignal,
): SearchIndex {
  const options = { ...defaultIndex, ...config };
  const { strategy, size, overlap } = options;
  if (
    !key ||
    !["fixed", "recursive", "parent_child"].includes(strategy) ||
    !Number.isSafeInteger(size) ||
    size < 40 ||
    size > 1200 ||
    !Number.isSafeInteger(overlap) ||
    overlap < 0 ||
    overlap > Math.floor(size * 0.5)
  )
    throw Error("切片长度应为 40–1200，重叠不能超过一半");
  const text = cleanText(source);
  if (!text || !/[\p{L}\p{N}]/u.test(text))
    throw Error("文档没有可检索文字，请检查编码或先执行 OCR");
  if (text.length > 180000) throw Error("清洗后每篇最多 18 万字符，请分批上传");
  const cache = new Map(previous?.passages.map((p) => [p.text, p]));
  const parents =
    strategy === "parent_child"
      ? split(text, 0, text.length, size * 3, 0, true)
      : [{ start: 0, end: text.length }];
  const passages: Passage[] = [];
  for (const parent of parents)
    for (const { start, end } of split(
      text,
      parent.start,
      parent.end,
      size,
      overlap,
      strategy !== "fixed",
    )) {
      signal?.throwIfAborted();
      if (passages.length >= 1600)
        throw Error("单文档超过 1600 个切片，请增大切片长度");
      const part = text.slice(start, end),
        known = cache.get(part);
      const tokens = known ? [] : terms(part);
      const counts: Record<string, number> = Object.create(null);
      for (const token of tokens) counts[token] = (counts[token] ?? 0) + 1;
      const row = {
        id: key + "#" + (passages.length + 1),
        start,
        end,
        text: part,
        ...(strategy === "parent_child" ? { parent } : {}),
        terms: known?.terms ?? counts,
        length: known?.length ?? tokens.length,
        vector: known?.vector ?? embed(part),
      };
      passages.push(row);
      cache.set(part, row);
    }
  return { text, key, options, passages };
}

const fraction = (n: number, d: number) => (d ? n / d : 0);
export function retrieve(
  indexes: SearchIndex[],
  query: string,
  config: Partial<SearchOptions> = {},
  signal?: AbortSignal,
  external?: Scores,
): SearchResult {
  const start = performance.now();
  const options = { ...defaultSearch, ...config };
  const { mode, topK, threshold, rerank } = options;
  if (
    !["hybrid", "dense", "bm25"].includes(mode) ||
    !Number.isSafeInteger(topK) ||
    topK < 1 ||
    topK > 20 ||
    !Number.isFinite(threshold) ||
    threshold < 0 ||
    threshold > 1 ||
    typeof rerank !== "boolean"
  )
    throw Error("检索参数无效，请检查 Top-K (1–20) 和阈值 (0–1)");
  query = cleanText(query);
  if (!query || query.length > 300) throw Error("请输入 1–300 个字符的问题");
  const tokens = Array.from(new Set(terms(query))),
    keywords = salient(query);
  const vec = mode === "bm25" || external ? [] : embed(query);
  const corpus = indexes.flatMap((index) =>
    index.passages.map((p) => ({ p, key: index.key })),
  );
  const total = corpus.length;
  const avg = corpus.reduce((n, { p }) => n + p.length, 0) / total || 1;
  const frequency = new Map<string, number>();
  if (mode !== "dense")
    for (const { p } of corpus) {
      for (const t of tokens)
        if (Object.hasOwn(p.terms, t))
          frequency.set(t, (frequency.get(t) ?? 0) + 1);
    }
  const scored: Hit[] = corpus.map(({ key, p }, index) => {
    signal?.throwIfAborted();
    let bm25 = 0;
    if (mode !== "dense")
      for (const t of tokens) {
        if (!Object.hasOwn(p.terms, t)) continue;
        const f = p.terms[t],
          df = frequency.get(t)!;
        bm25 +=
          (Math.log(1 + (total - df + 0.5) / (df + 0.5)) * f * 2.5) /
          (f + 1.5 * (0.25 + (0.75 * p.length) / avg));
      }
    const coverage = fraction(
      keywords.filter((t) => Object.hasOwn(p.terms, t)).length,
      keywords.length,
    );
    return {
      id: p.id,
      key,
      start: p.start,
      end: p.end,
      parent: p.parent,
      text: p.text,
      bm25,
      cosine:
        mode === "bm25"
          ? 0
          : external
            ? (external.scores.get(index) ?? 0)
            : cosineSimilarity(vec, p.vector),
      denseRank: 0,
      sparseRank: 0,
      rrf: 0,
      coverage,
      score: 0,
    };
  });
  const window = Math.max(20, topK * 4);
  const dense = scored
    .filter((h) => h.cosine > 0)
    .sort((a, b) => b.cosine - a.cosine)
    .slice(0, window);
  const sparse = scored
    .filter((h) => h.bm25 > 0)
    .sort((a, b) => b.bm25 - a.bm25)
    .slice(0, window);
  dense.forEach((h, i) => {
    h.denseRank = i + 1;
    h.rrf += 1 / (61 + i);
  });
  sparse.forEach((h, i) => {
    h.sparseRank = i + 1;
    h.rrf += 1 / (61 + i);
  });
  const phrase = query.toLowerCase().replace(/[?？!！。]+$/u, "");
  for (const h of scored) {
    if (!h.rrf) continue;
    const fusion = (h.rrf * 61) / (mode === "hybrid" ? 2 : 1);
    const lexical = h.bm25 / (1 + h.bm25);
    const signal =
      mode === "dense"
        ? Math.max(h.cosine, 0)
        : mode === "bm25"
          ? lexical
          : (Math.max(h.cosine, 0) + lexical) / 2;
    const base = fusion * 0.4 + signal * 0.6;
    h.score = rerank
      ? 0.35 * base +
        0.45 * h.coverage +
        0.2 * Number(!!phrase && h.text.toLowerCase().includes(phrase))
      : base;
  }
  const hits = scored
    .filter((h) => h.rrf > 0 && h.score >= threshold)
    .sort((a, b) => b.score - a.score || b.rrf - a.rrf)
    .slice(0, topK);
  return {
    query,
    options,
    hits,
    total,
    dense: dense.length,
    sparse: sparse.length,
    ms: performance.now() - start + (external?.ms ?? 0),
  };
}

export type Answer = { answer: string; sources: Hit[]; quotes: string[] };
export function extractAnswer(result: SearchResult): Answer {
  // A collision in the compact vector space must never count as textual evidence.
  const keywords = salient(result.query);
  const ranked = result.hits
    .filter((h) => h.coverage > 0)
    .flatMap((hit) =>
      hit.text
        .split(/(?<=[。！？!?\n])|(?<=\.)\s+/u)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((sentence) => {
          const words = new Set(terms(sentence));
          return {
            hit,
            sentence,
            overlap: keywords.filter((t) => words.has(t)).length,
          };
        })
        .filter((row) => row.overlap > 0),
    );
  ranked.sort((a, b) => b.overlap - a.overlap || b.hit.score - a.hit.score);
  const sources: Hit[] = [],
    quotes: string[] = [];
  for (const { sentence, hit } of ranked) {
    if (sources.some((s) => s.id === hit.id) || quotes.includes(sentence))
      continue;
    if (hit.coverage < (ranked[0]?.hit.coverage ?? 0) / 2) continue;
    sources.push(hit);
    quotes.push(sentence);
    if (quotes.length === 2) break;
  }
  return {
    answer: quotes.length
      ? quotes.map((q, i) => q + " [" + (i + 1) + "]").join("\n")
      : "没有可用证据，请更换关键词或检查资料权限。",
    sources,
    quotes,
  };
}

export type Golden = {
  question: string;
  relevant: string[];
  facts: string[];
  reference: string;
};
export function evaluate(
  indexes: SearchIndex[],
  golden: Golden[],
  config: Partial<SearchOptions> = {},
  signal?: AbortSignal,
  external?: Scores[],
) {
  if (!golden.length || golden.length > 50)
    throw Error("评估需 1–50 个标注样本");
  const rows = golden.map((sample, i) => {
    const truth = new Set(sample.relevant);
    if (
      !truth.size ||
      !sample.facts.length ||
      !sample.reference.trim() ||
      sample.facts.some((x) => !x.trim())
    )
      throw Error("缺少切片标注、事实或参考答案");
    const res = retrieve(
        indexes,
        sample.question,
        config,
        signal,
        external?.[i],
      ),
      answer = extractAnswer(res);
    const k = res.options.topK;
    const ranks = res.hits
      .map((h, i) => (truth.has(h.id) ? i + 1 : 0))
      .filter(Boolean);
    const dcg = (r: number[]) =>
      r.reduce((sum, n) => sum + 1 / Math.log2(n + 1), 0);
    const ideal = Array.from(
      { length: Math.min(k, truth.size) },
      (_, i) => i + 1,
    );
    const words = new Set(salient(sample.reference)),
      got = new Set(salient(answer.quotes.join(" ")));
    const shared = Array.from(words).filter((t) => got.has(t)).length;
    return {
      question: sample.question,
      ids: res.hits.map((h) => h.id),
      ranks,
      answer: answer.answer,
      metrics: {
        recall: ranks.length / truth.size,
        precision: ranks.length / k,
        mrr: ranks.length ? 1 / ranks[0] : 0,
        ndcg: dcg(ranks) / dcg(ideal),
        faithfulness: answer.quotes.length
          ? answer.quotes.filter((q, i) => answer.sources[i].text.includes(q))
              .length / answer.quotes.length
          : null,
        relevancy: fraction(2 * shared, words.size + got.size),
        contextPrecision: fraction(
          ranks.reduce((avg, r, i) => avg + (i + 1) / r, 0),
          ideal.length,
        ),
        contextRecall:
          sample.facts.filter((f) => res.hits.some((h) => h.text.includes(f)))
            .length / sample.facts.length,
        ms: res.ms,
      },
    };
  });
  const average = <K extends keyof (typeof rows)[number]["metrics"]>(
    key: K,
  ) => {
    const nums = rows
      .map((row) => row.metrics[key])
      .filter((v) => v !== null) as number[];
    return nums.length ? nums.reduce((s, v) => s + v, 0) / nums.length : null;
  };
  const metrics = Object.keys(
    rows[0].metrics,
  ) as (keyof (typeof rows)[number]["metrics"])[];
  return {
    k: config.topK ?? defaultSearch.topK,
    rows,
    means: Object.fromEntries(metrics.map((key) => [key, average(key)])),
  };
}
