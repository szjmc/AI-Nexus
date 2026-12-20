import { isIP } from "node:net";
import { createPublicKey } from "node:crypto";
import {
  createPool,
  type PoolOptions,
  type ResultSetHeader,
  type RowDataPacket,
} from "mysql2/promise";
import type { Store } from "./store";

function options(value: string): PoolOptions {
  // Parse only the fields we support. Passing a URI to mysql2 also accepts
  // query options such as socketPath, host and ssl, overriding the authority.
  try {
    if (
      !/^mysql:\/\/[^/?#\\\s]+\/[^/?#\\\s]+(?:\?(?:sslmode=verify-full|serverPublicKey=[\w%.-]{1,8192}))?$/.test(
        value,
      )
    )
      throw Error();
    const url = new URL(value);
    const host = url.hostname === "[::1]" ? "::1" : url.hostname.toLowerCase();
    const database = decodeURIComponent(url.pathname.slice(1));
    const user = decodeURIComponent(url.username);
    const password = decodeURIComponent(url.password);
    const local = ["localhost", "127.0.0.1", "::1"].includes(host);
    const tls = url.search === "?sslmode=verify-full";
    const pem = url.searchParams.get("serverPublicKey");
    if (pem && (!local || !/^-----BEGIN (?:RSA )?PUBLIC KEY-----/.test(pem)))
      throw Error();
    const serverPublicKey = pem ? createPublicKey(pem) : undefined;
    if (serverPublicKey && serverPublicKey.asymmetricKeyType !== "rsa")
      throw Error();
    // mysql2 uses a DNS name as the TLS server name. Remote numeric
    // addresses must not silently bypass that identity check.
    if (
      !user ||
      !password ||
      /[\p{Cc}]/u.test(user + password) ||
      !/^[\p{L}\p{N}_-]{1,64}$/u.test(database) ||
      !host ||
      host.length > 253 ||
      url.port === "0" ||
      (!local &&
        (!tls ||
          isIP(host) ||
          /^[\d.]+$/.test(host) ||
          !host
            .split(".")
            .every((label) =>
              /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label),
            )))
    )
      throw Error();
    return {
      host,
      port: Number(url.port || 3306),
      user,
      password,
      database,
      // Pin a local server's PEM when caching_sha2_password requests a
      // full authentication. Never request a key over an untrusted channel.
      serverPublicKey,
      allowPublicKeyRetrieval: false,
      charset: "utf8mb4",
      ssl: tls
        ? {
            rejectUnauthorized: true,
            verifyIdentity: true,
            minVersion: "TLSv1.2",
          }
        : undefined,
      multipleStatements: false,
      flags: ["-LOCAL_FILES"],
      connectTimeout: 3500,
      connectionLimit: 4,
      idleTimeout: 30000,
      queueLimit: 64,
    };
  } catch {
    throw Error(
      "请校验 MySQL 连接地址、账号和库名。非本机需使用 DNS 主机名及 sslmode=verify-full",
    );
  }
}

const snapshotTable = `
 CREATE TABLE IF NOT EXISTS nexus_snapshot (
   subject VARCHAR(80) NOT NULL, project VARCHAR(16) NOT NULL,
   version BIGINT UNSIGNED NOT NULL, body LONGTEXT NOT NULL,
   PRIMARY KEY(subject,project)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`;
const eventsTable = `
 CREATE TABLE IF NOT EXISTS nexus_events (
   at BIGINT NOT NULL, subject VARCHAR(80) NOT NULL, project VARCHAR(16) NOT NULL,
   operation VARCHAR(49) NOT NULL, status SMALLINT UNSIGNED NOT NULL,
   INDEX nexus_events_time (at)
 ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin`;
const event =
  "INSERT INTO nexus_events(at,subject,project,operation,status) VALUES(?,?,?,?,?)";
const read = "SELECT body FROM nexus_snapshot WHERE subject=? AND project=?";
const insert =
  "INSERT INTO nexus_snapshot(subject,project,version,body) VALUES(?,?,?,?)";
const update =
  "UPDATE nexus_snapshot SET version=?,body=? WHERE subject=? AND project=? AND version=?";

export async function mysql(connectionString: string): Promise<Store> {
  const pool = createPool(options(connectionString));
  try {
    for (const sql of [snapshotTable, eventsTable]) {
      await pool.query({ sql, timeout: 5000 });
    }
    // An existing table could silently ignore CREATE IF NOT EXISTS. Do not
    // rely on rollback or distinct case-sensitive identities in that case.
    const [verified] = await pool.query<RowDataPacket[]>(`
      SELECT t.TABLE_NAME FROM information_schema.TABLES t
      JOIN information_schema.COLUMNS c USING (TABLE_SCHEMA,TABLE_NAME)
      WHERE t.TABLE_SCHEMA=DATABASE() AND t.TABLE_NAME IN ('nexus_snapshot','nexus_events')
        AND t.ENGINE='InnoDB' AND c.COLUMN_NAME='subject' AND c.COLLATION_NAME='utf8mb4_bin'`);
    if (verified.length !== 2)
      throw Error("请使用独立的 MySQL InnoDB 数据库并核对主体字段的排序规则");
  } catch (error) {
    await pool.end();
    throw error;
  }
  return {
    name: "MySQL",
    async read(subject, code) {
      const [rows] = await pool.execute<RowDataPacket[]>(
        { sql: read, timeout: 5000 },
        [subject, code],
      );
      return rows.length ? JSON.parse(rows[0].body) : undefined;
    },
    async commit(subject, next) {
      const { version, code } = next;
      if (!Number.isSafeInteger(version) || version < 1) return false;
      const body = JSON.stringify(next);
      const client = await pool.getConnection();
      try {
        await client.beginTransaction();
        // A unique key arbitrates first writes. Subsequent writes compare
        // versions in the UPDATE itself, including across Agent processes.
        let saved: boolean;
        if (version === 1) {
          try {
            await client.execute({ sql: insert, timeout: 5000 }, [
              subject,
              code,
              version,
              body,
            ]);
            saved = true;
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ER_DUP_ENTRY")
              throw error;
            saved = false;
          }
        } else {
          const [result] = await client.execute<ResultSetHeader>(
            { sql: update, timeout: 5000 },
            [version, body, subject, code, version - 1],
          );
          saved = result.affectedRows === 1;
        }
        if (saved) {
          await client.execute({ sql: event, timeout: 5000 }, [
            Date.now(),
            subject,
            code,
            next.history[0].type,
            200,
          ]);
        }
        await client.commit();
        return saved;
      } catch (error) {
        await client.rollback().catch(() => client.destroy());
        throw error;
      } finally {
        client.release();
      }
    },
    async audit(subject, resource, operation, status) {
      await pool.execute({ sql: event, timeout: 5000 }, [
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
