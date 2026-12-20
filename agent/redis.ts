import { createHash, randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { Redis, type RedisOptions } from "ioredis";

// Use explicit connection fields. URL parameters may otherwise override
// the validated destination or switch the client to a local socket.
function options(value: string): RedisOptions {
  try {
    const url = new URL(value);
    const tls = url.protocol === "rediss:";
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    const db = Number(url.pathname.slice(1));
    if (
      !host ||
      url.port === "0" ||
      url.search ||
      url.hash ||
      !/^\/?\d*$/.test(url.pathname) ||
      !Number.isSafeInteger(db) ||
      (!tls &&
        (url.protocol !== "redis:" ||
          !["localhost", "127.0.0.1", "::1"].includes(host)))
    )
      throw Error();
    return {
      host: !tls && host === "localhost" ? "127.0.0.1" : host,
      family: isIP(host),
      port: Number(url.port || 6379),
      username: decodeURIComponent(url.username) || undefined,
      password: decodeURIComponent(url.password) || undefined,
      db,
      tls: tls
        ? {
            rejectUnauthorized: true,
            servername: isIP(host) ? undefined : host,
          }
        : undefined,
    };
  } catch {
    throw Error("Redis 地址无效，远程连接必须使用 rediss 和有效证书");
  }
}

// A delayed release must not delete a new owner's lock after the lease expires.
const release = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0`;

export async function redis(url: string) {
  const config = options(url);
  const client = new Redis({
    ...config,
    lazyConnect: true,
    disableClientInfo: true,
    connectTimeout: 3000,
    commandTimeout: 2500,
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 0,
  });
  client.on("error", () => {
    /* Never log connection strings or command arguments. */
  });
  const ping = async () => {
    try {
      return (await client.ping()) === "PONG";
    } catch {
      return false;
    }
  };
  try {
    await client.connect();
    // ioredis reports failed initial SELECT via its error event, even when
    // connect() resolves. Verify non-default DB selection before using a lock.
    if (config.db) await client.select(config.db);
    if (!(await ping())) throw Error();
  } catch {
    client.disconnect();
    throw Error("Redis 连接失败，请检查配置和服务状态");
  }
  return {
    ping,
    async acquire(id: string) {
      const key = "nexus:lock:" + createHash("sha256").update(id).digest("hex");
      const owner = randomUUID();
      try {
        if ((await client.set(key, owner, "PX", 75000, "NX")) !== "OK")
          return null;
      } catch {
        throw Error("Redis 项目锁不可用");
      }
      return async () => {
        try {
          await client.eval(release, 1, key, owner);
        } catch {
          throw Error("Redis 项目锁释放失败，将在租期结束后自动释放");
        }
      };
    },
    async close() {
      client.disconnect();
    },
  };
}
