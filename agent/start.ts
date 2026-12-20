import { mysql } from "./mysql";
import { redis } from "./redis";
import { milvus } from "./milvus";
import { registry } from "../src/runtime/registry";
import { codes } from "../src/runtime/core";
import { agent } from "./server";
import { sqlite, postgres } from "./store";
import { integrations, probes } from "./integrations";
import { endpoint } from "../src/runtime/real";
import { join } from "node:path";
import { homedir } from "node:os";
import { existsSync } from "node:fs";
import { once } from "node:events";

async function start() {
  const env = process.env;
  const origin = env.RUNTIME_ORIGIN ?? "http://127.0.0.1:3100";
  const parsedOrigin = new URL(origin);
  if (
    origin !== parsedOrigin.origin ||
    !(
      parsedOrigin.protocol === "https:" ||
      (parsedOrigin.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(parsedOrigin.hostname))
    )
  )
    throw Error("来源格式不正确");
  const host = new URL(
    endpoint(env.RUNTIME_PUBLIC_URL ?? "http://127.0.0.1:8110"),
  ).host;
  const users = env.RUNTIME_USERS
    ? JSON.parse(env.RUNTIME_USERS)
    : [
        {
          subject: env.RUNTIME_SUBJECT ?? "owner",
          token: env.RUNTIME_TOKEN ?? "",
          projects: codes,
          write: true,
          expires: Date.now() + 3600000,
        },
      ];
  const services = integrations(env);
  const vectors = milvus(env);
  const health = probes(env);
  if (
    !Array.isArray(users) ||
    !users.length ||
    (!env.RUNTIME_USERS && !env.RUNTIME_TOKEN)
  )
    throw Error("请配置 Agent 凭证");
  if (env.RUNTIME_MYSQL_URL && env.RUNTIME_POSTGRES_URL)
    throw Error("只能选择一种主数据库");
  const store = env.RUNTIME_MYSQL_URL
    ? await mysql(env.RUNTIME_MYSQL_URL)
    : env.RUNTIME_POSTGRES_URL
      ? await postgres(env.RUNTIME_POSTGRES_URL)
      : sqlite(env.RUNTIME_DB ?? join(homedir(), ".ai-nexus-agent.sqlite"));
  let locks: Awaited<ReturnType<typeof redis>> | undefined;
  async function close() {
    await Promise.allSettled([store.close(), locks?.close()]);
  }
  try {
    if (env.RUNTIME_REDIS_URL) locks = await redis(env.RUNTIME_REDIS_URL);
    const server = agent({
      locks,
      vectors,
      origin,
      host,
      users,
      store,
      registry,
      integrations: services,
      probes: health,
    });
    const listen =
      env.RUNTIME_DOCKER === "1" && existsSync("/.dockerenv")
        ? "0.0.0.0"
        : "127.0.0.1";
    server.listen(8110, listen);
    await once(server, "listening");
    console.log("AI Nexus Agent · " + listen + ":8110");
    for (const event of ["SIGTERM", "SIGINT"] as const)
      process.once(event, () => server.close(() => void close()));
  } catch (error) {
    await close();
    throw error;
  }
}
start().catch(() => {
  console.error("Agent 启动失败，请检查数据库、令牌、来源与部署配置");
  process.exitCode = 1;
});
