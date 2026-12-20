import { useState, useEffect } from "react";
import { HistoryList, Ready, useRuntime } from "./context";
import { useEnvironment } from "./environment";
import { Grid } from "./shared";
import { useApp } from "@/components/providers";
import Monaco from "@/components/local-monaco-editor";
import { flows } from "./design";
import type { Section } from "@/lib/project-studio";

export function RuntimeTools({ page }: { page: Section }) {
  return <Ready>{page === "execution" ? <Reader /> : <Monitor />}</Ready>;
}
function Reader() {
  const { code } = useRuntime();
  const { theme } = useApp();
  const { profile } = useEnvironment();
  const business = flows[code].source;
  const [file, pick] = useState(business),
    [text, load] = useState("");
  useEffect(() => {
    let current = true;
    fetch("/api/projects/runtime-source?file=" + file)
      .then((r) => r.text())
      .then((t) => {
        if (current) load(t);
      })
      .catch(() => {
        if (current) load("获取源码失败，请联网后重试");
      });
    return () => {
      current = false;
    };
  }, [file]);
  return (
    <div className="stack">
      <div className="rtHeader">
        <h2>运行时代码 · {file}.ts</h2>
        <a
          className="brand"
          download={file + ".ts"}
          href={"/api/projects/runtime-source?file=" + file}
        >
          下载本文件 ↓
        </a>
      </div>
      <p>
        产品体验 → Manager →{" "}
        {profile ? "Real · 自托管 Agent" : "Demo · 本地 Worker"} → Registry →{" "}
        {business}.apply → {profile ? "服务端事务" : "IndexedDB 事务"}
      </p>
      <div className="row">
        {[
          business,
          "registry",
          "core",
          "demo",
          "demo.worker",
          "storage",
          "real",
          "files",
          "sql",
          "search",
        ].map((n) => (
          <button
            className="action"
            aria-pressed={n === file}
            key={n}
            onClick={() => pick(n)}
          >
            {n}.ts
          </button>
        ))}
      </div>
      <Monaco
        height="54vh"
        language="typescript"
        value={text}
        theme={theme === "dark" ? "vs-dark" : "light"}
        options={{
          readOnly: true,
          wordWrap: "on",
          fontSize: 15,
          minimap: { enabled: false },
          automaticLayout: true,
        }}
      />
      <small>
        显示网站随附的业务源码。自托管 Agent
        应使用同一版本。本页只读，可在“核心代码”中独立试验算法。
      </small>
    </div>
  );
}
function Monitor() {
  const { snapshot, health, run, busy, checkedAt, failures, reload } =
    useRuntime();
  const times = snapshot.history
    .filter((e) => !e.type.startsWith("$"))
    .map((e) => e.ms)
    .sort((a, b) => a - b);
  const { profile } = useEnvironment();
  const [sql, set] = useState(
    "SELECT type, COUNT(*) AS runs, AVG(ms) AS average_ms FROM records GROUP BY type ORDER BY runs DESC",
  );
  const [ok, mark] = useState(false);
  const cols = Object.keys(snapshot.rows?.[0] ?? {});
  return (
    <div className="columns">
      <div className="stack">
        <div className="box pad">
          <h2>
            {health.name} · v{snapshot.version}
          </h2>
          <div className="row">
            {health.capabilities.map((c) => (
              <span key={c} className="tag">
                {c}
              </span>
            ))}
          </div>
          <p className="rule">
            {profile
              ? profile.url + "/v1/projects/" + snapshot.code
              : "本机 IndexedDB · 数据留在当前浏览器"}
          </p>
          <div className="rtHeader rule">
            <small>上次检查 · {new Date(checkedAt).toLocaleString()}</small>
            <button
              className="action"
              disabled={busy && health.write !== false}
              onClick={reload}
            >
              重新检查服务
            </button>
          </div>
        </div>
        <div className="box pad stack">
          <h2>业务处理耗时</h2>
          {times.length ? (
            <>
              <Grid
                columns={["已提交", "P50", "P95", "最长"]}
                rows={[
                  [
                    times.length + " 次",
                    times[Math.ceil(times.length * 0.5) - 1] + " ms",
                    times[Math.ceil(times.length * 0.95) - 1] + " ms",
                    times[times.length - 1] + " ms",
                  ],
                ]}
              />
              <small>
                取最近 100
                条记录中的业务命令，按耗时升序取分位。包含业务内部调用，不含页面传输、最终落库和管理命令。网关返回拒绝码也可产生提交记录。
              </small>
            </>
          ) : (
            <p>在产品体验中执行一次操作后显示实测耗时。</p>
          )}
          {failures.length > 0 && (
            <>
              <h3>本次会话未完成的操作</h3>
              <ol className="rtEvents">
                {failures.map((f, i) => (
                  <li key={i}>
                    <small>
                      {new Date(f.at).toLocaleTimeString()} · {f.type}
                    </small>
                    {f.message}
                  </li>
                ))}
              </ol>
              <small>
                只在当前项目会话保留最近 10 条。重新加载或切换环境即清除。
              </small>
            </>
          )}
        </div>
        <div className="box pad stack">
          <h2>查询实际运行记录</h2>
          <p>
            SQLite 只读投影 records 记录查询前最近 100 个成功操作。可用字段为
            id、at（毫秒时间戳）、type、ms（业务处理耗时）。
          </p>
          <textarea
            aria-label="运行记录 SQL"
            rows={4}
            value={sql}
            onChange={(e) => {
              set(e.target.value);
              mark(false);
            }}
          />
          <button
            className="action primary"
            disabled={busy}
            onClick={async () => mark(await run("$history", { sql }))}
          >
            执行只读查询
          </button>
          {ok && snapshot.rows && (
            <Grid
              columns={cols}
              rows={snapshot.rows.map((r) => cols.map((k) => r[k]))}
            />
          )}
        </div>
      </div>
      <aside className="box pad">
        <h2>运行日志</h2>
        <HistoryList limit={100} />
      </aside>
    </div>
  );
}
