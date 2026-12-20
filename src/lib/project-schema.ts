import type { Project } from "./project-studio";

export type Field = {
  name: string;
  type: string;
  pk: boolean;
  fk?: string;
  index: boolean;
  nullable: boolean;
  fallback?: string;
  comment: string;
};
export type Table = { name: string; fields: Field[]; relation: string };
const references: Record<string, string> = {
  "document_chunks.doc_id": "documents",
  "document_chunks.parent_id": "document_chunks",
  "qa_messages.session_id": "qa_sessions",
  "applications.candidate_id": "candidates",
  "applications.job_id": "job_descriptions",
  "evaluations.app_id": "applications",
  "approval_requests.ticket_id": "tickets",
  "approval_requests.run_id": "workflow_runs",
  "supplier_quotes.sku_id": "skus",
  "replenishment_plans.sku_id": "skus",
  "forecasts.sku_id": "skus",
  "train_jobs.dataset_id": "datasets",
  "model_artifacts.job_id": "train_jobs",
  "usage_logs.key_id": "virtual_keys",
  "usage_logs.model_alias": "upstream_models.alias",
};
const labels: Record<string, string> = {
  status: "流程状态",
  title: "展示标题",
  content: "切片正文",
  query: "查询文本",
  answer: "答复正文",
  acl_roles: "允许访问的角色",
  embedding: "向量的 JSON 表示",
  masked_name: "脱敏名称",
  reviewer_status: "复核状态",
  cost_usd: "费用（美元）",
  qty: "采购数量",
  price: "单价",
  in_tok: "输入词元数",
  out_tok: "输出词元数",
  method: "训练方法",
  stage: "发布阶段",
  sha256: "内容摘要",
  s3_uri: "对象存储地址",
  exp_years: "工作年限",
  row_count: "记录数",
  tenant_id: "租户标识",
  model_alias: "上游模型别名",
};
const samples: Record<string, string> = {
  title: "示例记录",
  name: "训练集 A",
  masked_name: "候选人 A",
  content: "年假申请需主管批准",
  method: "LoRA",
  stage: "评估中",
  alias: "demo",
  model_alias: "demo",
  status: "ready",
  reviewer_status: "pending",
  severity: "P2",
  approval_status: "pending",
  acl_roles: '["staff"]',
};
export function schema(p: Project) {
  const entities = p.specJson.erEntities.flatMap((e) =>
    e.table === "qa_sessions / qa_messages"
      ? [
          { ...e, table: "qa_sessions", fields: "user_id" },
          { ...e, table: "qa_messages", fields: "session_id, " + e.fields },
        ]
      : [{ ...e }],
  );
  const add = (table: string, fields: string) =>
    entities.push({
      table,
      fields,
      pk: "id",
      relation: "由原关系补齐的教学表",
    });
  if (p.code === "PRJ-02") add("applications", "candidate_id, job_id, status");
  if (p.code === "PRJ-03") {
    add("workflow_runs", "status, started_at");
    const approval = entities.find((e) => e.table === "approval_requests");
    if (approval) approval.fields += ", ticket_id";
  }
  if (p.code === "PRJ-04") add("forecasts", "sku_id, p50, p90");
  return entities.map(({ table: name, pk, fields, relation }): Table => ({
    name,
    relation,
    fields: [pk, ...fields.split(",")].map((raw) => {
      const field = raw.trim().split(/[\s\[]/)[0];
      const fk = references[name + "." + field];
      const type =
        field === pk ||
        /(^id$|_id$|_tok$|_ms$|_limit$|qty|weight_g|page_no|years|row_count|moq|_days|priority|p50|p90)/.test(
          field,
        )
          ? "INTEGER"
          : /cost|price$|ratio|pct|usd|^weight$/.test(field)
            ? "REAL"
            : "TEXT";
      return {
        name: field,
        type,
        pk: field === pk,
        fk,
        index: !!fk || ["status", "tenant_id", "alias"].includes(field),
        nullable:
          /parent_id|feedback|assignee|_md|metrics_json|eval_summary/.test(
            field,
          ),
        fallback: field === "status" ? "'pending'" : undefined,
        comment:
          field === pk
            ? "唯一标识"
            : fk
              ? "关联 " + fk
              : (labels[field] ??
                (field.endsWith("_json")
                  ? "JSON 文本"
                  : field.replaceAll("_", " "))),
      };
    }),
  }));
}
export function ddl(table: Table) {
  const columns = table.fields.map(
    (f) =>
      f.name +
      " " +
      f.type +
      (f.pk ? " PRIMARY KEY" : f.nullable ? "" : " NOT NULL") +
      (f.fallback ? " DEFAULT " + f.fallback : "") +
      (f.name === "alias" ? " UNIQUE" : "") +
      (f.fk
        ? " REFERENCES " +
          f.fk.split(".")[0] +
          "(" +
          (f.fk.split(".")[1] || "id") +
          ")"
        : ""),
  );
  return (
    "CREATE TABLE " +
    table.name +
    " (\n  " +
    columns.join(",\n  ") +
    "\n);\n" +
    table.fields
      .filter((f) => f.index && f.name !== "alias")
      .map(
        (f) =>
          "CREATE INDEX idx_" +
          table.name +
          "_" +
          f.name +
          " ON " +
          table.name +
          "(" +
          f.name +
          ");",
      )
      .join("\n")
  );
}
export function insert(t: Table, n = 1) {
  const values = t.fields.map((f) => {
    if (f.nullable) return "NULL";
    if (f.pk) return n;
    if (f.type !== "TEXT")
      return f.fk
        ? 1
        : ((
            {
              price: 79.5,
              qty: 12,
              in_tok: 640,
              out_tok: 180,
              cost_usd: 0.04,
            } as Record<string, number>
          )[f.name] ?? 1);
    const v =
      f.name === "status" && t.name === "approval_requests"
        ? "pending"
        : f.name === "alias" && n > 1
          ? "demo" + n
          : (samples[f.name] ?? (f.name.endsWith("json") ? "{}" : "demo"));
    return "'" + v + "'";
  });
  return "INSERT INTO " + t.name + " VALUES (" + values.join(", ") + ");";
}
export function setup(tables: Table[]) {
  return [
    "PRAGMA foreign_keys=ON;",
    ...tables.map(ddl),
    "BEGIN; PRAGMA defer_foreign_keys=ON;",
    ...tables.map((t) => insert(t)),
    "COMMIT;",
  ].join("\n");
}
