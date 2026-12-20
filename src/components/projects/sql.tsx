import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { schema, setup } from "@/lib/project-schema";
import { useStudio } from "./context";
type Result = { columns: string[]; values: unknown[][] };
type Output = { results: Result[]; ms: number; error?: string };
type Exec = (sql: string, reset?: boolean) => Promise<Output>;
export const DB = createContext<Exec | null>(null);
export function SqlSession({ children }: { children: ReactNode }) {
  const { project } = useStudio();
  const worker = useRef<Worker | null>(null),
    busy = useRef(false);
  useEffect(
    () => () => {
      worker.current?.terminate();
      worker.current = null;
    },
    [],
  );
  const run: Exec = async (sql, reset) => {
    if (busy.current)
      return { results: [], error: "另一个查询仍在运行", ms: 0 };
    busy.current = true;
    const start = performance.now();
    try {
      const fresh = !worker.current || reset;
      const w = (worker.current ??= new Worker("/api/projects/sql-worker"));
      function send(action: string, sql = "") {
        return new Promise<Result[]>((resolve, reject) => {
          const timer = setTimeout(() => {
            w.terminate();
            worker.current = null;
            reject(Error("查询超过 8 秒，内存数据库已关闭"));
          }, 8000);
          w.onmessage = (e) => {
            clearTimeout(timer);
            if (e.data.error) reject(Error(e.data.error));
            else resolve(e.data.results ?? []);
          };
          w.onerror = (e) => {
            clearTimeout(timer);
            worker.current = null;
            w.terminate();
            reject(Error(e.message || "SQLite 加载失败"));
          };
          w.postMessage({ action, sql });
        });
      }
      if (fresh) {
        try {
          await send("open");
          await send("exec", setup(schema(project)));
        } catch (e) {
          worker.current = null;
          w.terminate();
          throw e;
        }
      }
      const t = performance.now();
      const results = await send("exec", sql);
      return { ms: performance.now() - t, results };
    } catch (e) {
      return { ms: performance.now() - start, results: [], error: String(e) };
    } finally {
      busy.current = false;
    }
  };
  return <DB.Provider value={run}>{children}</DB.Provider>;
}
export function Runner({
  sql,
  onError,
}: {
  sql: string;
  onError?: (error: string) => void;
}) {
  const run = useContext(DB)!;
  const [out, set] = useState<Output>(),
    [running, busy] = useState(false);
  async function execute(reset = false) {
    busy(true);
    const result = await run(
      reset ? "SELECT name FROM sqlite_master WHERE type='table'" : sql,
      reset,
    );
    set(result);
    busy(false);
    if (result.error) onError?.(result.error);
  }
  return (
    <div className="stack">
      <div className="row">
        <button
          className="action primary"
          onClick={() => execute()}
          disabled={running || !sql.trim()}
        >
          {running ? "执行中…" : "运行 SQL"}
        </button>
        <button
          className="action"
          disabled={running}
          onClick={() => {
            if (confirm("重建本项目的内存数据库？本次编辑的数据会丢失。"))
              void execute(true);
          }}
        >
          重建示例库
        </button>
        <small>浏览器 SQLite · 同项目共享 · 刷新后重置</small>
      </div>
      {out && (
        <div role="status" className="min-w-0">
          <span className={out.error ? "error" : "success"}>
            {out.error ??
              (out.results.length ? "执行完成" : "执行完成，无结果集")}
          </span>{" "}
          · {out.ms.toFixed(2)} ms
          {out.results.map((r, i) => (
            <div className="max-h-72 overflow-auto" key={i}>
              <small>{r.values.length} 行 · 最多显示 200 行</small>
              <table className="data">
                <thead>
                  <tr>
                    {r.columns.map((c, j) => (
                      <th key={j}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.values.slice(0, 200).map((row, j) => (
                    <tr key={j}>
                      {row.map((v, k) => (
                        <td key={k}>{v === null ? "NULL" : String(v)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
