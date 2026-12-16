"use client";

import React, { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

export function CodeBlock({
  code,
  language = "python",
  title,
  env,
  maxHeight = "max-h-[420px]",
}: {
  code: string;
  language?: string;
  title?: string;
  env?: string;
  maxHeight?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  const lines = code.replace(/\r\n/g, "\n").split("\n");

  return (
    <div className="overflow-hidden rounded-md border border-[var(--border-strong)] bg-[#0d1421] text-slate-100">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/90 bg-[#111a2a] px-3 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Terminal className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <span className="truncate font-medium text-slate-200">{title || language.toUpperCase()}</span>
          {env && <span className="hidden sm:inline truncate rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">{env}</span>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] uppercase text-sky-300">{language}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200 hover:bg-slate-700 transition-colors"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied ? "已复制" : "复制"}
          </button>
        </div>
      </div>
      <div className={`overflow-auto ${maxHeight} p-3 font-mono text-[12.5px] leading-[1.6]`}>
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, i) => (
              <tr key={i} className="hover:bg-slate-800/35">
                <td className="w-8 select-none pr-3 text-right align-top text-[11px] text-slate-600 tabular-nums">{i + 1}</td>
                <td className="whitespace-pre text-slate-100">{highlightLine(line)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function highlightLine(line: string): React.ReactNode {
  const trimmed = line.trimStart();
  if (trimmed.startsWith("#") || trimmed.startsWith("--") || trimmed.startsWith("//")) {
    return <span className="text-slate-500 italic">{line}</span>;
  }
  const parts = line.split(/(\b(?:def|class|return|import|from|as|if|else|elif|for|in|while|try|except|with|async|await|assert|True|False|None|and|or|not|lambda|SELECT|FROM|WHERE|GROUP BY|ORDER BY|LIMIT|WITH|JOIN|ON|AND|OR|AS|CREATE|INDEX|USING|SET|CASE|WHEN|THEN|END)\b|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+(?:\.\d+)?\b)/g);
  return parts.map((p, i) => {
    if (!p) return null;
    if (/^(def|class|return|import|from|as|if|else|elif|for|in|while|try|except|with|async|await|assert|lambda|SELECT|FROM|WHERE|GROUP BY|ORDER BY|LIMIT|WITH|JOIN|ON|AND|OR|AS|CREATE|INDEX|USING|SET|CASE|WHEN|THEN|END)$/.test(p)) {
      return <span key={i} className="text-sky-400 font-medium">{p}</span>;
    }
    if (/^(True|False|None|and|or|not)$/.test(p)) {
      return <span key={i} className="text-violet-400">{p}</span>;
    }
    if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
      return <span key={i} className="text-emerald-300">{p}</span>;
    }
    if (/^\d+(?:\.\d+)?$/.test(p)) {
      return <span key={i} className="text-amber-300">{p}</span>;
    }
    return <React.Fragment key={i}>{p}</React.Fragment>;
  });
}
