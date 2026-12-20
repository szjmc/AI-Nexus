// Examples for the mock HTTP transport. No real service calls or credentials.
type JsonMap = Record<string, unknown>;
export const contracts: Record<string, [JsonMap, JsonMap]> = {
  "/api/v1/documents/upload": [
    { name: "leave.md", roles: ["staff"] },
    { document_id: 1, status: "queued" },
  ],
  "/api/v1/chat/stream": [
    { question: "年假如何申请？" },
    {
      events: [
        { delta: "请先提交申请" },
        { citations: [{ document_id: 1, page: 1 }] },
      ],
    },
  ],
  "/api/v1/eval/run": [
    { dataset: "golden-demo" },
    { job_id: 1, status: "queued" },
  ],
  "/api/v1/resumes/parse": [
    { text: "示例候选人，3 年 Python 开发经验" },
    { skills: ["Python"], exp_years: 3 },
  ],
  "/api/v1/match/run": [
    { candidate_id: 1, job_id: 1 },
    { status: "pending_review", evidence: ["Python"] },
  ],
  "/api/v1/analytics/ask": [
    { question: "各阶段申请人数？" },
    { rows: [{ stage: "待复核", count: 1 }] },
  ],
  "/api/v1/ops/triage": [
    { ticket_id: 42, severity: "P2" },
    { run_id: 1, status: "waiting_approval" },
  ],
  "/api/v1/approvals/{id}/decide": [
    { decision: "approve" },
    { status: "approved", executed: false },
  ],
  "/mcp": [
    { jsonrpc: "2.0", id: 1, method: "tools/list" },
    { jsonrpc: "2.0", id: 1, result: { tools: [{ name: "list_tickets" }] } },
  ],
  "/api/v1/sku/evaluate": [
    { sku_id: 1, price: 129, cost: 72, freight: 15 },
    { margin_pct: 32.56 },
  ],
  "/api/v1/forecast/{sku_id}": [{ days: 30 }, { p10: 70, p50: 100, p90: 145 }],
  "/api/v1/jobs/estimate-vram": [
    { model: "7B", method: "LoRA" },
    { kind: "模拟", vram_gb: 24 },
  ],
  "/api/v1/jobs": [
    { dataset_id: 1, method: "LoRA" },
    { job_id: 1, status: "queued" },
  ],
  "/api/v1/artifacts/{id}/promote": [
    { stage: "staging" },
    { stage: "staging", deployed: false },
  ],
  "/v1/chat/completions": [
    { model: "demo", messages: [{ role: "user", content: "你好" }] },
    { choices: [{ message: { role: "assistant", content: "示例响应" } }] },
  ],
  "/admin/keys": [
    { tenant_id: 1, rpm_limit: 100 },
    { key_id: 1, issued: false },
  ],
  "/metrics": [{}, { requests_total: 4, errors_total: 1 }],
};

export function simulateIncident(id: string, fixed: boolean, n: number) {
  switch (id) {
    case "PRJ-01": {
      const docs = Array.from({ length: n }, (_, i) =>
        i % 2 ? "manager" : "staff",
      );
      const hits = docs.filter((role) => !fixed || role === "staff");
      return (
        "role=staff 召回 " +
        hits.length +
        " 条，越权 " +
        hits.filter((r) => r !== "staff").length +
        " 条"
      );
    }
    case "SSE":
      return (
        "proxy_buffering=" +
        (fixed ? "off" : "on") +
        " 首块等待 " +
        (fixed ? 1 : n) * 150 +
        " ms（每块间隔 150 ms）"
      );
    case "PRJ-02":
      return (
        "两段全职 36 + 24 个月，重叠 " +
        n +
        " 个月，计入 " +
        (60 - (fixed ? n : 0)) +
        " 个月"
      );
    case "PRJ-03": {
      let writes = 0;
      for (let i = 0; i < n; i++) if (!fixed || writes === 0) writes++;
      return (
        "提交 " +
        n +
        " 次，写入 " +
        writes +
        " 次，忽略 " +
        (n - writes) +
        " 次"
      );
    }
    case "PRJ-04": {
      const stock = fixed ? 145 + 5 : 100;
      return (
        "需求 " + n + "，备货 " + stock + "，缺口 " + Math.max(0, n - stock)
      );
    }
    case "PRJ-05":
      return (
        "训练 chat_v2，推理 " +
        (fixed ? "chat_v2" : "base") +
        "，模板不匹配 " +
        (fixed ? 0 : n) +
        " 条"
      );
    case "PRJ-06": {
      const cache = new Set<number>();
      let hits = 0;
      for (let i = 0; i < n; i++) {
        const replica = fixed ? 0 : i % 4;
        if (cache.has(replica)) hits++;
        cache.add(replica);
      }
      return "4 副本、同一会话 " + n + " 次，前缀命中 " + hits + "/" + n;
    }
    default:
      return "未配置模拟模型";
  }
}
