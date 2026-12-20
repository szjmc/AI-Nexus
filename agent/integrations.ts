import { createHash } from "node:crypto";
import { z } from "zod";
import type { Services } from "../src/runtime/core";

type Environment = Record<string, string | undefined>;
type Upstream = { url: string; token: string };

// Only the Agent operator chooses a destination. No URL is derived from a command.
function address(value: string) {
  const url = new URL(value);
  if (
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && url.hostname === "127.0.0.1")) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("服务地址需使用安全来源或固定回环地址");
  return url.href;
}
export function upstream(
  env: Environment,
  prefix: string,
): Upstream | undefined {
  const value = env[prefix + "_URL"];
  if (!value) return;
  const url = address(value);
  const token = env[prefix + "_TOKEN"];
  if (!token || !/^[!-~]{1,4096}$/.test(token))
    throw Error("请设置独立的服务访问令牌");
  return { url, token };
}
const maxBytes = 256 * 1024;

async function* readText(
  body: ReadableStream<Uint8Array>,
  signal: AbortSignal,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let total = 0;
  const cancel = () => reader.cancel().catch(() => {});
  signal.addEventListener("abort", cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw Error();
      yield decoder.decode(value, { stream: true });
    }
    yield decoder.decode();
  } finally {
    signal.removeEventListener("abort", cancel);
    await cancel();
  }
}

// The network can split a CRLF pair, a UTF-8 character or an SSE record at any byte.
async function* events(parts: AsyncIterable<string>) {
  let cr = false,
    line = "";
  const fields: string[] = [];
  for await (const part of parts) {
    for (const c of part) {
      const skip = cr && c === "\n";
      cr = c === "\r";
      if (skip) continue;
      if (!cr && c !== "\n") {
        line += c;
        continue;
      }
      if (!line && fields.length) {
        yield fields.join("\n");
        fields.length = 0;
      } else if (line.startsWith("data:"))
        fields.push(line.slice(5).trimStart());
      else if (line.startsWith("event:") && line.slice(6).trim() === "error")
        throw Error();
      line = "";
    }
  }
}

const completionEvent = z.object({
  error: z.never().optional(),
  choices: z.array(
    z.object({
      index: z.number().int().nonnegative().optional(),
      delta: z.object({ content: z.string().nullish() }),
      finish_reason: z.literal("stop").nullish(),
    }),
  ),
});
// Keep Agent authorization and delivery errors separate from untrusted provider errors.
class DeliveryError extends Error {}
async function readCompletion(
  parts: AsyncIterable<string>,
  token: string,
  signal: AbortSignal,
  onChunk: (text: string) => void,
) {
  let answer = "",
    pending = "";
  for await (const data of events(parts)) {
    signal.throwIfAborted();
    if (data.trim() === "[DONE]") {
      if (!answer.trim()) throw Error();
      if (pending) onChunk(pending);
      signal.throwIfAborted();
      return answer;
    }
    if (data.includes(token)) throw Error();
    const event = completionEvent.parse(JSON.parse(data));
    const text = event.choices.find((c) => (c.index ?? 0) === 0)?.delta.content;
    if (!text) continue;
    if (answer.length + text.length > 16000) throw Error();
    answer += text;
    // Never publish a secret split across multiple deltas, including JSON escapes.
    pending += text;
    if (pending.includes(token)) throw Error();
    let cut = Math.max(0, pending.length - token.length + 1);
    while (cut < pending.length && !token.startsWith(pending.slice(cut))) cut++;
    if (cut) onChunk(pending.slice(0, cut));
    pending = pending.slice(cut);
  }
  // EOF before the terminator can mean an interrupted generation.
  throw Error();
}

export async function invoke(
  up: Upstream,
  payload: unknown,
  signal: AbortSignal,
  { key, onChunk }: { key?: string; onChunk?: (text: string) => void } = {},
): Promise<{ json: unknown } | { stream: string }> {
  try {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(45000)]);
    timeout.throwIfAborted();
    const response = await fetch(up.url, {
      method: "POST",
      redirect: "error",
      signal: timeout,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + up.token,
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      body: JSON.stringify(payload),
    });
    const type = response.headers
      .get("content-type")
      ?.split(";")[0]
      .trim()
      .toLowerCase();
    const stream = type === "text/event-stream" && onChunk;
    if (
      !response.ok ||
      !response.body ||
      (!stream && type !== "application/json")
    ) {
      await response.body?.cancel();
      throw Error();
    }
    const parts = readText(response.body, timeout);
    if (stream) {
      const result = await readCompletion(parts, up.token, timeout, (text) => {
        try {
          stream(text);
        } catch (cause) {
          throw new DeliveryError("下行响应写入失败", { cause });
        }
      });
      return { stream: result };
    }
    let raw = "";
    for await (const part of parts) raw += part;
    if (raw.includes(up.token)) throw Error();
    return { json: JSON.parse(raw) };
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof DeliveryError) throw error.cause;
    throw Error("上游服务请求失败，请检查连接、令牌、超时及响应格式");
  }
}

