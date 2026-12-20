"use client";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useStudio } from "@/components/projects/context";
import {
  Manager,
  projectCode,
  errorText,
  readOnlyMessage,
  type Code,
  type Health,
  type Snapshot,
} from "@/runtime/core";
import { Demo } from "@/runtime/demo";
import type { Pending } from "@/runtime/storage";
import { readDocument, warmFiles } from "@/runtime/files";
import { EnvironmentButton, useEnvironment } from "./environment";
import { examples } from "@/runtime/datasets";
import { Database, History } from "lucide-react";

type Failure = { type: string; at: number; message: string };
type Runtime<S> = {
  failures: Failure[];
  checkedAt: number;
  reload: () => void;
  data: S;
  code: Code;
  busy: boolean;
  stream: string;
  health: Health;
  snapshot: Snapshot<S>;
  run: (type: string, input?: Record<string, unknown>) => Promise<boolean>;
  read: (file: File) => Promise<string>;
};
const Context = createContext<Runtime<unknown> | null>(null);
export function useRuntime<S = unknown>() {
  const v = useContext(Context);
  if (!v) throw Error("请先加载项目运行时");
  return v as Runtime<S>;
}
export function Ready({ children }: { children: ReactNode }) {
  const ctx = useContext(Context);
  return ctx ? (
    <>{children}</>
  ) : (
    <div className="pad">
      等待运行环境就绪。如果连接失败，请检查地址或切回本机演示。
    </div>
  );
}
type Status = {
  busy: boolean;
  error: string;
  op: string;
  cancel: () => void;
  reload: () => void;
  pending?: Pending;
  resume: (retry: boolean) => void;
};
const StatusContext = createContext<Status | null>(null);
export function RuntimeProvider({ children }: { children: ReactNode }) {
  const { nonce } = useEnvironment();
  const { project } = useStudio();
  const [instance, select] = useState(0);
  return (
    <RuntimeSession
      key={project.code + ":" + (nonce ?? "demo") + ":" + instance}
      code={projectCode(project.code)}
      reload={() => select((n) => n + 1)}
    >
      {children}
    </RuntimeSession>
  );
}
function RuntimeSession({
  children,
  code,
  reload,
}: {
  children: ReactNode;
  code: Code;
  reload: () => void;
}) {
  const { adapter } = useEnvironment();
  const manager = useMemo(() => new Manager(adapter, code), [adapter, code]);
  const [snapshot, save] = useState<Snapshot>(),
    [health, setHealth] = useState<Health>(),
    [op, task] = useState("正在连接"),
    [error, fail] = useState(""),
    [failures, remember] = useState<Failure[]>([]),
    [checkedAt, stamp] = useState(0),
    [stream, write] = useState(""),
    [pending, queue] = useState<Pending>();
  const active = useRef<AbortController | null>(null);
  const alive = useRef(false);
  const busy = !!op;
  const readOnly = health?.write === false;
  useEffect(() => {
    const startup = new AbortController();
    alive.current = true;
    async function load() {
      const signal = startup.signal;
      try {
        const h = await adapter.health(signal);
        signal.throwIfAborted();
        const value = await manager.perform();
        signal.throwIfAborted();
        if (adapter instanceof Demo) queue(await adapter.pending(code));
        signal.throwIfAborted();
        stamp(Date.now());
        setHealth(h);
        save(value);
      } catch (e) {
        if (!signal.aborted) fail(errorText(e));
      } finally {
        if (!signal.aborted) task("");
      }
    }
    void load();
    if (code === "PRJ-01" || code === "PRJ-02") warmFiles().catch(() => {});
    return () => {
      alive.current = false;
      startup.abort();
      manager.cancel();
      active.current?.abort();
    };
  }, [manager, adapter, code]);
  function recordFailure(type: string, e: unknown) {
    const message = errorText(e);
    fail(message);
    const entry = { type, at: Date.now(), message: message.slice(0, 180) };
    remember((previous) => [entry, ...previous].slice(0, 10));
  }
  function cancel() {
    manager.cancel();
    active.current?.abort();
  }
  async function read(file: File) {
    if (readOnly) throw Error(readOnlyMessage);
    if (active.current || pending) throw Error("存在未完成任务");
    const ctl = (active.current = new AbortController());
    task("正在解析 " + file.name);
    fail("");
    try {
      return await readDocument(file, ctl.signal);
    } catch (e) {
      recordFailure("文件读取", e);
      throw e;
    } finally {
      task("");
      active.current = null;
    }
  }
  async function run(type: string, input?: Record<string, unknown>) {
    if (readOnly) {
      fail(readOnlyMessage);
      return false;
    }
    if (!snapshot || active.current || pending || !alive.current) return false;
    const controller = (active.current = new AbortController());
    task(type);
    fail("");
    write("");
    try {
      const value = await manager.perform(
        { type, input },
        snapshot.version,
        (text) => write((old) => (old + text).slice(-32000)),
      );
      if (!controller.signal.aborted && alive.current) {
        save(value);
        if (type === "$clear" || type === "$reset") remember([]);
      }
      return !controller.signal.aborted;
    } catch (e) {
      recordFailure(type, e);
      write("");
      return false;
    } finally {
      task("");
      active.current = null;
    }
  }
  async function resume(retry: boolean) {
    if (!pending || !(adapter instanceof Demo)) return;
    const ctl = (active.current = new AbortController());
    task(pending.command.type);
    fail("");
    try {
      if (retry)
        save(
          await adapter.resume(code, pending, {
            signal: ctl.signal,
            onChunk: (t) => write((s) => s + t),
          }),
        );
      else await adapter.discard(code, pending.id);
    } catch (e) {
      recordFailure(pending.command.type, e);
    } finally {
      queue(undefined);
      task("");
      active.current = null;
    }
  }
  const value =
    snapshot && health
      ? {
          failures,
          checkedAt,
          reload,
          data: snapshot.data,
          code,
          busy: busy || !!pending || readOnly,
          run,
          stream,
          health,
          snapshot,
          read,
        }
      : null;
  return (
    <StatusContext.Provider
      value={{ error, op, busy, cancel, reload, pending, resume }}
    >
      <Context.Provider value={value}>{children}</Context.Provider>
    </StatusContext.Provider>
  );
}

