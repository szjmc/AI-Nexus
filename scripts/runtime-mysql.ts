// Only a disposable Windows MySQL instance is used. Never read an operator's
// connection string, server configuration or default data directory.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  createConnection,
  type Connection,
  type RowDataPacket,
} from "mysql2/promise";
import { mysql } from "../agent/mysql";
import type { Snapshot } from "../src/runtime/core";

const host = "127.0.0.1";
const database = "nexus_runtime_test";
const secret = () => randomBytes(24).toString("hex");
const admin = secret();
const password = secret() + ":@#%?";

async function freePort() {
  const listener = createServer();
  listener.listen(0, host);
  await once(listener, "listening");
  const address = listener.address();
  listener.close();
  await once(listener, "close");
  assert.ok(address && typeof address === "object");
  return address.port;
}

async function deadline<T>(promise: Promise<T>, milliseconds: number) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(Error("临时 MySQL 等待超时")),
          milliseconds,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function exercise(control: Connection, port: number, publicKey: string) {
  const base = `mysql://runtime:${encodeURIComponent(password)}@${host}:${port}/${database}`;
  const address = base + "?serverPublicKey=" + encodeURIComponent(publicKey);
  for (const invalid of [
    base + "?host=localhost",
    base + "?sslmode=verify-full&sslmode=disabled",
    base + "?ssl=false",
    base + "?socketPath=local",
    base + "?serverPublicKey=local.pem",
    base + "/other",
    base + "#fragment",
    base.replace(host, "database.invalid"),
    address.replace(host, "database.invalid"),
  ]) {
    await assert.rejects(mysql(invalid), /请校验 MySQL/);
  }
  const snapshot = (version: number, label: string): Snapshot => ({
    code: "PRJ-01",
    version,
    data: { label, content: "中文 📚 \\ ' ?".repeat(10000) },
    history: [
      { id: "sample", type: "upload", at: Date.now(), ms: 0, notes: [] },
    ],
  });
  const a = await mysql(address);
  try {
    assert.equal(a.name, "MySQL");
    assert.equal(await a.read("alice", "PRJ-01"), undefined);
    assert.equal(await a.commit("alice", snapshot(2, "out of order")), false);
    const b = await mysql(address);
    try {
      for (const version of [1, 2]) {
        const values = [snapshot(version, "one"), snapshot(version, "two")];
        const writes = await Promise.all([
          a.commit("alice", values[0]),
          b.commit("alice", values[1]),
        ]);
        assert.equal(writes.filter(Boolean).length, 1);
        assert.deepEqual(
          await a.read("alice", "PRJ-01"),
          values[writes.indexOf(true)],
        );
      }
      assert.equal(await b.commit("alice", snapshot(1, "stale")), false);
      assert.equal(await b.read("Alice", "PRJ-01"), undefined);
      assert.equal(await b.read("alice", "PRJ-02"), undefined);
      assert.equal(await b.commit("Alice", snapshot(1, "other user")), true);
      assert.equal(
        await b.commit("alice", {
          ...snapshot(1, "other project"),
          code: "PRJ-02",
        }),
        true,
      );
      await b.audit("alice", "PRJ-01", "read", 403);
    } finally {
      await b.close();
    }
  } finally {
    await a.close();
  }
  const reloaded = await mysql(address);
  try {
    const before = await reloaded.read("alice", "PRJ-01");
    assert.equal(before?.version, 2);
    assert.equal((await reloaded.read("Alice", "PRJ-01"))?.version, 1);
    assert.equal((await reloaded.read("alice", "PRJ-02"))?.version, 1);
    const [events] = await control.query<RowDataPacket[]>(
      "SELECT status FROM nexus_events WHERE subject='alice' AND project='PRJ-01' ORDER BY status",
    );
    assert.deepEqual(
      events.map((row) => row.status),
      [200, 200, 403],
    );
    // Refuse the audit INSERT at the database boundary after the snapshot
    // UPDATE, then check that the entire transaction was rolled back.
    await control.query(
      "CREATE TRIGGER reject_audit BEFORE INSERT ON nexus_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test audit denied'",
    );
    await assert.rejects(
      reloaded.commit("alice", snapshot(3, "rollback")),
      /test audit denied/,
    );
    assert.deepEqual(await reloaded.read("alice", "PRJ-01"), before);
  } finally {
    await reloaded.close();
  }
}

