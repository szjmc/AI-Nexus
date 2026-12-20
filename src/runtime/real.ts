import {
  type Adapter,
  type Code,
  type Command,
  type Health,
  type RequestOptions,
  type Snapshot,
  checkSize,
  limit,
  projectCode,
  readOnlyMessage,
  validateCommand,
} from "./core";
import { z } from "zod";

const envelope = z.object({
  version: z.number().int().nonnegative(),
  code: z.string(),
  history: z
    .array(
      z.object({
        id: z.string().max(128),
        at: z.number().int().nonnegative(),
        type: z.string().max(49),
        ms: z.number().nonnegative(),
        notes: z.array(z.string().max(300)).max(30),
      }),
    )
    .max(100),
  data: z.record(z.string(), z.unknown()),
  rows: z
    .array(z.record(z.string(), z.union([z.string(), z.number(), z.null()])))
    .max(200)
    .optional(),
});
const status = z.object({
  name: z.string().min(1).max(128),
  write: z.boolean().optional(),
  capabilities: z.array(z.string().min(1).max(128)).max(64),
});

const invalid = (): never => {
  throw Error(
    "仅允许 https://公共域名 或 http://127.0.0.1:8110，不能包含路径、凭证或参数",
  );
};

// Never turn a submitted URL into a same-origin server-side proxy request.
export function endpoint(value: string): string {
  const raw = value.trim();
  if (!/^https?:\/\/[a-z0-9.-]+(?::\d{1,5})?\/?$/i.test(raw)) invalid();
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return invalid();
  }
  const host = url.hostname;
  if (
    url.origin === "http://127.0.0.1:8110" &&
    /^http:\/\/127\.0\.0\.1:8110\/?$/.test(raw)
  )
    return url.origin;
  if (
    url.protocol !== "https:" ||
    !/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ||
    host.length > 253 ||
    /\.(?:localhost|local|invalid|test|internal|lan|home|arpa|onion|corp|example)$/.test(
      host,
    ) ||
    url.port === "0"
  )
    invalid();
  return url.origin;
}

const protocol = () => Error("服务未返回有效的 AI Nexus Runtime v1 响应");
const reflected = () =>
  Error("运行服务回传了访问令牌，已拦截响应。请检查服务并更换令牌。");

async function frames(
  response: Response,
  token: string,
  onFrame: (value: unknown) => void,
) {
  if (!response.body) throw protocol();
  // Check decoded keys as well as values. Escaped JSON can conceal a token
  // from a raw substring check, including inside an exportable snapshot.
  function parse(raw: string): unknown {
    return JSON.parse(raw, (key, value: unknown) => {
      if (
        key.includes(token) ||
        (typeof value === "string" && value.includes(token))
      )
        throw reflected();
      return value;
    });
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0,
    buf = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit * 2) throw Error("Runtime 响应超出容量限制");
      buf += decoder.decode(value, { stream: true });
      if (response.headers.get("Content-Type")?.includes("text/event-stream")) {
        buf = buf.replaceAll("\r\n", "\n");
        let stop;
        while ((stop = buf.indexOf("\n\n")) >= 0) {
          const part = buf.slice(0, stop);
          buf = buf.slice(stop + 2);
          if (!part.startsWith("data: ")) throw protocol();
          onFrame(parse(part.slice(6)));
        }
      }
    }
    buf += decoder.decode();
    if (
      buf &&
      response.headers.get("Content-Type")?.includes("application/json")
    )
      onFrame(parse(buf));
    else if (buf) throw protocol();
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// SSE boundaries need not align with a credential. Keep only the longest
// suffix that might still become a token and release unrelated text at once.
function safeChunk(
  text: string,
  token: string,
  emit?: (value: string) => void,
): string {
  if (text.includes(token)) throw reflected();
  let start = text.indexOf(
    token[0],
    Math.max(0, text.length - token.length + 1),
  );
  while (start !== -1 && !token.startsWith(text.slice(start))) {
    start = text.indexOf(token[0], start + 1);
  }
  const safe = start < 0 ? text : text.slice(0, start);
  if (safe) emit?.(safe);
  return start < 0 ? "" : text.slice(start);
}

