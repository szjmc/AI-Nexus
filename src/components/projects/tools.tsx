import { contracts } from "@/lib/project-fixtures";
import { coreComponents, examples } from "@/lib/project-examples";
import { useRef, useState, useEffect } from "react";
import Monaco from "@/components/local-monaco-editor";
import type { OnMount } from "@monaco-editor/react";
import { useApp } from "@/components/providers";
import { plan, related } from "@/lib/project-studio";
import { schema, ddl, insert } from "@/lib/project-schema";
import { Links, useStudio } from "./context";
import { Diagram } from "./maps";
import { Runner } from "./sql";

function Editor({
  value,
  change,
  language = "sql",
  mount,
}: {
  value: string;
  change?: (s: string) => void;
  language?: string;
  mount?: OnMount;
}) {
  const { theme } = useApp();
  return (
    <div className="overflow-hidden rounded-md border">
      <Monaco
        height={310}
        theme={theme === "dark" ? "vs-dark" : "light"}
        language={language}
        value={value}
        onMount={mount}
        onChange={(v) => change?.(v ?? "")}
        options={{
          readOnly: !change,
          fontSize: 14,
          wordWrap: "on",
          automaticLayout: true,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          padding: { top: 14 },
        }}
      />
    </div>
  );
}
export function Database() {
  const { project: p, table } = useStudio(),
    tables = schema(p),
    t = tables[table];
  const [draft, set] = useState<Record<string, string>>({});
  const query = "SELECT * FROM " + t.name + " LIMIT 50;";
  const sql = draft[t.name] ?? query;
  const edit = (value: string) => set({ ...draft, [t.name]: value });
  const f = t.fields.find((x) => x.type === "TEXT" && !x.fk) ?? t.fields[1];
  const templates: Record<string, string> = {
    查询: query,
    建表定义: ddl(t),
    新建练习表: "CREATE TABLE practice (id INTEGER PRIMARY KEY, note TEXT);",
    插入: insert(t, 2) + "\n" + query,
    更新:
      "UPDATE " +
      t.name +
      " SET " +
      f.name +
      " = " +
      (f.type === "TEXT" ? "'updated'" : "1") +
      " WHERE id=1;\n" +
      query,
    删除: "DELETE FROM " + t.name + " WHERE id=2;\n" + query,
  };
  return (
    <div className="stack">
      <div className="row justify-between">
        <h2>数据库设计</h2>
        <button
          className="action"
          onClick={() => document.getElementById("sql-play")?.scrollIntoView()}
        >
          SQL 练习 ↓
        </button>
      </div>
      <small>
        ER
        图与示例库共用初始化结构。根据项目表摘要补充类型、约束与缺失关联，向量和数组用文本表示。手动执行
        DDL 不改写设计图。
      </small>
      <Diagram er />
      <div className="box pad stack" id="sql-play">
        <h2>SQL 练习 · {t.name}</h2>
        <div className="row">
          {Object.keys(templates).map((k) => (
            <button
              key={k}
              className="action"
              onClick={() => edit(templates[k])}
            >
              {k}
            </button>
          ))}
        </div>
        <Editor value={sql} change={edit} />
        <Runner sql={sql} />
      </div>
    </div>
  );
}
function Execute({
  value,
  locate,
}: {
  value: string;
  locate: (line: number) => void;
}) {
  const [running, busy] = useState(false),
    [output, show] = useState("返回最后一个表达式的值。");
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  function run() {
    const w = new Worker(new URL("./runtime.worker.ts", import.meta.url), {
      type: "module",
    });
    worker.current = w;
    busy(true);
    function finish(message: string) {
      clearTimeout(timer);
      w.terminate();
      show(message);
      busy(false);
    }
    const timer = setTimeout(() => finish("运行超时，工作线程已终止"), 8000);
    w.onmessage = (e) => {
      const line = e.data.error?.match(
        /(?:eval>|eval.js|input|eval):(\d+)/,
      )?.[1];
      if (line) locate(Number(line));
      finish(e.data.error ?? e.data.text);
    };
    w.onerror = (e) => finish(e.message || "无法加载 QuickJS");
    w.postMessage(value);
  }
  return (
    <div className="stack">
      <div className="row">
        <button className="action primary" onClick={run} disabled={running}>
          {running ? "执行中…" : "运行代码"}
        </button>
        <small>QuickJS · 本地隔离执行，不注入网络或文件接口</small>
      </div>
      <pre role="status" className="terminal">
        {output}
      </pre>
    </div>
  );
}
export function Code() {
  const { project: p, go, code: selectedCode, layer, table, api } = useStudio(),
    s = p.specJson,
    tables = schema(p),
    t = tables[table];
  const editor = useRef<Parameters<OnMount>[0] | null>(null);
  const [q, find] = useState(""),
    [draft, set] = useState<Record<string, string>>({});
  const { toast } = useApp();
  const example = examples[p.code];
  const [coreLayer, coreComponent] = coreComponents[p.code] ?? [0, 0];
  const files = [
    {
      name: "src/core." + (p.code === "PRJ-01" ? "sql" : "py"),
      title: s.coreCodeTitle,
      text: s.coreCode,
      lang: p.code === "PRJ-01" ? "sql" : "python",
    },
    {
      name: "queries/business.sql",
      title: "业务查询 · " + p.industry,
      text: plan(p).query,
      lang: "sql",
    },
    {
      name: "queries/" + t.name + ".sql",
      title: "检查当前关联表",
      text: "SELECT * FROM " + t.name + " LIMIT 20;",
      lang: "sql",
    },
    {
      name: "deployment/compose.yaml",
      title: "部署参考",
      text: s.deployYaml,
      lang: "yaml",
    },
    ...(example
      ? [
          {
            name: "src/practice.js",
            title: example.title,
            text: example.source,
            lang: "javascript",
          },
        ]
      : []),
  ];
  const code = files[selectedCode] ? selectedCode : 1;
  const file = files[code],
    value = draft[file.name] ?? file.text;
  return (
    <div className="stack">
      <div className="code-layout">
        <div className="stack">
          <div className="box pad">
            <input
              type="search"
              placeholder="搜索文件与代码"
              className="w-full"
              value={q}
              onChange={(e) => find(e.target.value)}
            />
            {files.map(
              (f, i) =>
                (f.name + " " + f.title + " " + f.text)
                  .toLowerCase()
                  .includes(q.toLowerCase()) && (
                  <button
                    key={f.name}
                    className="choice font-mono"
                    aria-current={i === code}
                    onClick={() => go("code", { code: i })}
                  >
                    {f.name}
                  </button>
                ),
            )}
            <details className="mt-3">
              <summary>原项目目录结构</summary>
              <pre className="terminal">{s.dirTree}</pre>
            </details>
          </div>
          <div className="box pad">
            <h3>{s.archLayers[layer].layer}</h3>
            {s.archLayers[layer].note}
            <p className="line">业务问题 · {plan(p).pain}</p>
            <p className="line">输入与输出 · {s.dataFlow.join(" / ")}</p>
            <p className="line">性能 · {s.perfPlan[0]}</p>
            <p className="line">
              安全 · {s.apis[api]?.auth ?? "当前会话"}
              ，避免在代码和日志中存放密钥。
            </p>
            <p>异常 · {s.troubleshooting[0].resolution}</p>
            <Links />
          </div>
        </div>
        <div className="box pad stack">
          <h2>{file.title}</h2>
          <div className="row">
            <button
              className="action"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(value);
                  toast("已复制", "success");
                } catch {
                  toast("浏览器不允许复制", "error");
                }
              }}
            >
              复制
            </button>
            <button
              className="action"
              onClick={() => set({ ...draft, [file.name]: file.text })}
            >
              还原文件
            </button>
            <small>
              {code === 0
                ? "原始片段依赖外部运行环境，仅供阅读"
                : code === 3
                  ? "只读配置"
                  : "可编辑 · 本地运行"}
            </small>
          </div>
          <Editor
            key={file.name}
            value={value}
            language={file.lang}
            mount={(e) => {
              editor.current = e;
            }}
            change={
              code === 1 || code === 2 || code === 4
                ? (v) => set({ ...draft, [file.name]: v })
                : undefined
            }
          />
          {code === 4 ? (
            <>
              <p>{example.why}</p>
              <button
                className="action"
                onClick={() =>
                  go("architecture", {
                    ...related(p, coreLayer),
                    component: coreComponent,
                    code: 4,
                  })
                }
              >
                定位实现 · {s.archLayers[coreLayer].components[coreComponent]} ↗
              </button>
              <Execute
                value={value}
                locate={(line) => {
                  editor.current?.revealLineInCenter(line);
                  editor.current?.setPosition({ lineNumber: line, column: 1 });
                  editor.current?.focus();
                }}
              />
            </>
          ) : code === 1 || code === 2 ? (
            <Runner
              sql={value}
              onError={(message) => {
                const token = message.match(
                  /(?:near "|no such (?:table|column): )([\w.]+)/,
                )?.[1];
                const line = token
                  ? value.split("\n").findIndex((l) => l.includes(token)) + 1
                  : 0;
                if (line) {
                  editor.current?.revealLineInCenter(line);
                  editor.current?.setPosition({ lineNumber: line, column: 1 });
                  editor.current?.focus();
                }
              }}
            />
          ) : (
            <button className="action" onClick={() => go("code", { code: 1 })}>
              打开可执行的业务查询
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Api() {
  const { project: p, go, api } = useStudio();
  const [q, find] = useState(""),
    [method, filter] = useState(""),
    [draft, edit] = useState<Record<number, Record<string, string>>>({});
  const list = [
    ...p.specJson.apis,
    {
      method: "GET",
      path: "/api/projects/" + p.slug,
      desc: "读取站内项目与任务",
      auth: "当前站内会话",
    },
  ];
  const item = list[api],
    real = api === list.length - 1;
  const [responses, store] = useState<Record<number, string>>({}),
    [loading, busy] = useState(false);
  const current: Record<string, string> = {
    url: item.path,
    headers: "{}",
    token: "",
    query: "limit=10",
    body: JSON.stringify(
      contracts[item.path]?.[0] ?? { project: p.code, action: item.desc },
      null,
      2,
    ),
    ...draft[api],
  };
  function field(k: string, label: string, area = false, placeholder = "") {
    const props = {
      value: current[k] ?? "",
      placeholder,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => edit({ ...draft, [api]: { ...draft[api], [k]: e.target.value } }),
    };
    return (
      <label key={k} className="field">
        {label}
        {area ? (
          <textarea
            className="font-mono"
            rows={k === "body" ? 6 : 2}
            {...props}
          />
        ) : (
          <input
            autoComplete="off"
            type={k === "token" ? "password" : "text"}
            {...props}
          />
        )}
      </label>
    );
  }
  const params = [
    ...new Set(Array.from(current.url.matchAll(/\{(\w+)\}/g), (m) => m[1])),
  ];
  async function send() {
    busy(true);
    const started = performance.now();
    try {
      let path = current.url;
      for (const k of params) {
        if (!current["param:" + k]) throw Error("请填写路径参数 " + k);
        path = path.replaceAll(
          "{" + k + "}",
          encodeURIComponent(current["param:" + k]),
        );
      }
      if (
        real &&
        path !== item.path &&
        path !== "/api/projects" &&
        path !== "/api/health"
      )
        throw Error("真实请求仅支持本项目、/api/projects 和 /api/health");
      const query = new URLSearchParams(current.query);
      if (!real) {
        query.set("slug", p.slug);
        query.set("path", path);
      }
      const headers = new Headers(JSON.parse(current.headers));
      if (current.token)
        headers.set("Authorization", "Bearer " + current.token);
      headers.set("Content-Type", "application/json");
      const res = await fetch(
        (real ? path : "/api/projects/mock") + "?" + query,
        {
          method: item.method,
          headers,
          redirect: "error",
          body:
            item.method === "GET"
              ? undefined
              : JSON.stringify(JSON.parse(current.body)),
        },
      );
      const text = await res.text();
      let result = text;
      try {
        result = JSON.stringify(JSON.parse(text), null, 2);
      } catch {}
      const info =
        res.status +
        " " +
        res.statusText +
        " · " +
        (performance.now() - started).toFixed(1) +
        " ms";
      store((old) => ({
        ...old,
        [api]:
          info +
          "\n" +
          JSON.stringify(Object.fromEntries(res.headers), null, 2) +
          "\n\n" +
          result,
      }));
    } catch (e) {
      store((old) => ({ ...old, [api]: "请求失败 · " + String(e) }));
    } finally {
      busy(false);
    }
  }
  return (
    <div className="triptych">
      <div className="box pad stack">
        <h2>接口目录</h2>
        <input
          placeholder="搜索 API"
          value={q}
          onChange={(e) => find(e.target.value)}
        />
        <select
          aria-label="方法筛选"
          value={method}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">全部方法</option>
          <option>POST</option>
          <option>GET</option>
        </select>
        {list.map(
          (x, i) =>
            (!method || method === x.method) &&
            (x.path + x.desc).toLowerCase().includes(q.toLowerCase()) && (
              <button
                key={x.path}
                className="choice"
                aria-current={api === i}
                onClick={() => {
                  const n = plan(p).links.findIndex((pair) => pair[0] === i);
                  go("api", {
                    ...related(p, n < 0 ? 0 : n),
                    component: 0,
                    api: i,
                  });
                }}
              >
                <b className="brand">
                  {x.method} · {i === list.length - 1 ? "站内" : "Mock"}
                </b>
                <div>{x.path}</div>
              </button>
            ),
        )}
      </div>
      <div className="box pad stack">
        <h3>{item.desc}</h3>
        <small>
          {item.auth} ·{" "}
          {real
            ? "站内只读请求，使用当前会话"
            : "Mock 契约校验和固定示例响应，不验证角色。请仅用虚构数据与测试令牌。"}
        </small>
        {field("url", item.method + " · URL")}
        {params.map((k) => field("param:" + k, "Path · " + k))}
        {field("query", "Query")}
        {field("headers", "Headers · JSON", true)}
        {field("token", "JWT Token（可选）")}
        {item.method !== "GET" && field("body", "Body · JSON", true)}
        <button className="action primary" disabled={loading} onClick={send}>
          {loading ? "发送中…" : "发送请求"}
        </button>
        <Links />
      </div>
      <div className="box pad">
        <h2>响应 · {real ? "站内" : "Mock"}</h2>
        <pre className="terminal">
          {responses[api] ?? "发送请求后查看状态码、耗时、响应头与正文。"}
        </pre>
      </div>
    </div>
  );
}