const answer = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({ content: z.string().trim().min(1).max(32000) }),
      }),
    )
    .min(1),
});
const ticket = z.object({ jobId: z.string().regex(/^[a-zA-Z0-9._-]{1,128}$/) });
export function integrations(env: Environment) {
  const llm = upstream(env, "RUNTIME_LLM");
  const train = upstream(env, "RUNTIME_TRAIN");
  const model = env.RUNTIME_LLM_MODEL?.trim();
  if (llm && !model) throw Error("请配置推理服务的模型名");
  const routes = new Map<string, { api: Upstream; model: string }>();
  if (llm && model) routes.set("primary", { api: llm, model });
  const fallback = upstream(env, "RUNTIME_FALLBACK");
  if (fallback) {
    const model = env.RUNTIME_FALLBACK_MODEL?.trim();
    if (!model) throw Error("备用模型缺少名称");
    routes.set("fallback", { api: fallback, model });
  }
  return (
    signal: AbortSignal,
    scope: string,
  ): Pick<Services, "generate" | "train" | "infer" | "upstreams"> => {
    const result: Pick<Services, "generate" | "train" | "infer" | "upstreams"> =
      {};
    if (routes.size) {
      result.upstreams = [...routes.keys()];
      result.infer = async (route, prompt, maximum) => {
        const config = routes.get(route);
        if (!config) throw Error("未绑定目标推理服务");
        const payload = {
          model: config.model,
          stream: false,
          max_tokens: maximum,
          messages: [{ role: "user", content: prompt }],
        };
        const res = await invoke(
          config.api,
          payload,
          AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        );
        if (!("json" in res)) throw Error("推理返回的消息无效");
        const output = answer
          .extend({
            usage: z
              .object({
                prompt_tokens: z.number().int().nonnegative(),
                completion_tokens: z.number().int().nonnegative(),
              })
              .optional(),
          })
          .parse(res.json);
        return {
          text: output.choices[0].message.content,
          input: output.usage?.prompt_tokens,
          output: output.usage?.completion_tokens,
        };
      };
    }
    if (llm)
      result.generate = async (prompt, onChunk) => {
        const res = await invoke(
          llm,
          {
            model,
            stream: !!onChunk,
            messages: [{ role: "user", content: prompt }],
          },
          signal,
          { onChunk },
        );
        if ("stream" in res) return res.stream;
        const output = answer.safeParse(res.json);
        if (!output.success) throw Error("推理返回的消息无效");
        const text = output.data.choices[0].message.content;
        if (text.includes(llm.token) || (onChunk && text.length > 16000))
          throw Error("推理返回的消息无效");
        signal.throwIfAborted();
        onChunk?.(text);
        return text;
      };
    if (train)
      result.train = async (payload) => {
        // Stable across retries of the same uncommitted project version.
        const key = createHash("sha256")
          .update(scope)
          .update("\n")
          .update(JSON.stringify(payload))
          .digest("hex");
        const res = await invoke(train, payload, signal, { key });
        if (!("json" in res)) throw Error("训练服务未返回有效的任务编号");
        const output = ticket.safeParse(res.json);
        if (!output.success) throw Error("训练服务未返回有效的任务编号");
        return output.data.jobId;
      };
    return result;
  };
}

// Operators can expose authenticated service-readiness endpoints. Never send DB credentials here.
export function probes(env: Environment) {
  const names = [
    "MYSQL",
    "REDIS",
    "MILVUS",
    "MINIO",
    "LANGFUSE",
    "LLM",
    "TRAIN",
  ] as const;
  const checks = names.flatMap((name) => {
    const up = upstream(env, "RUNTIME_" + name + "_HEALTH");
    return up ? [{ name, up }] : [];
  });
  return async (signal: AbortSignal) =>
    Promise.all(
      checks.map(async ({ name, up }) => {
        try {
          const response = await fetch(up.url, {
            headers: { Authorization: "Bearer " + up.token },
            signal: AbortSignal.any([signal, AbortSignal.timeout(2500)]),
            redirect: "error",
          });
          await response.body?.cancel();
          if (response.ok) return name + " 探针正常";
        } catch {
          signal.throwIfAborted();
        }
        return name + " 探针不可用";
      }),
    );
}