export class Real implements Adapter {
  readonly #origin: string;
  readonly #token: string;
  #write?: boolean;
  constructor(address: string, token: string) {
    this.#origin = endpoint(address);
    if (!/^[!-~]{1,1024}$/.test(token)) throw Error("请输入有效的临时访问令牌");
    this.#token = token;
  }
  private async call(
    path: string,
    signal: AbortSignal,
    body?: string,
    emit?: (v: string) => void,
  ): Promise<unknown> {
    signal.throwIfAborted();
    const timer = AbortSignal.timeout(body ? 65000 : 10000);
    try {
      const response = await fetch(this.#origin + "/v1/" + path, {
        mode: "cors",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.any([timer, signal]),
        method: body ? "POST" : "GET",
        body,
        headers: {
          Authorization: "Bearer " + this.#token,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
      });
      if (!response.ok) {
        await response.body?.cancel();
        const messages: Record<number, string> = {
          400: "请求参数或操作不受支持",
          401: "访问令牌无效或已过期",
          403: "来源、项目或操作未授权",
          409: "项目已在其他窗口更新，请重新加载",
          413: "数据超出容量限制",
          429: "服务正在处理其他任务",
          503: "运行环境暂不可用",
          504: "任务超时",
        };
        throw Error(
          "HTTP " +
            response.status +
            " · " +
            (messages[response.status] ?? "请检查 Agent 状态和版本"),
        );
      }
      const content = response.headers.get("content-type") ?? "";
      if (!content.startsWith(body ? "text/event-stream" : "application/json"))
        throw protocol();
      let result: unknown;
      let pending = "";
      await frames(response, this.#token, (frame) => {
        if (!frame || typeof frame !== "object" || result !== undefined)
          throw protocol();
        if (body && "chunk" in frame && typeof frame.chunk === "string") {
          pending = safeChunk(pending + frame.chunk, this.#token, emit);
          return;
        }
        if (body && "error" in frame && typeof frame.error === "string") {
          if ((pending + frame.error).includes(this.#token)) throw reflected();
          throw Error(frame.error.slice(0, 180));
        }
        if (!("runtime" in frame && frame.runtime === 1 && "value" in frame))
          throw protocol();
        result = frame.value;
      });
      if (!result) throw protocol();
      if (pending) emit?.(pending);
      return result;
    } catch (e) {
      signal.throwIfAborted();
      if (timer.aborted) throw Error("Runtime 响应超时，请核对运行记录后重试");
      if (e instanceof SyntaxError || e instanceof RangeError) throw protocol();
      if (e instanceof TypeError)
        throw Error(
          "无法连接 Runtime，请检查地址、HTTPS、浏览器网络权限与来源白名单",
        );
      throw e;
    }
  }
  async health(signal: AbortSignal): Promise<Health> {
    const result = status.safeParse(await this.call("health", signal));
    if (!result.success) throw protocol();
    this.#write = result.data.write;
    return result.data;
  }
  private snapshot(value: unknown, code: Code): Snapshot {
    const parsed = envelope.safeParse(value);
    if (!parsed.success || parsed.data.code !== code) throw protocol();
    checkSize(parsed.data);
    return { ...parsed.data, code };
  }
  async read(code: Code, signal: AbortSignal) {
    return this.snapshot(
      await this.call("projects/" + projectCode(code), signal),
      code,
    );
  }
  async execute(
    code: Code,
    version: number,
    command: Command,
    options: RequestOptions,
  ) {
    if (this.#write === false) throw Error(readOnlyMessage);
    validateCommand(command);
    const value = this.snapshot(
      await this.call(
        "projects/" + projectCode(code),
        options.signal,
        JSON.stringify({ version, command }),
        options.onChunk,
      ),
      code,
    );
    if (value.version !== version + 1) throw protocol();
    return value;
  }
}
