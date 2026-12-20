export const roles = ["管理员", "编辑", "读者", "审计员", "外租户读者"];
const all = "12345";
type Spec = [
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  Record<string, unknown>,
];
const specs: Spec[] = [
  [
    "libraries",
    "空间",
    "可见知识库",
    all,
    "GET",
    "/libraries",
    "departments tenants libraries",
    "跨组织同名制度容易混淆",
    "由身份解析部门，再按租户列出库名",
    "新租户可以返回空集合",
    "不能列出另一组织的库 ID",
    {},
  ],
  [
    "library",
    "空间",
    "创建知识库",
    "1",
    "POST",
    "/libraries",
    "libraries audits",
    "采购组需要独立维护规章",
    "名称去空格后写入当前组织并记审计",
    "重名返回 409，保留原库",
    "同租户唯一，其他组织可复用名称",
    { name: "采购制度" },
  ],
  [
    "upload",
    "文档",
    "上传并解析",
    "12",
    "POST",
    "/libraries/{library_id}/documents",
    "documents versions jobs job_logs chunks vectors",
    "制度分散，手工抄录丢失出处",
    "校验库归属，提交版本与任务，后台按句生成子切片和向量",
    "空内容进入 error；超过 64 KiB 拒绝",
    "可按 job 查询状态，父块不参与召回",
    { library_id: 1, file: "住宿标准为每晚500元。出差需审批" },
  ],
  [
    "job",
    "文档",
    "解析任务",
    all,
    "GET",
    "/jobs/{job_id}",
    "jobs versions documents",
    "用户需要知道文件是否已可检索",
    "按版本回查文档权限再读任务状态",
    "queued 时稍后重查，error 时提交修订",
    "不可见任务返回 404",
    { job_id: 1 },
  ],
  [
    "replace",
    "文档",
    "发布修订",
    "12",
    "POST",
    "/documents/{document_id}/versions",
    "versions jobs chunks",
    "旧制度失效会造成误报",
    "保留旧版本，加入新解析任务，仅检索最新版本",
    "新版本失败也不得回退到旧制度",
    "旧引用重新访问时被过滤",
    { document_id: 1, file: "差旅报销期限改为45天" },
  ],
  [
    "chunks",
    "文档",
    "查看子切片",
    all,
    "GET",
    "/chunks",
    "chunks versions",
    "排查召回缺失需要看到入库片段",
    "按可见文档和最新版本过滤子块",
    "停用后从列表消失",
    "不返回父块和不可见内容",
    { document_id: 1 },
  ],
  [
    "toggle",
    "文档",
    "停用或恢复切片",
    "12",
    "POST",
    "/chunks/{chunk_id}",
    "chunks versions audits",
    "单条制度作废，其他条款仍有效",
    "校验子块归属后改变 enabled 并记审计",
    "父块不可修改，恢复后重新参与检索",
    "停用后搜索与引用都不再显示该条",
    { chunk_id: 2, enabled: false },
  ],
  [
    "grant",
    "治理",
    "文档授权",
    "1",
    "POST",
    "/documents/{document_id}/grants",
    "grants documents users roles departments",
    "薪酬制度仅面向获批员工",
    "将文档设为受限并追加同租户授权",
    "重复授权冲突，跨租户目标不可见",
    "读者 3 授权后可查薪酬，用户 5 仍不可见",
    { document_id: 2, user_id: 3 },
  ],
  [
    "retrieve",
    "问答",
    "检索调试",
    all,
    "POST",
    "/search",
    "chunks vectors grants",
    "单通道排序可能漏掉精确短语",
    "先过滤权限，计算字符重合度与直方图相似度，再做 RRF 与短语优先排序",
    "无字符交集返回空数组",
    "结果数不超过 k，分数可追溯",
    { question: "差旅", k: 3 },
  ],
  [
    "ask",
    "问答",
    "智能问答",
    all,
    "POST",
    "/ask",
    "chats messages citations chunks vectors",
    "员工需要有凭据的制度答案",
    "检索可见证据，摘录第一条并保存消息和引用",
    "无证据时拒答，不创建引用",
    "读者查询差旅得到30天，外租户得到60天",
    { question: "差旅", k: 3 },
  ],
  [
    "cite",
    "问答",
    "引用溯源",
    all,
    "GET",
    "/messages/{message_id}/sources",
    "citations messages chats chunks",
    "历史答案可能引用已撤下内容",
    "核验会话所有者，再检查引用当前可见性",
    "旧版或已停用条目返回空集合",
    "其他用户读取同一消息得到 404",
    { message_id: 1 },
  ],
  [
    "feedback",
    "问答",
    "答案反馈",
    all,
    "POST",
    "/messages/{message_id}/feedback",
    "feedback messages chats",
    "需记录用户对回答的判断",
    "验证消息归属并记录正负反馈",
    "非 ±1 拒绝，反馈不直接修改标注",
    "保存独立反馈编号",
    { message_id: 1, rating: 1 },
  ],
  [
    "stream",
    "问答",
    "流式证据",
    all,
    "GET",
    "/stream",
    "chunks vectors",
    "客户端需要逐条消费检索证据",
    "按排名输出 SSE 数据帧",
    "零命中时只发送结束帧",
    "最后一帧为 [DONE]，不声称是模型 token",
    { q: "差旅" },
  ],
  [
    "evaluate",
    "治理",
    "RAG 评估",
    "14",
    "POST",
    "/evaluate",
    "datasets cases runs results",
    "制度更新可能使原有金标失效",
    "按样本检索前 3 条，记录目标切片名次",
    "未命中记 0，禁止跨组织使用数据集",
    "初始两条金标均排第一，禁用后对应名次为 0",
    { dataset_id: 1 },
  ],
  [
    "monitor",
    "治理",
    "审计监控",
    "14",
    "GET",
    "/audit",
    "audits users departments",
    "授权和版本变更必须能追溯",
    "按组织筛选事件，再按编号倒序截取",
    "无事件显示空列表，不记录正文",
    "limit 必须在 1 到 100 之间",
    { limit: 10 },
  ],
  [
    "health",
    "治理",
    "服务健康",
    "12345",
    "GET",
    "/health",
    "tenants",
    "接流量前确认数据库可读",
    "检查种子租户是否存在",
    "数据库异常时停止导流",
    "公开探针只返回 ready 标志",
    {},
  ],
];
export const features = specs.map(
  ([
    id,
    domain,
    name,
    access,
    method,
    path,
    tables,
    why,
    flow,
    branch,
    accept,
    input,
  ]) => ({
    id,
    domain,
    name,
    access,
    method,
    path,
    tables: tables.split(" "),
    why,
    flow,
    branch,
    accept,
    input,
    req: "REQ-RAG-" + id.toUpperCase(),
    priority: ["stream", "feedback", "monitor"].includes(id) ? "P1" : "P0",
    test: id === "ask" ? "test_search" : "test_flow",
  }),
);
export type Feature = (typeof features)[number];
export function initial() {
  return {
    libs: [
      { id: 1, name: "制度", tenant: 1 },
      { id: 2, name: "制度", tenant: 2 },
    ],
    docs: [
      { id: 1, lib: 1, allow: [] as number[] },
      { id: 2, lib: 1, allow: [1] },
      { id: 3, lib: 2, allow: [] },
    ],
    chunks: [
      "差旅报销期限为30天",
      "发票需要原件",
      "薪酬复核由财务负责",
      "差旅报销期限为60天",
    ].map((text, i) => ({
      id: [2, 3, 5, 7][i],
      doc: [1, 1, 2, 3][i],
      text,
      enabled: true,
    })),
    jobs: [1, 2, 3].map((doc) => ({ doc, status: "ready" })),
    counter: 7,
    answers: [] as { uid: number; cid?: number }[],
    votes: [] as number[],
    logs: [] as { tenant: number; text: string }[],
  };
}
export type Lab = ReturnType<typeof initial>;
export function run(
  s: Lab,
  f: Feature,
  uid: number,
  x: Record<string, unknown>,
  fault?: "missing-vector" | "no-fusion",
) {
  const fail = (code: string): never => {
    throw Error(code);
  };
  if (!f.access.includes(String(uid))) fail("403 ROLE_DENIED");
  if (
    Object.keys(x).some((k) => !Object.hasOwn(f.input, k)) ||
    Object.entries(f.input).some(
      ([k, v]) =>
        typeof x[k] !== typeof v ||
        (typeof v === "number" && !Number.isInteger(x[k])),
    )
  )
    fail("422 参数不符合契约");
  const tenant = uid === 5 ? 2 : 1,
    libs = s.libs.filter((l) => l.tenant === tenant);
  const visible = (id: number) =>
    s.docs.find(
      (d) =>
        d.id === id &&
        libs.some((l) => l.id === d.lib) &&
        (!d.allow.length || uid === 1 || d.allow.includes(uid)),
    );
  const chunks = s.chunks.filter((c) => c.enabled && visible(c.doc));
  const log = (text: string) => s.logs.unshift({ tenant, text });
  const doc = Number(x.document_id);
  const q = String(x.question ?? x.q ?? "").trim(),
    k = Number(x.k ?? 3);
  if (
    ("question" in x || "q" in x) &&
    (!q || q.length > 150 || k < 1 || k > 10)
  )
    fail("422 问题或 k 超界");
  const find = (term: string) => {
    const letters = new Set(term.toLowerCase());
    function histogram(text: string) {
      const values = Array<number>(128).fill(0);
      for (const ch of text.toLowerCase()) values[ch.codePointAt(0)! % 128]++;
      const norm = Math.hypot(...values) || 1;
      return values.map((x) => x / norm);
    }
    const query = histogram(term);
    const rows = chunks
      .filter((c) => fault !== "missing-vector" || c.id !== 2)
      .map(({ id, text }) => ({
        id,
        text,
        words: [...new Set(text.toLowerCase())].filter((t) => letters.has(t))
          .length,
        dense: 0,
        rrf: 0,
      }))
      .filter((x) => x.words);
    for (const row of rows)
      row.dense = histogram(row.text).reduce((v, x, i) => v + x * query[i], 0);
    for (const channel of (fault === "no-fusion"
      ? ["words"]
      : ["words", "dense"]) as ("words" | "dense")[])
      [...rows]
        .sort((a, b) => b[channel] - a[channel])
        .forEach((row, i) => (row.rrf += 1 / (61 + i)));
    return rows
      .sort(
        (a, b) =>
          Number(b.text.includes(term)) - Number(a.text.includes(term)) ||
          b.rrf - a.rrf ||
          a.id - b.id,
      )
      .slice(0, k)
      .map(({ id, text, rrf }) => ({ id, text, rrf }));
  };
  switch (f.id) {
    case "libraries":
      return Object.fromEntries(libs.map((l) => [l.id, l.name]));
    case "library": {
      const name = String(x.name).trim();
      if (!name || name.length > 80) fail("422 名称无效");
      if (libs.some((l) => l.name === name)) fail("409 CONFLICT");
      const id = s.libs.length + 1;
      s.libs.push({ id, name, tenant });
      log("library.create");
      return { library: id };
    }
    case "upload":
    case "replace": {
      if (new TextEncoder().encode(String(x.file)).length > 65536)
        fail("413 TOO_LARGE");
      let id = doc;
      if (f.id === "upload") {
        if (!libs.some((l) => l.id === x.library_id)) fail("404 NOT_VISIBLE");
        id = s.docs.length + 1;
        s.docs.push({ id, lib: Number(x.library_id), allow: [] });
      } else {
        if (!visible(doc)) fail("404 NOT_VISIBLE");
        s.chunks = s.chunks.filter((c) => c.doc !== doc);
      }
      const parts = String(x.file)
        .split(/[。！？\n]/)
        .map((t) => t.trim())
        .filter(Boolean);
      if (parts.length) s.counter++;
      for (const text of parts)
        s.chunks.push({ id: ++s.counter, doc: id, text, enabled: true });
      const job = s.jobs.push({
        doc: id,
        status: parts.length ? "ready" : "error",
      });
      log("version." + job);
      return { document: id, job };
    }
    case "job": {
      const job = s.jobs[Number(x.job_id) - 1];
      if (!job || !visible(job.doc)) fail("404 NOT_VISIBLE");
      return { status: job.status };
    }
    case "chunks":
      return Object.fromEntries(
        chunks.filter((c) => c.doc === doc).map((c) => [c.id, c.text]),
      );
    case "toggle": {
      const c =
        s.chunks.find((c) => c.id === x.chunk_id && visible(c.doc)) ??
        fail("404 NOT_VISIBLE");
      c.enabled = Boolean(x.enabled);
      log("chunk." + c.id);
      return { enabled: c.enabled };
    }
    case "grant": {
      const d = visible(doc) ?? fail("404 NOT_VISIBLE");
      const target = Number(x.user_id);
      if (target < 1 || target > 4) fail("404 NOT_VISIBLE");
      if (d.allow.includes(target)) fail("409 CONFLICT");
      d.allow.push(target);
      log("grant." + doc);
      return { grant: d.allow.length };
    }
    case "ask": {
      const hit = find(q)[0],
        message = s.answers.push({ uid, cid: hit?.id });
      log("ask." + message);
      return {
        message,
        answer: hit?.text ?? "没有可用证据",
        sources: hit ? [hit.id] : [],
      };
    }
    case "cite":
    case "feedback": {
      const a = s.answers[Number(x.message_id) - 1];
      if (!a || a.uid !== uid) fail("404 NOT_VISIBLE");
      if (f.id === "feedback") {
        if (Math.abs(Number(x.rating)) !== 1) fail("422 评分无效");
        return { feedback: s.votes.push(Number(x.rating)) };
      }
      return Object.fromEntries(
        chunks.filter((c) => c.id === a.cid).map((c) => [c.id, c.text]),
      );
    }
    case "retrieve":
      return find(q);
    case "stream":
      return [
        ...find(q).map((h) => "data: " + JSON.stringify(h)),
        "data: [DONE]",
      ].join("\n\n");
    case "evaluate":
      if (x.dataset_id !== 1) fail("404 NOT_VISIBLE");
      return {
        ranks: ["差旅", "发票"].map(
          (term, i) => find(term).findIndex((c) => c.id === i + 2) + 1,
        ),
      };
    case "monitor":
      if (Number(x.limit) < 1 || Number(x.limit) > 100) fail("422 limit 超界");
      return s.logs
        .filter((l) => l.tenant === tenant)
        .slice(0, Number(x.limit))
        .map((l) => l.text);
    case "health":
      return { ready: true };
    default:
      return fail("404");
  }
}
