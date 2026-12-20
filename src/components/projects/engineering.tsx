import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  features,
  roles,
  initial,
  run,
  type Feature,
  type Lab,
} from "@/lib/evidence";
import {useApp} from "@/components/providers"; import type { Section } from "@/lib/project-studio";
import { useStudio } from "./context";
import { Design, Source, Production, Practice, cases } from "./evidence-tools";

export type Bundle = {
  files: Record<string, string>;
  tables: Record<string, { sql: string; refs: string[] }>;
};
export const State = createContext<{
  lab: Lab;
  update: (l: Lab) => void;
  uid: number;
  login: (n: number) => void;
  bundle?: Bundle;
  error: string;
} | null>(null);
export function Evidence({ children }: { children: ReactNode }) {
  const [lab, update] = useState(initial),
    [uid, login] = useState(3),
    [bundle, set] = useState<Bundle>(),
    [error, fail] = useState("");
  const { project } = useStudio();
  useEffect(() => {
    if (project.code === "PRJ-01")
      fetch("/studio/rag.json")
        .then((r) => {
          if (!r.ok) throw Error("无法读取工程包");
          return r.json();
        })
        .then(set)
        .catch((e) => fail(String(e)));
  }, [project.code]);
  return (
    <State.Provider value={{ lab, update, uid, login, bundle, error }}>
      {children}
    </State.Provider>
  );
}
const labels: Record<string, string> = {
  file: "UTF-8 文本内容",
  name: "知识库名称",
  question: "问题",
  k: "最多返回条数",
  q: "检索词",
  message_id: "消息编号",
  document_id: "文档编号",
  chunk_id: "切片编号",
  library_id: "知识库编号",
  job_id: "任务编号",
  rating: "反馈（1 或 -1）",
  enabled: "切片状态",
  user_id: "目标用户编号",
  dataset_id: "评估集编号",
  limit: "事件上限",
};
const pretty = (v: unknown) => JSON.stringify(v, null, 2);
const ids = (f: Feature) =>
  roles.filter((_, i) => f.access.includes(String(i + 1))).join("、");
