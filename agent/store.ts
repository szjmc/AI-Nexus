import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import type { Code, Snapshot } from "../src/runtime/core";

export type Store = {
  name: string;
  read: (subject: string, code: Code) => Promise<Snapshot | undefined>;
  commit: (subject: string, next: Snapshot) => Promise<boolean>;
  audit: (
    subject: string,
    resource: string,
    operation: string,
    status: number,
  ) => Promise<void>;
  close: () => Promise<void>;
};
const schema = `
 CREATE TABLE IF NOT EXISTS nexus_snapshot(
   subject TEXT NOT NULL,project TEXT NOT NULL,version INTEGER NOT NULL,body TEXT NOT NULL,
   PRIMARY KEY(subject,project)
 );
 CREATE TABLE IF NOT EXISTS nexus_events(
   at BIGINT NOT NULL,subject TEXT NOT NULL,project TEXT NOT NULL,operation TEXT NOT NULL,status INTEGER NOT NULL
 );
 CREATE INDEX IF NOT EXISTS nexus_events_time ON nexus_events(at);
`;
const write = `INSERT INTO nexus_snapshot(subject,project,version,body) VALUES(?,?,?,?)
 ON CONFLICT(subject,project) DO UPDATE SET version=excluded.version,body=excluded.body
 WHERE nexus_snapshot.version=excluded.version-1`;
const event =
  "INSERT INTO nexus_events(at,subject,project,operation,status) VALUES(?,?,?,?,?)";
const read = "SELECT body FROM nexus_snapshot WHERE subject=? AND project=?";
export function sqlite(path: string): Store {
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;" + schema);
  const statement = db.prepare(write),
    select = db.prepare(read),
    audit = db.prepare(event);
  return {
    name: "SQLite",
    async read(subject, code) {
      const row = select.get(subject, code);
      return row && JSON.parse(String(row.body));
    },
    async commit(subject, next) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const saved = !!statement.run(
          subject,
          next.code,
          next.version,
          JSON.stringify(next),
        ).changes;
        if (saved)
          audit.run(Date.now(), subject, next.code, next.history[0].type, 200);
        db.exec("COMMIT");
        return saved;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    async audit(subject, resource, operation, status) {
      audit.run(Date.now(), subject, resource, operation, status);
    },
    async close() {
      db.close();
    },
  };
}

// Separate, explicitly provisioned database. Never inherit the website's DATABASE_URL.
export async function postgres(connectionString: string): Promise<Store> {
  let address: URL;
  try {
    address = new URL(connectionString);
  } catch {
    throw Error("PostgreSQL 地址格式无效");
  }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(address.hostname);
  // pg accepts connection overrides in the query string. Inspect only canonical
  // locations and reject duplicate modes rather than trusting the first one.
  const options = Array.from(address.searchParams.keys());
  if (
    !["postgres:", "postgresql:"].includes(address.protocol) ||
    !address.hostname ||
    address.hash ||
    address.pathname.length < 2 ||
    options.some(
      (key) =>
        ![
          "sslmode",
          "sslrootcert",
          "sslcert",
          "sslkey",
          "application_name",
        ].includes(key),
    ) ||
    new Set(options).size !== options.length ||
    (!local && address.searchParams.get("sslmode") !== "verify-full")
  )
    throw Error(
      "请校验数据库主机、库名和连接参数，非本机需 sslmode=verify-full",
    );
  const pool = new Pool({
    connectionString,
    max: 4,
    connectionTimeoutMillis: 3500,
    statement_timeout: 5000,
    idleTimeoutMillis: 30000,
  });
  pool.on("error", () => console.warn("Agent database connection lost"));
  try {
    await pool.query(schema);
  } catch (e) {
    await pool.end();
    throw e;
  }
  function sql(template: string) {
    let position = 0;
    return template.replace(/\?/g, () => "$" + ++position);
  }
  return {
    name: "PostgreSQL",
    async read(subject, code) {
      const row = (
        await pool.query<{ body: string }>(sql(read), [subject, code])
      ).rows[0];
      return row && JSON.parse(row.body);
    },
    async commit(subject, next) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await client.query(sql(write), [
          subject,
          next.code,
          next.version,
          JSON.stringify(next),
        ]);
        if (result.rowCount)
          await client.query(sql(event), [
            Date.now(),
            subject,
            next.code,
            next.history[0].type,
            200,
          ]);
        await client.query("COMMIT");
        return !!result.rowCount;
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
      }
    },
    async audit(subject, resource, operation, status) {
      await pool.query(sql(event), [
        Date.now(),
        subject,
        resource,
        operation,
        status,
      ]);
    },
    async close() {
      await pool.end();
    },
  };
}
