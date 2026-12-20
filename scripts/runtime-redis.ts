import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Redis } from "ioredis";
import { redis } from "../agent/redis";

const loopback = "127.0.0.1";

async function freePort() {
  const socket = createServer();
  socket.listen(0, loopback);
  await once(socket, "listening");
  const address = socket.address();
  socket.close();
  await once(socket, "close");
  assert.ok(address && typeof address === "object");
  return address.port;
}

async function exercise(port: number, password: string, pid: number) {
  const url = "redis://:" + password + "@" + loopback + ":" + port;
  const inspector = new Redis({
    host: loopback,
    port,
    password,
    disableClientInfo: true,
    retryStrategy: null,
    commandTimeout: 2000,
    connectTimeout: 2000,
  });
  inspector.on("error", () => {});
  const clients: Awaited<ReturnType<typeof redis>>[] = [];
  try {
    // Ensure we are talking to the password-protected process just spawned.
    const info = await inspector.info("server");
    assert.equal(Number(/^process_id:(\d+)/m.exec(info)?.[1]), pid);
    for (const bad of [
      "redis://example.invalid",
      url + "?host=elsewhere",
      "http://localhost:" + port,
      url + "/invalid",
    ]) {
      await assert.rejects(redis(bad), /地址无效/);
    }
    await assert.rejects(redis(url + "/999"), /连接失败/);
    clients.push(await redis(url + "/1"));
    clients.push(await redis(url + "/1"));
    const [a, b] = clients;
    assert.ok(await a.ping());
    assert.ok(await b.ping());
    const id = "tester:PRJ-01";
    const pair = await Promise.all([a.acquire(id), b.acquire(id)]);
    const holder = pair.findIndex(Boolean);
    const old = pair[holder];
    const other = clients[1 - holder];
    assert.ok(old);
    assert.equal(pair[1 - holder], null);
    assert.equal(await inspector.dbsize(), 0);
    await inspector.select(1);
    const keys = await inspector.keys("nexus:lock:*");
    assert.equal(keys.length, 1);
    const key = keys[0];
    const ttl = await inspector.pttl(key);
    assert.ok(ttl > 70000 && ttl <= 75000);
    const owner = await inspector.get(key);
    assert.ok(owner);
    const independent = await other.acquire("tester:PRJ-02");
    assert.ok(independent);
    await independent();
    assert.equal(await other.acquire(id), null);

    // Shorten only our own test lease to exercise a delayed release.
    await inspector.pexpire(key, 1);
    await delay(25);
    const next = await other.acquire(id);
    assert.ok(next);
    assert.notEqual(await inspector.get(key), owner);
    await old();
    assert.equal(await clients[holder].acquire(id), null);
    await next();
    const acquired = await clients[holder].acquire(id);
    assert.ok(acquired);
    await acquired();
    assert.equal(await inspector.exists(key), 0);
    await a.close();
    assert.equal(await a.ping(), false);
    await assert.rejects(a.acquire(id), /项目锁不可用/);
    console.log(
      "Redis " +
        /^redis_version:(\S+)/m.exec(info)?.[1] +
        " 互斥、租期、过期重抢、令牌比对与释放通过",
    );
  } finally {
    inspector.disconnect();
    await Promise.all(clients.map((c) => c.close()));
  }
}

async function main() {
  const port = await freePort();
  const cwd = await mkdtemp(join(tmpdir(), "nexus-redis-"));
  const conf = join(cwd, "isolated.conf");
  const password = randomUUID();
  try {
    await writeFile(
      conf,
      [
        "bind " + loopback,
        "port " + port,
        "requirepass " + password,
        'save ""',
        "appendonly no",
        "loglevel notice",
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    const server = spawn(
      process.platform === "win32" ? "redis-server.exe" : "redis-server",
      ["isolated.conf"],
      {
        cwd,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const closed = new Promise<void>((resolve) =>
      server.once("close", () => resolve()),
    );
    const stop = () => {
      if (server.pid && server.exitCode === null && !server.killed)
        server.kill();
    };
    process.once("exit", stop);
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("隔离 Redis 启动超时")),
          10000,
        );
        let log = "";
        const read = (data: Buffer) => {
          log = (log + data.toString()).slice(-1000);
          if (/ready to accept connections/i.test(log)) {
            clearTimeout(timer);
            resolve();
          }
        };
        server.stdout.on("data", read);
        server.stderr.on("data", read);
        server.once("error", reject);
        server.once("close", (code) => {
          clearTimeout(timer);
          reject(
            Error(
              "隔离 Redis 提前退出，状态码 " +
                code +
                " " +
                log.replaceAll(password, "***"),
            ),
          );
        });
      });
      assert.ok(server.pid);
      await exercise(port, password, server.pid);
    } finally {
      stop();
      await closed;
      process.removeListener("exit", stop);
    }
  } finally {
    await unlink(conf);
    await rmdir(cwd);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