const domains = [...new Set(features.map((f) => f.domain))];
const routes: [Section, string][] = [
  ["product", "动手体验"],
  ["brief", "业务需求"],
  ["design", "架构"],
  ["postgres", "表结构"],
  ["contract", "接口"],
  ["source", "源码"],
  ["verify", "测试"],
  ["coach", "答辩"],
];
export function Engineering({ page }: { page: Section }) {
  const { go, feature } = useStudio(),
    { bundle, error } = useContext(State)!;
  const [q, search] = useState(""),
    [domain, filter] = useState(""),
    [priority, rank] = useState("");
  const available =
    page === "fault"
      ? features.filter((x) => cases.some((c) => c[1] === x.id))
      : features;
  const f =
    available.find((x) => x.id === feature.split(":")[0]) ??
    features.find((x) => x.id === "ask")!;
  const list = features.filter(
    (x) =>
      (x.name + x.req + x.path).toLowerCase().includes(q.toLowerCase()) &&
      (!domain || domain === x.domain) &&
      (!priority || priority === x.priority),
  );
  const tree = ["brief", "product", "contract", "coach"].includes(page);
  if (!bundle) return <p>{error || "正在读取项目源码与接口契约…"}</p>;
  return (
    <div className="stack ev"><small>独立教学工程 · Python / FastAPI · 与产品体验的运行数据隔离。运行时源码与服务请求见工程实现。</small>
      <div className="row">
        <strong className="brand">{f.req}</strong>
        {!tree && (
          <select
            aria-label="关联业务"
            value={f.id}
            onChange={(e) => go(page, { feature: e.target.value })}
          >
            {available.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        )}
        {routes
          .filter(([v]) => v !== page)
          .map(([v, t]) => (
            <button
              key={v}
              className="evlink"
              onClick={() => go(v, { feature: f.id })}
            >
              {t} ↗
            </button>
          ))}
      </div>
      <div className={tree ? "evgrid" : ""}>
        {tree && (
          <aside className="box evlist">
            <input
              className="w-full"
              placeholder="功能、编号或路径"
              value={q}
              onChange={(e) => search(e.target.value)}
            />
            {page === "brief" && (
              <div className="row">
                <select
                  aria-label="业务域"
                  value={domain}
                  onChange={(e) => filter(e.target.value)}
                >
                  <option value="">全部域</option>
                  {domains.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </select>
                <select
                  aria-label="优先级"
                  value={priority}
                  onChange={(e) => rank(e.target.value)}
                >
                  <option value="">优先级</option>
                  <option>P0</option>
                  <option>P1</option>
                </select>
              </div>
            )}
            {!list.length && <p>没有匹配项</p>}
            {domains.map(
              (d) =>
                list.some((x) => x.domain === d) && (
                  <div key={d}>
                    <small>{d}</small>
                    {list
                      .filter((x) => x.domain === d)
                      .map((x) => (
                        <button
                          key={x.id}
                          className="choice"
                          aria-current={f === x}
                          onClick={() => go(page, { feature: x.id })}
                        >
                          {page === "contract" ? x.method + " " : ""}
                          {x.name}
                        </button>
                      ))}
                  </div>
                ),
            )}
          </aside>
        )}
        <div className="min-w-0" key={feature}>
          {page === "brief" ? (
            <Brief f={f} b={bundle} />
          ) : page === "product" || page === "contract" ? (
            <Action f={f} api={page === "contract"} b={bundle} />
          ) : page === "source" ? (
            <Source f={f} b={bundle} />
          ) : page === "postgres" ? (
            <Production f={f} b={bundle} />
          ) : page === "design" ? (
            <Design f={f} />
          ) : (
            <Practice f={f} page={page} />
          )}
        </div>
      </div>
    </div>
  );
}
function Brief({ f, b }: { f: Feature; b: Bundle }) {
  const { go } = useStudio();
  const api = JSON.parse(b.files["openapi.json"]);
  const valid = features.filter(
    (x) =>
      api.paths[x.path]?.[x.method.toLowerCase()] &&
      x.tables.every((t) => b.tables[t]) &&
      b.files["main.py"].includes("def " + x.id + "(") &&
      b.files["test_flow.py"].includes("def " + x.test + "("),
  );
  return (
    <div className="columns">
      <article className="box pad stack">
        <small>
          {f.domain} / {f.priority} · 结构关联检查 {valid.length}/
          {features.length}
        </small>
        <h1>{f.name}</h1>
        <p>
          {f.why}。作为{ids(f)}，我需要{f.name}，以满足以下验收条件。
        </p>
        {[
          [
            "前置与权限",
            f.id === "health"
              ? "公开服务"
              : ids(f) +
                " · 已登录，目标资源属于当前租户" +
                (["cite", "feedback"].includes(f.id) ? "，请先发起问答" : ""),
          ],
          ["输入", JSON.stringify(f.input)],
          ["主流程", f.flow],
          ["分支与异常", f.branch],
          ["验收规则", f.accept],
          [
            "输出契约",
            JSON.stringify(
              api.paths[f.path][f.method.toLowerCase()].responses[200].content,
            ),
          ],
        ].map(([k, v]) => (
          <div key={k}>
            <h3>{k}</h3>
            {v}
          </div>
        ))}
      </article>
      <aside className="stack box pad">
        <h3>实现与验证</h3>
        {(
          [
            ["contract", f.method + " " + f.path],
            ["source", "FastAPI · main.py / " + f.id],
            ["postgres", f.tables.join(" · ")],
            ["verify", f.test],
          ] as [Section, string][]
        ).map(([v, t]) => (
          <button
            className="choice"
            key={v}
            onClick={() => go(v, { feature: f.id })}
          >
            {t} ↗
          </button>
        ))}
        <h3>角色权限</h3>
        {roles.map((r, i) => (
          <p key={r}>
            {f.access.includes(String(i + 1)) ? "✓ 允许" : "— 拒绝"}　{r}
          </p>
        ))}
      </aside>
    </div>
  );
}
function Action({ f, api, b }: { f: Feature; api: boolean; b: Bundle }) {
  const {user}=useApp();const { lab, update, uid, login } = useContext(State)!,
    { go } = useStudio();
  const [x, set] = useState<Record<string, unknown>>(() => {
      if (api) return f.input;
      if (f.id === "job") return { job_id: lab.jobs.length };
      if (f.id === "cite" || f.id === "feedback") {
        const i = lab.answers.map((a) => a.uid).lastIndexOf(uid);
        return { ...f.input, message_id: i < 0 ? 1 : i + 1 };
      }
      if (f.id === "chunks") return { document_id: lab.jobs.at(-1)?.doc ?? 1 };
      return f.input;
    }),
    [result, show] = useState(""),
    [local, mode] = useState(false),
    [token, key] = useState(""),
    [busy, wait] = useState(false),
    [tab, pick] = useState("参数"),
    [trace, save] = useState("");
  const multipart = "file" in x,
    body = Object.fromEntries(
      Object.entries(x).filter(([k]) => !f.path.includes("{" + k + "}")),
    );
  let path = f.path.replace(/\{(\w+)\}/g, (_, k) =>
    encodeURIComponent(String(x[k])),
  );
  if (f.method === "GET" && Object.keys(body).length)
    path +=
      "?" +
      new URLSearchParams(Object.entries(body).map(([k, v]) => [k, String(v)]));
  const url = "http://127.0.0.1:8100" + path;
  const headers: Record<string, string> =
    f.method === "POST" && !multipart
      ? { "Content-Type": "application/json" }
      : {};
  async function send() {
    wait(true);
    save(
      f.method +
        " " +
        path +
        "\n" +
        pretty(body) +
        "\n→ main." +
        f.id +
        " → " +
        f.tables.join(" · "),
    );
    try {
      if (local) {
        if(!user)throw Error("请先登录");const file = new FormData();
        if (multipart)
          file.set("file", new Blob([String(x.file)]), "lesson.txt");
        const r = await fetch(url, {
          method: f.method,redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",
          headers: { ...headers, Authorization: "Bearer " + token },
          body:
            f.method === "GET"
              ? undefined
              : multipart
                ? file
                : JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        });
        show("HTTP " + r.status + "\n" + (await r.text()));
      } else {
        const next = structuredClone(lab),
          data = run(next, f, uid, x);
        update(next);
        show(typeof data === "string" ? data : pretty(data));
      }
    } catch (e) {
      show(String(e));
    } finally {
      wait(false);
    }
  }
  const clear = () => {
    show("");
    save("");
  };
  return (
    <div className="stack">
      <div className="evhero">
        <small>
          {local
            ? "本机 FastAPI · 会读写本地数据"
            : "教学模拟 · 会话数据 · 字符检索与原文摘录"}
        </small>
        <h1>{f.name}</h1>
        <p>
          {f.why}。{f.accept}。
        </p>
      </div>
      <div className="row">
        {api && (
          <select
            aria-label="执行环境"
            value={+local}
            onChange={(e) => {
              mode(!!+e.target.value);
              clear();
              key("");
            }}
          >
            <option value={0}>会话 Mock</option>
            <option value={1} disabled={!user}>{user?"独立 Python 实验":"本机 Python 实验需登录"}</option>
          </select>
        )}
        {local ? (
          <small>
            请先启动下载的工程，在 Authorization 中填写本机教学密钥。
          </small>
        ) : (
          <>
            <select
              aria-label="体验角色"
              value={uid}
              onChange={(e) => {
                login(+e.target.value);
                clear();
              }}
            >
              {roles.map((r, i) => (
                <option key={r} value={i + 1}>
                  {i + 1} · {r}
                </option>
              ))}
            </select>
            <button
              className="action"
              onClick={() => {
                update(initial());
                clear();
                set(f.input);
              }}
            >
              重置模拟数据
            </button>
            <span>允许 · {ids(f)}</span>
          </>
        )}
      </div>
      <div className="columns">
        <div className="stack box pad">
          {api ? (
            <code>
              {f.method} {path}
            </code>
          ) : (
            <h3>
              {f.domain} / {f.name}
            </h3>
          )}
          {api && (
            <div className="row">
              {["参数", "Headers", "Authorization", "Body", "调用示例"].map(
                (t) => (
                  <button
                    className="action"
                    key={t}
                    aria-pressed={tab === t}
                    onClick={() => pick(t)}
                  >
                    {t}
                  </button>
                ),
              )}
            </div>
          )}
          {!api || tab === "参数" ? (
            Object.entries(f.input).map(([k, v]) => (
              <label className="stack gap-1" key={k}>
                {labels[k]}
                {typeof v === "boolean" ? (
                  <select
                    value={String(x[k])}
                    onChange={(e) =>
                      set({ ...x, [k]: e.target.value === "true" })
                    }
                  >
                    <option value="true">启用</option>
                    <option value="false">停用</option>
                  </select>
                ) : k === "file" ? (
                  <textarea
                    rows={4}
                    value={String(x[k])}
                    onChange={(e) => set({ ...x, [k]: e.target.value })}
                  />
                ) : (
                  <input
                    type={typeof v === "number" ? "number" : "text"}
                    value={String(x[k])}
                    onChange={(e) =>
                      set({
                        ...x,
                        [k]:
                          typeof v === "number"
                            ? +e.target.value
                            : e.target.value,
                      })
                    }
                  />
                )}
              </label>
            ))
          ) : tab === "Authorization" ? (
            local ? (
              <input
                type="password"
                placeholder="Bearer 密钥，仅发往本机"
                value={token}
                onChange={(e) => key(e.target.value)}
              />
            ) : (
              <p>模拟按所选角色判断，无令牌验证。</p>
            )
          ) : tab === "调用示例" ? (
            <pre className="terminal">
              {"curl -X " +
                f.method +
                ' -H "Authorization: Bearer $KEY_1" "' +
                url +
                '" ' +
                (multipart
                  ? "-F file=@lesson.txt"
                  : f.method === "POST"
                    ? "-H 'Content-Type: application/json' -d '" +
                      JSON.stringify(body).replaceAll("'", "'\\''") +
                      "'"
                    : "") +
                "\n\nimport requests, os, json\nrequests." +
                f.method.toLowerCase() +
                "(" +
                JSON.stringify(url) +
                ', headers={"Authorization":"Bearer "+os.environ["KEY_1"]}' +
                (multipart
                  ? ', files={"file":open("lesson.txt","rb")}'
                  : f.method === "POST"
                    ? ", json=json.loads(" +
                      JSON.stringify(JSON.stringify(body)) +
                      ")"
                    : "") +
                ")"}
            </pre>
          ) : (
            <pre className="terminal">
              {tab === "Headers"
                ? multipart
                  ? "multipart/form-data · 浏览器生成 boundary"
                  : pretty(headers)
                : f.method === "GET"
                  ? "无请求体"
                  : pretty(body)}
            </pre>
          )}
          <button disabled={busy} className="action primary" onClick={send}>
            {busy ? "处理中…" : local ? "发送到本机" : "执行模拟"}
          </button>
          <p>{f.branch}</p>
        </div>
        <div className="stack">
          {!api && result && <Outcome result={result} f={f} />}{" "}
          {api && <h3>运行结果</h3>}
          <pre role="status" className={api ? "terminal" : "sr-only"}>
            {result || "等待操作"}
          </pre>
          {result && (
            <details open={api}>
              <summary>查看技术实现</summary>
              <pre className="terminal">
                {trace}
                {!api ? "\n← " + result : ""}
              </pre>
              <p>{f.flow}</p>
              <button
                className="brand"
                onClick={() => go("source", { feature: f.id })}
              >
                查看 {f.id} 与 {f.test} ↗
              </button>
            </details>
          )}
          {!api && (
            <div className="box pad">
              <h3>试一试</h3>
              以编辑身份上传住宿标准，用返回的任务编号查看解析状态。切换读者询问“住宿”，再用消息编号核验引用。搜索“薪酬”可验证权限隔离。
            </div>
          )}
        </div>
      </div>
      {api && (
        <details className="box pad">
          <summary>OpenAPI · 请求、响应与状态码</summary>
          <p>
            401 密钥错误 · 403 角色受限 · 404 资源不可见 · 409 唯一冲突 · 422
            输入错误
          </p>
          <pre className="terminal">
            {pretty(
              JSON.parse(b.files["openapi.json"]).paths[f.path][
                f.method.toLowerCase()
              ],
            )}
          </pre>
        </details>
      )}
    </div>
  );
}

function Outcome({ f, result }: { f: Feature; result: string }) {
  const { go } = useStudio();
  if (result.startsWith("Error:"))
    return (
      <div className="box pad">
        <h3>操作未完成</h3>
        {result.includes("403")
          ? "当前角色没有操作权限"
          : result.includes("404")
            ? "记录不存在或当前身份不可见"
            : result}
        <p>{f.branch}</p>
      </div>
    );
  if (f.id === "stream") return <pre className="terminal">{result}</pre>;
  const data = JSON.parse(result);
  const next: Record<string, string> = {
    library: "upload",
    upload: "job",
    replace: "job",
    job: "chunks",
    chunks: "ask",
    ask: "cite",
    cite: "feedback",
    toggle: "retrieve",
    grant: "ask",
    retrieve: "ask",
  };
  const link = features.find((x) => x.id === next[f.id]);
  return (
    <div className="box pad stack">
      <small>本次操作 · {f.name}</small>
      {f.id === "ask" ? (
        <>
          <h2>{data.answer}</h2>
          <p>
            消息 #{data.message}　
            {data.sources.length
              ? "来源 · 切片 #" + data.sources.join(",")
              : "无可见引用"}
          </p>
        </>
      ) : f.id === "job" ? (
        <h2>
          {
            {
              ready: "解析完成",
              error: "解析失败，请修订内容",
              queued: "排队中",
            }[String(data.status)]
          }
        </h2>
      ) : f.id === "evaluate" ? (
        <p>差旅与发票金标排名 · {data.ranks.join(" / ")}（0 表示未召回）</p>
      ) : Object.keys(data).length ? (
        Object.entries(data).map(([k, v]) => (
          <div key={k}>
            <strong>
              {(
                {
                  library: "知识库编号",
                  document: "文档编号",
                  job: "任务编号",
                  enabled: "启用状态",
                  grant: "授权编号",
                  feedback: "反馈编号",
                  ready: "服务可用",
                } as Record<string, string>
              )[k] ?? "#" + k}
              　
            </strong>
            {typeof v === "object" && v !== null && "text" in v
              ? String(v.text)
              : String(v)}
          </div>
        ))
      ) : (
        <p>没有可见记录</p>
      )}
      {link && data.status !== "error" && (
        <button
          className="action"
          onClick={() => go("product", { feature: link.id })}
        >
          下一步 · {link.name} →
        </button>
      )}
    </div>
  );
}
