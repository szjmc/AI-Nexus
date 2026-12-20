import initSqlJs from "sql.js";
import { checkSize, type Services, type SqlRow } from "./core";

let engine: ReturnType<typeof initSqlJs> | undefined;
function sqlite() {
  // The browser export is built without Node APIs. The default Node export
  // resolves its own .wasm relative to the installed package.
  return (engine ??= initSqlJs(
    typeof self === "undefined"
      ? undefined
      : {
          locateFile: () =>
            new URL("sql.js/dist/sql-wasm-browser.wasm", import.meta.url).href,
        },
  ));
}
export async function warmSql() {
  await sqlite();
}

const identifier = /^[a-zA-Z_][a-zA-Z_0-9]{0,47}$/;
const quote = (name: string) => '"' + name + '"';
const invalid = (): never => {
  throw Error("仅允许受控 SELECT 模板，参数必须使用 ?，数据源为 records");
};

// Compile a small SELECT grammar instead of running raw text. In particular,
// input cannot introduce comments, literals, expressions, joins or subqueries.
function compile(sql: string, params: (string | number)[], columns: string[]) {
  if (
    typeof sql !== "string" ||
    !sql ||
    sql.length > 1500 ||
    params.length > 32
  )
    invalid();
  const found =
    sql.match(/[a-zA-Z_][a-zA-Z_0-9]*|[0-9]+|<=|>=|<>|!=|\S/g) || [];
  const tokens: string[] = Array.from(found);
  const at = () => tokens[0]?.toUpperCase();
  const accept = (v: string) => at() === v && !!tokens.shift();
  const need = (v: string) => {
    if (!accept(v)) invalid();
  };
  const name = () => {
    const n = tokens.shift() ?? invalid();
    if (!identifier.test(n)) invalid();
    return n;
  };
  const aliases = new Set<string>();
  const empty = !columns.length;
  function field(allowAlias = false) {
    const n = name();
    if (!(allowAlias && aliases.has(n)) && !columns.includes(n)) {
      if (!empty) throw Error("未识别的查询字段 · " + n);
      columns.push(n);
    }
    return quote(n);
  }
  let bound = 0;
  const arg = () => {
    need("?");
    const value = params[bound++];
    if (
      !(typeof value === "string" && value.length <= 512) &&
      !(typeof value === "number" && Number.isFinite(value))
    )
      invalid();
    return value;
  };
  need("SELECT");
  const fields: string[] = [];
  if (accept("*")) fields.push("*");
  else
    do {
      let entry: string;
      const fn = at();
      if (
        ["COUNT", "SUM", "AVG", "MIN", "MAX"].includes(fn) &&
        tokens[1] === "("
      ) {
        tokens.shift();
        tokens.shift();
        const target = fn === "COUNT" && accept("*") ? "*" : field();
        need(")");
        entry = fn + "(" + target + ")";
      } else entry = field();
      if (accept("AS")) {
        const alias = name();
        if (aliases.has(alias)) invalid();
        aliases.add(alias);
        entry += " AS " + quote(alias);
      }
      fields.push(entry);
    } while (accept(","));
  need("FROM");
  need("RECORDS");
  let text = "SELECT " + fields.join(", ") + " FROM records";
  if (accept("WHERE")) {
    const predicates: string[] = [];
    do {
      const left = field();
      const op = tokens.shift()?.toUpperCase() ?? invalid();
      if (!["=", ">", "<", ">=", "<=", "!=", "<>", "LIKE"].includes(op))
        invalid();
      arg();
      predicates.push(left + " " + op + " ?");
    } while (accept("AND"));
    text += " WHERE " + predicates.join(" AND ");
  }
  if (accept("GROUP")) {
    need("BY");
    text += " GROUP BY " + field();
  }
  if (accept("ORDER")) {
    need("BY");
    const order: string[] = [];
    do {
      const col = field(true);
      order.push(
        col + (accept("DESC") ? " DESC" : accept("ASC") ? " ASC" : ""),
      );
    } while (accept(","));
    text += " ORDER BY " + order.join(", ");
  }
  let limit = "200";
  if (accept("LIMIT")) {
    const parameter = at() === "?";
    const value = parameter ? arg() : Number(tokens.shift());
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > 200
    )
      invalid();
    limit = parameter ? "?" : String(value);
  }
  if (tokens.length || bound !== params.length || columns.length > 32)
    invalid();
  return text + " LIMIT " + limit;
}

export const query: Services["query"] = async (rows, sql, params) => {
  if (rows.length > 10000) throw Error("单次问数最多处理 10000 条记录");
  checkSize(rows);
  const columns = Object.keys(rows[0] ?? {});
  if (
    (rows.length && !columns.length) ||
    columns.length > 32 ||
    columns.some((n) => !identifier.test(n)) ||
    new Set(columns.map((n) => n.toLowerCase())).size !== columns.length
  )
    throw Error("非法字段名或列数超出限制");
  const text = compile(sql, params, columns);
  if (!columns.length) columns.push("id");
  const SQL = await sqlite(),
    db = new SQL.Database();
  try {
    db.run("BEGIN");
    db.run("CREATE TABLE records (" + columns.map(quote).join(",") + ")");
    const stmt = db.prepare(
      "INSERT INTO records VALUES (" + columns.map(() => "?").join(",") + ")",
    );
    try {
      for (const row of rows) {
        if (!row || Object.keys(row).length !== columns.length)
          throw Error("每条记录必须使用相同字段");
        stmt.run(
          columns.map((n) => {
            const value = row[n];
            if (
              !Object.hasOwn(row, n) ||
              !(
                value === null ||
                typeof value === "string" ||
                (typeof value === "number" && Number.isFinite(value))
              )
            )
              throw Error("列值只接受文本、数值或空值");
            return value;
          }),
        );
      }
    } finally {
      stmt.free();
    }
    db.run("COMMIT");
    db.run("PRAGMA query_only=ON");
    const result = db.exec(text, params)[0];
    if (!result) return [];
    return result.values.map(
      (row) =>
        Object.fromEntries(result.columns.map((n, i) => [n, row[i]])) as SqlRow,
    );
  } finally {
    db.close();
  }
};
