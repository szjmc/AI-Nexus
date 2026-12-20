import { useRuntime, HistoryList } from "./context";
import { useState, type ReactNode } from "react";
export function Workbench({
  tabs,
  tab,
  onSelect,
  children,
  aside,
}: {
  tabs: string[];
  tab: string;
  onSelect: (name: string) => void;
  children: ReactNode;
  aside?: ReactNode;
}) {
  const { health, snapshot } = useRuntime();
  return (
    <div className="rtWorkspace">
      <nav className="box" aria-label="业务模块">
        {tabs.map((name) => (
          <button
            key={name}
            className="choice"
            aria-current={tab === name}
            onClick={() => onSelect(name)}
          >
            {name}
          </button>
        ))}
      </nav>
      <article className="stack">{children}</article>
      <aside className="stack">
        {aside}
        <div className="box pad">
          <small>
            {health.name} / v{snapshot.version}
          </small>
          <h3>执行记录</h3>
          <HistoryList limit={4} />
        </div>
      </aside>
    </div>
  );
}
export function ImportText({
  label = "读取文件",
  accept,
  onText,
}: {
  label?: string;
  accept: string;
  onText: (text: string, name: string) => void;
}) {
  const { read, busy } = useRuntime();
  const [file, show] = useState("");
  return (
    <label className="field">
      {label}
      <input
        type="file"
        accept={accept}
        disabled={busy}
        onChange={async (e) => {
          const selected = e.target.files?.[0];
          e.target.value = "";
          if (!selected) return;
          try {
            const text = await read(selected);
            onText(text, selected.name);
            show(selected.name + " · " + text.length + " 字符");
          } catch {
            show("文件处理未完成");
          }
        }}
      />
      {file && <small>{file}</small>}
    </label>
  );
}
export function Grid({
  columns,
  rows,
}: {
  columns: string[];
  rows: ReactNode[][];
}) {
  return (
    <div className="overflow-auto">
      <table className="data">
        <thead>
          <tr>
            {columns.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="muted">暂无记录</p>}
    </div>
  );
}
