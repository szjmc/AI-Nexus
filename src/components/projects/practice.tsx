import { simulateIncident } from "@/lib/project-fixtures";
import { State } from "./engineering";
import { useContext, useState } from "react";
import {
  DEFAULT_PROMPT_TEMPLATE,
  DEFAULT_RAG_DOCUMENT,
  runRagPipeline,
} from "@/lib/engines/rag-engine";
import { Links, useStudio } from "./context";
export { Tasks, Interview } from "./training";

export function Deployment() {
  const { project: p } = useStudio(),
    s = p.specJson;
  const rag = p.code === "PRJ-01",
    bundle = useContext(State)?.bundle;
  const services = rag
    ? [
        ["db", "pg_isready -U postgres", "PostgreSQL 16 · 内网"],
        ["api", "GET /health", "FastAPI · 127.0.0.1:8100"],
      ]
    : [
        ["业务数据库", "pg_isready", "PostgreSQL"],
        ["Redis", "PING", "缓存 / 限流"],
        ["向量存储", "SELECT 1", "pgvector"],
        ["对象存储", "/minio/health/live", "MinIO"],
        ["消息队列", "队列探针", "任务分发"],
        ["模型推理", "/health", "模型服务"],
        ["应用服务", "/health", "业务接口"],
        ["监控", "/-/ready", "Prometheus"],
        ["日志", "/ready", "日志采集"],
      ];
  const deps = rag
    ? [[], [0]]
    : [[], [], [0], [], [], [], [0, 1, 2, 3, 4, 5], [6], [6]];
  const [fault, inject] = useState(-1),
    [status, set] = useState<string[]>([]),
    [logs, record] = useState<string[]>([]),
    [focus, pick] = useState(rag ? 1 : 6),
    [tab, tabSet] = useState(0);
  function boot() {
    const states: string[] = [];
    const lines = services.map(([name, probe], i) => {
      const missing = deps[i].filter((j) => states[j] !== "就绪");
      states[i] = missing.length
        ? "等待依赖"
        : fault === i
          ? "检查失败"
          : "就绪";
      return (
        i +
        1 +
        "　" +
        name +
        "  " +
        probe +
        "  " +
        states[i] +
        "  " +
        missing.map((j) => services[j][0]).join(" / ")
      );
    });
    set(states);
    record((old) =>
      [
        "模拟部署 · " + new Date().toLocaleTimeString(),
        ...lines,
        "",
        ...old,
      ].slice(0, 60),
    );
  }
  const configs = rag
    ? [
        "compose.yaml",
        "Dockerfile",
        ".env.example",
        ".github/workflows/ci.yml",
        "001.sql",
        "README.md",
      ].map((name) => bundle?.files[name] ?? "正在读取工程包…")
    : [
        s.deployYaml,
        '# 教学模板，需按目录调整入口\nFROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nUSER 65534\nCMD ["uvicorn","main:app","--host","0.0.0.0"]',
        "DATABASE_URL=postgresql://db/project\nREDIS_URL=redis://redis:6379\nMODEL_ENDPOINT=http://model:8000\n# 凭证由部署平台注入",
        [
          "提交与静态检查",
          "单元测试与接口契约测试",
          "构建镜像",
          "预发布环境健康检查",
          "灰度放量，异常回滚",
          ...s.perfPlan,
        ].join("\n↓\n"),
      ];
  return (
    <div className="stack">
      <div className="box pad">
        <h2>部署拓扑 · 教学模拟</h2>
        <p>
          {rag
            ? "本机联调使用 Compose 双服务，开发默认 SQLite。解析随应用进程运行。CI 仅测试和构建。"
            : "以下为扩展演练环境，包含可选基础设施。"}
          启动只计算依赖和故障状态，不访问容器。
        </p>
        <div className="rule">
          {(rag ? [[0], [1]] : [[0, 1, 2, 3, 4, 5], [6], [7, 8]]).map(
            (list, i) => (
              <div key={i}>
                <small>
                  {["01　基础服务", "↓　02　应用", "↓　03　可观测性"][i]}
                </small>
                <div className="row my-2">
                  {list.map((j) => (
                    <button
                      className="action"
                      key={j}
                      aria-pressed={focus === j}
                      onClick={() => pick(j)}
                    >
                      {services[j][0]}{" "}
                      <span
                        className={status[j] === "就绪" ? "success" : "error"}
                      >
                        {status[j]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ),
          )}
        </div>
        <p className="rule">
          {services[focus][2]}　·　健康检查 {services[focus][1]}　·　依赖{" "}
          {deps[focus].map((i) => services[i][0]).join("、") || "无"}
        </p>
      </div>
      <div className="columns">
        <div className="box pad stack">
          <div className="row">
            <select
              aria-label="故障注入"
              value={fault}
              onChange={(e) => inject(+e.target.value)}
            >
              <option value={-1}>全部正常</option>
              {services.map(([name], i) => (
                <option key={i} value={i}>
                  {name}不可用
                </option>
              ))}
            </select>
            <button className="action primary" onClick={boot}>
              模拟启动
            </button>
          </div>
          <pre className="terminal">
            {logs.join("\n") || "选择一个故障并启动，观察下游服务的变化。"}
          </pre>
        </div>
        <div className="box pad stack">
          <div className="row">
            {[
              "Compose",
              "Dockerfile",
              ".env",
              "CI/CD",
              ...(rag ? ["迁移", "备份恢复"] : []),
            ].map((n, i) => (
              <button
                className="action"
                key={i}
                aria-pressed={tab === i}
                onClick={() => tabSet(i)}
              >
                {n}
              </button>
            ))}
          </div>
          <pre className="terminal">{configs[tab]}</pre>
        </div>
      </div>
    </div>
  );
}

const rules: Record<string, [string, string, string, string, string]> = {
  "PRJ-01": [
    "词法检索缺少权限过滤",
    "启用数据库行级过滤",
    "lexical.role=staff matched=2 restricted=1",
    "lexical.role=staff matched=1 restricted=0",
    "越权片段",
  ],
  SSE: [
    "代理缓冲开启",
    "关闭代理缓冲",
    "proxy_buffering=on first_chunk=8000ms",
    "proxy_buffering=off first_chunk=150ms",
    "首块耗时",
  ],
  "PRJ-02": [
    "叠加两段重叠经历",
    "按日期去重",
    "[0,36) + [12,36) = 60 months",
    "union [0,36) = 36 months",
    "计入月数",
  ],
  "PRJ-03": [
    "重复提交审批",
    "限制仅 pending 可更新",
    "approve x2 → writes=2",
    "approve x2 → writes=1, ignored=1",
    "写操作次数",
  ],
  "PRJ-04": [
    "仅采用 P50",
    "切换 P90 并补安全库存",
    "stock=100 demand=145 shortage=45",
    "stock=150 demand=145 shortage=0",
    "缺货量",
  ],
  "PRJ-05": [
    "基础模板推理",
    "加载训练模板",
    "train=chat_v2 serve=base mismatch=1",
    "train=chat_v2 serve=chat_v2 mismatch=0",
    "模板差异",
  ],
  "PRJ-06": [
    "轮询四副本",
    "按会话固定路由",
    "A → B → C → D, warm hits=0/3",
    "A → A → A → A, warm hits=3/3",
    "后续缓存命中",
  ],
};
function Retrieval() {
  const [config, set] = useState({
    chunkSize: 280,
    chunkOverlap: 40,
    topK: 3,
    bm25: 40,
  });
  const [rerank, toggle] = useState(true),
    [query, edit] = useState("如何使用混合检索和重排？"),
    [runs, record] = useState<string[]>([]);
  return (
    <div className="box pad stack">
      <h3>检索实验 · 内置 RAG 白皮书</h3>
      <input
        aria-label="检索问题"
        value={query}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="row">
        {(Object.keys(config) as (keyof typeof config)[]).map((k, i) => (
          <label key={k} className="field">
            {["Chunk Size", "Overlap", "Top-K", "BM25 权重 %"][i]} · {config[k]}
            <input
              type="range"
              min={[160, 0, 1, 0][i]}
              max={[700, 120, 10, 100][i]}
              value={config[k]}
              onChange={(e) => set({ ...config, [k]: +e.target.value })}
            />
          </label>
        ))}
        <button
          className="action"
          aria-pressed={rerank}
          onClick={() => toggle(!rerank)}
        >
          重排 {rerank ? "开" : "关"}
        </button>
        <button
          className="action primary"
          disabled={!query.trim()}
          onClick={() => {
            const r = runRagPipeline(DEFAULT_RAG_DOCUMENT, query, {
              ...config,
              chunkStrategy: "fixed",
              embeddingModel: "bge-m3-sim",
              retrievalMode: "hybrid",
              hybridAlpha: 1 - config.bm25 / 100,
              fusionMethod: "weighted",
              enableQueryRewrite: false,
              enableReranker: rerank,
              scoreThreshold: 0,
              promptTemplate: DEFAULT_PROMPT_TEMPLATE,
            });
            record((old) =>
              [
                query +
                  " · " +
                  JSON.stringify(config) +
                  " 重排=" +
                  rerank +
                  "\n" +
                  r.chunks.length +
                  " 个切片\n" +
                  r.finalContext
                    .map(
                      (t) =>
                        t.finalScore.toFixed(3) +
                        "　" +
                        t.chunk.text.slice(0, 75),
                    )
                    .join("\n"),
                ...old,
              ].slice(0, 2),
            );
          }}
        >
          重新检索
        </button>
      </div>
      <small>本地教学检索，分数反映排序，未标注相关性，不能作为准确率。</small>
      {runs.map((t, i) => (
        <pre className="terminal" key={i}>
          {i ? "上次" : "本次"} · {t}
        </pre>
      ))}
    </div>
  );
}
export function Incidents() {
  const { project: p } = useStudio(),
    s = p.specJson;
  const [index, pick] = useState(0),
    [step, advance] = useState(0),
    [fixed, toggle] = useState(false),
    [log, record] = useState<string[]>([]),
    [memo, write] = useState("");
  const [size, resize] = useState(8);
  const c = s.troubleshooting[index],
    rule = rules[index === 1 ? "SSE" : p.code];
  const id = index === 1 ? "SSE" : p.code;
  const label: Record<string, string> = {
    "PRJ-01": "候选文档数",
    SSE: "响应块数",
    "PRJ-02": "重叠月数",
    "PRJ-03": "重复提交数",
    "PRJ-04": "实际需求量",
    "PRJ-05": "验证样本数",
    "PRJ-06": "对话请求数",
  };
  const amount = id === "PRJ-04" ? 100 + size * 2 : size;
  const [passed, check] = useState(false);
  return (
    <div className="stack">
      <div className="box pad">
        <h2>故障排查 · 教学模拟</h2>
        {s.troubleshooting.map((x, i) => (
          <button
            key={i}
            className="choice"
            aria-current={index === i}
            onClick={() => {
              pick(i);
              advance(0);
              toggle(false);
              record([]);
              write("");
            }}
          >
            {i + 1}　{x.symptom}
          </button>
        ))}
        <details className="mt-4">
          <summary>关联工程难点</summary>
          {s.challenges.map((x) => (
            <p className="line" key={x}>
              {x}
            </p>
          ))}
        </details>
      </div>
      <div className="box pad stack">
        <h3>{c.symptom}</h3>
        <div className="row">
          {["检查日志", "分析原因", "复现故障"].map((l, i) => (
            <button
              className="action"
              disabled={step < i}
              key={l}
              onClick={() => {
                advance(i + 1);
                toggle(false);
                record(i === 2 ? [simulateIncident(id, false, amount)] : []);
              }}
            >
              {i + 1} · {l}
            </button>
          ))}
        </div>
        {step >= 1 && (
          <pre className="terminal">模拟日志　{rule?.[2] ?? c.symptom}</pre>
        )}
        {step >= 2 && <p>根因　{c.rootCause}</p>}
        {step >= 3 && (
          <>
            <label className="field">
              {label[id]} · {amount}
              <input
                type="range"
                min={2}
                max={24}
                value={size}
                onChange={(e) => {
                  const n = +e.target.value;
                  resize(n);
                  record([
                    simulateIncident(
                      id,
                      false,
                      id === "PRJ-04" ? 100 + n * 2 : n,
                    ),
                  ]);
                }}
              />
            </label>
            <div className="row">
              <select
                aria-label="修复参数"
                value={+fixed}
                onChange={(e) => toggle(e.target.value === "1")}
              >
                <option value="0">{rule?.[0] ?? "原设置"}</option>
                <option value="1">{rule?.[1] ?? "应用修复"}</option>
              </select>
              <button
                className="action primary"
                onClick={() => {
                  record([...log, simulateIncident(id, fixed, amount)]);
                  check(fixed);
                }}
              >
                验证调整
              </button>
            </div>
            <pre className="terminal">
              {rule?.[4]} · 本地教学计算{"\n"}
              {log
                .map((x, i) => (i ? "验证 " + i : "基线") + "　" + x)
                .join("\n")}
            </pre>
            {log.length > 1 && (
              <p>
                {passed ? "模拟验证通过" : "故障仍存在"} · {c.resolution}
              </p>
            )}
            <textarea
              placeholder="复盘：如何避免再次发生？"
              value={memo}
              onChange={(e) => write(e.target.value)}
            />
          </>
        )}
        <Links />
      </div>
      {p.code === "PRJ-01" && <Retrieval />}
    </div>
  );
}
