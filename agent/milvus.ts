import { randomUUID } from "node:crypto";
import { z } from "zod";
import { invoke, upstream } from "./integrations";
import type { VectorSearch, Scores } from "../src/runtime/core";

const result = z.array(
  z.object({ id: z.string(), distance: z.number().min(-1.00001).max(1.00001) }),
);
const invalid = () => Error("向量服务返回异常，请核对集合和索引配置");

// One random scope per invocation. The temporary collection rows contain no source text,
// tenant ids or reusable document keys. Shared stores must also have a collection TTL.
export function milvus(
  env: Record<string, string | undefined>,
): VectorSearch | undefined {
  const service = upstream(env, "RUNTIME_MILVUS");
  if (!service) return;
  const collectionName = env.RUNTIME_MILVUS_COLLECTION ?? "nexus_runtime";
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,100}$/.test(collectionName))
    throw Error("向量集合名称无效");
  const base = service.url.replace(/\/$/, "") + "/v2/vectordb/entities/";
  async function post(
    method: "search" | "delete" | "insert",
    body: object,
    signal: AbortSignal,
  ) {
    const res = await invoke(
      { url: base + method, token: service!.token },
      { collectionName, ...body },
      signal,
    );
    if (!("json" in res)) throw invalid();
    const parsed = z
      .object({ code: z.literal(0), data: z.unknown().optional() })
      .safeParse(res.json);
    if (!parsed.success) throw invalid();
    return parsed.data.data;
  }
  return async (vectors, queries, top, signal) => {
    const scope = randomUUID();
    const filter = 'scope == "' + scope + '"';
    const ids = new Map<string, number>();
    const reports: Scores[] = [];
    let dirty = false;
    try {
      for (let i = 0; i < vectors.length; i += 128) {
        signal.throwIfAborted();
        const data = vectors.slice(i, i + 128).map((vector, offset) => {
          const id = scope + "_" + (i + offset);
          ids.set(id, i + offset);
          return { id, scope, vector };
        });
        dirty = true;
        const value = await post("insert", { data }, signal);
        if (
          !z.object({ insertCount: z.literal(data.length) }).safeParse(value)
            .success
        )
          throw invalid();
      }
      for (const vector of queries) {
        const start = performance.now();
        const limit = Math.min(top, ids.size);
        const rows = result.safeParse(
          await post(
            "search",
            {
              filter,
              consistencyLevel: "Strong",
              data: [vector],
              limit,
              annsField: "vector",
              outputFields: ["id"],
            },
            signal,
          ),
        );
        if (!rows.success || rows.data.length !== limit) throw invalid();
        const scores = new Map<number, number>();
        for (const row of rows.data) {
          const index = ids.get(row.id);
          if (index === undefined || scores.has(index)) throw invalid();
          scores.set(index, Math.max(-1, Math.min(1, row.distance)));
        }
        reports.push({ scores, ms: performance.now() - start });
      }
    } finally {
      if (dirty)
        await post("delete", { filter }, AbortSignal.timeout(5000)).catch(
          () => {
            throw Error("临时向量清理失败，请检查服务与过期设置");
          },
        );
    }
    return reports;
  };
}