async function isolated(root: string) {
  const port = await freePort();
  const data = join(root, "data"),
    pid = join(root, "child.pid"),
    setup = join(root, "setup.sql");
  await mkdir(data);
  await writeFile(
    setup,
    [
      `ALTER USER 'root'@'localhost' IDENTIFIED BY '${secret()}';`,
      `CREATE DATABASE ${database} CHARACTER SET utf8mb4;`,
      `CREATE USER 'control'@'${host}' IDENTIFIED BY '${admin}';`,
      `GRANT SHUTDOWN ON *.* TO 'control'@'${host}';`,
      `GRANT SELECT,TRIGGER ON ${database}.* TO 'control'@'${host}';`,
      `CREATE USER 'runtime'@'${host}' IDENTIFIED BY '${password}';`,
      `GRANT CREATE,SELECT,INSERT,UPDATE ON ${database}.* TO 'runtime'@'${host}';`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  const args = [
    "--no-defaults",
    "--no-monitor",
    "--console",
    "--mysqlx=OFF",
    "--skip-log-bin",
    "--skip-name-resolve",
    "--secure-file-priv=NULL",
    "--innodb-buffer-pool-size=32M",
    "--datadir=" + data,
    "--tmpdir=" + root,
    "--pid-file=" + pid,
    "--bind-address=" + host,
    "--port=" + port,
  ];
  async function run(initializing: boolean) {
    const child = spawn(
      "mysqld.exe",
      [
        ...args,
        initializing ? "--initialize-insecure" : "--init-file=" + setup,
      ],
      { cwd: root, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
    );
    let log = "";
    const ready = Promise.withResolvers<void>();
    const capture = (chunk: Buffer) => {
      log = (log + chunk.toString()).slice(-5000);
      if (
        log.includes("ready for connections") &&
        log.includes("port: " + port)
      )
        ready.resolve();
    };
    child.stdout.on("data", capture);
    child.stderr.on("data", capture);
    const closed = once(child, "close").then(([code]) => code);
    let control: Connection | undefined;
    let verified = false;
    try {
      if (initializing) {
        assert.equal(await deadline(closed, 90000), 0, "初始化临时 MySQL 失败");
        return;
      }
      await deadline(
        Promise.race([
          ready.promise,
          closed.then(() => {
            throw Error("临时 MySQL 已退出");
          }),
        ]),
        60000,
      );
      // Never probe a port that may be occupied by a different service.
      assert.equal(Number(await readFile(pid, "utf8")), child.pid);
      assert.equal(child.exitCode, null);
      const publicKey = await readFile(join(data, "public_key.pem"), "utf8");
      control = await createConnection({
        serverPublicKey: publicKey,
        host,
        port,
        database,
        user: "control",
        password: admin,
        connectTimeout: 3500,
      });
      const [identity] = await control.query<RowDataPacket[]>(
        "SELECT @@datadir AS folder, @@port AS port",
      );
      assert.equal(identity[0].port, port);
      assert.equal(await realpath(identity[0].folder), await realpath(data));
      verified = true;
      await exercise(control, port, publicKey);
    } catch (error) {
      // Startup errors can quote an entire setup statement. Print only
      // MySQL diagnostic identifiers, never the SQL or generated passwords.
      const diagnostics = log.match(/\[MY-\d+\]/g);
      if (!control && diagnostics) console.error(diagnostics.join(" "));
      throw error;
    } finally {
      if (control && verified) {
        await control.query({ sql: "SHUTDOWN", timeout: 5000 }).catch(() => {});
        await deadline(closed, 15000).catch(() => {});
      }
      control?.destroy();
      if (child.pid && child.exitCode === null) child.kill();
      await closed.catch(() => {});
    }
  }
  await run(true);
  await run(false);
}

async function main() {
  assert.equal(process.platform, "win32", "此脚本需要 Windows 版 mysqld.exe");
  const base = await realpath(tmpdir());
  const root = await mkdtemp(join(base, "nexus-mysql-"));
  try {
    await isolated(root);
  } finally {
    const resolved = await realpath(root);
    assert.equal(resolved, root);
    assert.equal(dirname(resolved), base);
    assert.match(basename(resolved), /^nexus-mysql-[a-zA-Z0-9]{6}$/);
    await rm(resolved, { recursive: true, maxRetries: 5, retryDelay: 250 });
  }
  console.log(
    "MySQL 事务、主体与项目隔离、并发版本、失败回滚及审计验证通过，临时实例已关闭并清理。",
  );
}

main().catch((error) => {
  console.error(
    error instanceof Error
      ? error.message.replace(/[a-f0-9]{48}/g, "[redacted]")
      : "MySQL 验证失败",
  );
  process.exitCode = 1;
});
