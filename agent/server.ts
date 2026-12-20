import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  type Code,
  type Registry,
  type Services,
  validateCommand,
  codes,
  limit,
} from "../src/runtime/core";
import { query } from "../src/runtime/sql";
import type { Store } from "./store";

export type Credential = {
  subject: string;
  token: string;
  expires: number;
  projects: readonly Code[];
  write: boolean;
};
type Settings = {
  vectors?: Services["vectors"];
  locks?: Pick<
    Awaited<ReturnType<typeof import("./redis").redis>>,
    "acquire" | "ping"
  >;
  origin: string;
  host: string;
  users: Credential[];
  store: Store;
  registry: Registry;
  integrations?: (
    signal: AbortSignal,
    scope: string,
  ) => Pick<Services, "generate" | "train" | "infer" | "upstreams">;
  probes?: (signal: AbortSignal) => Promise<string[]>;
};
class Rejected extends Error {
  constructor(readonly status: number) {
    super("HTTP " + status);
  }
}
function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}
function digest(token: string) {
  return createHash("sha256").update(token).digest();
}
async function body(request: IncomingMessage) {
  const cap = limit + 256;
  if (!/^application\/json(?:;|$)/i.test(request.headers["content-type"] ?? ""))
    throw new Rejected(400);
  if (Number(request.headers["content-length"]) > cap) throw new Rejected(413);
  let bytes = 0;
  const parts: Buffer[] = [];
  for await (const part of request.iterator({ destroyOnReturn: false })) {
    bytes += part.length;
    if (bytes > cap) throw new Rejected(413);
    parts.push(part);
  }
  try {
    const { version, command } = JSON.parse(
      Buffer.concat(parts).toString("utf8"),
    );
    if (!Number.isSafeInteger(version) || version < 0) throw new Rejected(400);
    validateCommand(command);
    return { version, command };
  } catch {
    throw new Rejected(400);
  }
}
export function agent(settings: Settings) {
  const { store, registry } = settings;
  const users = settings.users.map(({ token, ...user }) => {
    if (
      typeof token !== "string" ||
      typeof user.subject !== "string" ||
      !/^[!-~]{32,1024}$/.test(token) ||
      !Array.isArray(user.projects) ||
      !user.projects.length ||
      user.projects.some((p) => !codes.includes(p)) ||
      !/^[A-Za-z0-9._-]{1,80}$/.test(user.subject) ||
      !Number.isSafeInteger(user.expires) ||
      typeof user.write !== "boolean"
    )
      throw Error("请检查 Agent 的主体、令牌、过期时间和权限配置");
    return { ...user, hash: digest(token) };
  });
  if (
    !users.length ||
    new Set(users.map((u) => u.hash.toString("hex"))).size !== users.length
  )
    throw Error("必须为每个主体配置独立令牌");
  const active = new Set<string>();
  const server = createServer(async (request, res) => {
    const cancel = new AbortController();
    const signal = AbortSignal.any([cancel.signal, AbortSignal.timeout(60000)]);
    const deadline = Date.now() + 60000;
    res.once("close", () => cancel.abort());
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Vary", "Origin");
    let release: (() => Promise<void>) | undefined;
    let subject = "-",
      resource = "-",
      operation = "request",
      lock: string | undefined;
    function sse(value: unknown) {
      res.write("data: " + JSON.stringify(value) + "\n\n");
    }
    try {
      if (
        request.headers.host !== settings.host ||
        request.headers.origin !== settings.origin
      )
        throw new Rejected(403);
      res.setHeader("Access-Control-Allow-Origin", settings.origin);
      if (request.method === "OPTIONS") {
        res.setHeader("Access-Control-Allow-Methods", "GET, POST");
        res.setHeader(
          "Access-Control-Allow-Headers",
          "authorization, content-type",
        );
        res.writeHead(204);
        res.end();
        return;
      }
      const key = request.headers.authorization?.match(
        /^Bearer ([!-~]{32,1024})$/,
      )?.[1];
      if (!key) throw new Rejected(401);
      const hash = digest(key);
      const user = users.find((u) => timingSafeEqual(hash, u.hash));
      if (!user || user.expires <= Date.now()) throw new Rejected(401);
      subject = user.subject;
      const expires = user.expires;
      function authorize() {
        signal.throwIfAborted();
        // Synchronous indexing can block the timer callback past the deadline.
        if (Date.now() >= deadline) throw new Rejected(504);
        if (expires <= Date.now()) throw new Rejected(401);
      }
      if (request.url === "/v1/health" && request.method === "GET") {
        operation = "health";
        const services = settings.integrations?.(signal, "") ?? {};
        const probes = (await settings.probes?.(signal)) ?? [];
        if (settings.locks && !(await settings.locks.ping()))
          throw new Rejected(503);
        authorize();
        await store.audit(subject, resource, operation, 200);
        return json(res, 200, {
          runtime: 1,
          value: {
            name: "AI Nexus Agent",
            write: user.write,
            capabilities: [
              store.name,
              "SSE",
              "SQLite WASM",
              "BM25",
              ...(settings.vectors && user.projects.includes("PRJ-01")
                ? ["Milvus"]
                : ["本地向量"]),
              ...(settings.locks ? ["Redis 互斥锁"] : []),
              ...user.projects,
              ...(user.write &&
              services.generate &&
              user.projects.some((c) => c === "PRJ-01" || c === "PRJ-06")
                ? ["llm"]
                : []),
              ...(user.write &&
              services.train &&
              user.projects.includes("PRJ-05")
                ? ["train"]
                : []),
              ...(user.write && user.projects.includes("PRJ-06")
                ? (services.upstreams?.map((n) => "model:" + n) ?? [])
                : []),
              ...probes,
            ],
          },
        });
      }
      const code = codes.find((c) => request.url === "/v1/projects/" + c);
      if (!code) throw new Rejected(404);
      resource = code;
      if (!user.projects.includes(code)) throw new Rejected(403);
      const snapshot = async () =>
        (await store.read(subject, code)) ?? registry.initial(code);
      if (request.method === "GET") {
        operation = "read";
        const value = await snapshot();
        authorize();
        await store.audit(subject, code, operation, 200);
        return json(res, 200, { runtime: 1, value });
      }
      if (request.method !== "POST") throw new Rejected(405);
      if (!user.write) throw new Rejected(403);
      // Bound concurrent uploads as well as active computations.
      const id = subject + ":" + code;
      if (active.has(id) || active.size >= 8) throw new Rejected(429);
      lock = id;
      active.add(id);
      const { version, command } = await body(request);
      operation = command.type;
      if (settings.locks) {
        const acquired = await settings.locks.acquire(id);
        if (!acquired) throw new Rejected(429);
        release = acquired;
        authorize();
      }
      const previous = await snapshot();
      if (previous.version !== version) throw new Rejected(409);
      authorize();
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      let sent = 0;
      const services = {
        ...settings.integrations?.(signal, id + ":" + version),
      };
      if (code !== "PRJ-01" && code !== "PRJ-06") delete services.generate;
      if (code !== "PRJ-05") delete services.train;
      if (code !== "PRJ-06") {
        delete services.infer;
        delete services.upstreams;
      }
      const next = await registry.dispatch(previous, version, command, {
        query,
        signal,
        vectors: code === "PRJ-01" ? settings.vectors : undefined,
        ...services,
        emit(chunk) {
          authorize();
          sent += Buffer.byteLength(chunk) + 28;
          if (sent > limit / 2) throw new Rejected(413);
          sse({ chunk });
        },
      });
      authorize();
      if (!(await store.commit(subject, next))) throw new Rejected(409);
      sse({ runtime: 1, value: next });
      res.end();
    } catch (e) {
      const status = signal.aborted
        ? 504
        : e instanceof Rejected
          ? e.status
          : res.headersSent
            ? 422
            : 503;
      try {
        await store.audit(subject, resource, operation, status);
      } catch {
        console.warn("Agent audit unavailable");
      }
      if (res.destroyed) return;
      if (res.headersSent) {
        const reasons: Record<number, string> = {
          401: "访问令牌已过期",
          409: "版本冲突，请重新加载",
          413: "响应超出容量限制",
          504: "任务超时",
        };
        const message = e instanceof Error ? e.message : "";
        const safe =
          /^[\u4e00-\u9fff，。、·0-9\s]+$/u.test(message) &&
          message.length < 100;
        sse({
          error:
            reasons[status] ??
            (safe ? message : "任务执行失败，请核对输入、项目状态和服务配置"),
        });
        res.end();
      } else json(res, status, { status });
    } finally {
      if (release)
        await release().catch(() =>
          console.warn("Redis release failed, awaiting expiry"),
        );
      if (lock) active.delete(lock);
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.maxConnections = 64;
  return server;
}