export function RuntimeBar() {
  const { busy, error, op, cancel, reload } = useContext(StatusContext)!;
  const ctx = useContext(Context);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, set] = useState(false);
  return (
    <div className="runtimeBar">
      <EnvironmentButton
        status={
          busy
            ? "运行中"
            : error
              ? "请检查"
              : ctx?.health.write === false
                ? "只读"
                : ctx
                  ? "● 就绪"
                  : "未连接"
        }
      />
      {ctx && (
        <button
          className="action"
          onClick={() => {
            set(true);
            dialog.current?.showModal();
          }}
        >
          <Database size={15} /> 数据与记录
        </button>
      )}
      {busy && <span role="status">{op}</span>}
      {busy && ctx && (
        <button className="brand" onClick={cancel}>
          取消任务
        </button>
      )}
      <dialog ref={dialog} className="rtDialog" onClose={() => set(false)}>
        {ctx && open && (
          <div className="stack">
            <div className="row justify-between">
              <h2>实验数据与运行记录</h2>
              <button
                className="action"
                onClick={() => dialog.current?.close()}
              >
                关闭
              </button>
            </div>
            <DataConsole close={() => dialog.current?.close()} />
            <button className="action" disabled={busy} onClick={reload}>
              重新检查服务与数据
            </button>
          </div>
        )}
      </dialog>
    </div>
  );
}
export function Alerts() {
  const { pending, busy, error, reload, resume } = useContext(StatusContext)!;
  const ctx = useContext(Context);
  if (pending && !busy)
    return (
      <div className="rtError" role="alert">
        有未完成的 {pending.command.type} 任务，请先确认其他窗口已停止执行。
        <button className="brand" onClick={() => resume(true)}>
          恢复任务
        </button>
        <button className="brand" onClick={() => resume(false)}>
          丢弃任务
        </button>
      </div>
    );
  if (!error && ctx?.health.write === false)
    return (
      <p className="rtBanner" role="status">
        {readOnlyMessage}
      </p>
    );
  return error ? (
    <div className="rtError" role="alert">
      <b>操作未完成</b>
      <span>{error}</span>
      <button className="brand" onClick={reload}>
        重新加载
      </button>
    </div>
  ) : null;
}
export function HistoryList({ limit = 10 }: { limit?: number }) {
  const { snapshot } = useRuntime();
  return (
    <ol className="rtEvents">
      {snapshot.history.length ? (
        snapshot.history.slice(0, limit).map((e) => (
          <li key={e.id}>
            <small>
              {new Date(e.at).toLocaleString()} · {e.ms} ms
            </small>
            <b>{e.type}</b>
            {e.notes.map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </li>
        ))
      ) : (
        <li>执行一次业务操作后，这里会记录实际耗时与处理步骤。</li>
      )}
    </ol>
  );
}
function DataConsole({ close }: { close: () => void }) {
  const { snapshot, health, busy, run, read } = useRuntime();
  const [issue, alert] = useState("");
  const [input, store] = useState<unknown[]>([]);
  const template = examples[snapshot.code];
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(snapshot)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = snapshot.code + "-v" + snapshot.version + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  async function reset(empty: boolean) {
    if (
      !confirm(
        empty
          ? "清空当前环境中本项目的业务数据和历史？课程进度不变。"
          : "恢复本项目初始教学数据？当前业务记录和历史会被替换。",
      )
    )
      return;
    close();
    await run(empty ? "$clear" : "$reset");
  }
  return (
    <>
      <p>
        {health.name} · {snapshot.code} · 版本 {snapshot.version} ·{" "}
        {(new Blob([JSON.stringify(snapshot)]).size / 1048576).toFixed(2)} / 12
        MiB
      </p>
      {health.write === false && <p>{readOnlyMessage}</p>}
      <small>
        {health.capabilities.join(" · ")}。当前项目单任务执行，最多保留最近 100
        条操作。导出文件含本项目数据，请妥善保管。
      </small>
      <div className="row">
        <button className="action primary" onClick={download}>
          导出实验数据
        </button>
        <button className="action" disabled={busy} onClick={() => reset(false)}>
          恢复教学数据
        </button>
        <button className="brand" disabled={busy} onClick={() => reset(true)}>
          清空当前项目
        </button>
      </div>

      <details>
        <summary>导入教学数据集</summary>
        <p>
          下载示例并编辑 JSON，每批最多 25
          条。导入前请检查内容。保存时会在当前环境按顺序执行，任何一项失败则整批回滚。
        </p>
        <a
          download={snapshot.code + ".json"}
          className="brand"
          href={
            "data:application/json;charset=utf-8," +
            encodeURIComponent(
              JSON.stringify(
                { code: snapshot.code, items: [template] },
                null,
                2,
              ),
            )
          }
        >
          下载本项目模板 ↓
        </a>
        <label className="field">
          教学数据集文件
          <input
            type="file"
            accept=".json"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              store([]);
              alert("");
              if (!file) return;
              try {
                const body = JSON.parse(await read(file));
                if (
                  body?.code !== snapshot.code ||
                  !Array.isArray(body.items) ||
                  !body.items.length ||
                  body.items.length > 25
                )
                  throw Error("需要本项目的 JSON 模板，包含 1 至 25 条操作");
                store(body.items);
              } catch (e) {
                alert(errorText(e));
              }
            }}
          />
        </label>
        {issue && <p className="error">{issue}</p>}
        {!!input.length && (
          <>
            <pre className="terminal">
              {JSON.stringify(input, null, 2).slice(0, 1000)}
            </pre>
            <button
              className="action"
              disabled={busy}
              onClick={() => {
                close();
                void run("$dataset", { items: input });
              }}
            >
              确认导入 {input.length} 条
            </button>
          </>
        )}
      </details>
      <h3>运行日志</h3>
      <HistoryList limit={100} />
    </>
  );
}
export function Recent({ tasks = false }: { tasks?: boolean }) {
  const ctx = useContext(Context);
  const { go } = useStudio();
  if (!ctx) return null;
  const event = ctx.snapshot.history.find((x) => !x.type.startsWith("$"));
  return (
    <div className="rtBanner">
      <div>
        <b>
          <History size={16} className="inline" />{" "}
          {tasks ? "实操记录" : "最近运行"} · {ctx.health.name}
        </b>
        <small>
          {event
            ? new Date(event.at).toLocaleString() +
              " · " +
              event.type +
              " · " +
              (event.notes[0] ?? event.ms + " ms")
            : "本环境还没有实操记录"}
        </small>
        {tasks && (
          <small>完成记录与自评分开保存。可在任务中关联一次实际运行。</small>
        )}
      </div>
      <button className="action primary" onClick={() => go("product")}>
        打开产品体验 →
      </button>
    </div>
  );
}
export function Proof({
  notes,
  change,
}: {
  notes: string;
  change: (next: string) => void;
}) {
  const ctx = useContext(Context);
  const { profile } = useEnvironment();
  if (!ctx) return null;
  const history = ctx.snapshot.history.filter((x) => !x.type.startsWith("$"));
  return (
    <label className="field">
      关联实操证据 · 追加到学习笔记后保存
      <select
        value=""
        disabled={!history.length}
        onChange={(e) => {
          const item = history.find((h) => h.id === e.target.value);
          if (!item) return;
          const line = [
            "实操",
            ctx.code,
            profile?.name ?? "Demo",
            item.type,
            new Date(item.at).toLocaleString(),
            item.id,
          ].join(" · ");
          if (!notes.includes(item.id) && line.length + notes.length < 1000)
            change([notes, line].filter(Boolean).join("\n"));
        }}
      >
        <option value="">
          {history.length
            ? "选择本项目已提交的运行记录"
            : "先到产品体验执行操作"}
        </option>
        {history.map((h) => (
          <option key={h.id} value={h.id}>
            {new Date(h.at).toLocaleString()} · {h.type} · {h.ms} ms
          </option>
        ))}
      </select>
    </label>
  );
}
