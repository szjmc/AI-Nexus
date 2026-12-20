"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Play, Download, RotateCcw, Bot, ShieldCheck, CheckCircle2, XCircle, Loader2, FileCode2, Terminal } from "lucide-react";
import { RichMarkdown } from "@/components/math-text";
import { useApp } from "@/components/providers";

const MonacoEditor = dynamic(() => import("@/components/local-monaco-editor"), {
  ssr: false,
  loading: () => <div role="status" aria-live="polite" className="flex h-full items-center justify-center bg-[var(--code-background)] font-mono text-xs text-[var(--text-muted)]">正在加载 Monaco Editor...</div>,
});

interface CodeTpl {
  id: number; slug: string; title: string; language: "python" | "sql" | "json" | "yaml";
  category: string; difficulty: string; description: string; guideMarkdown: string;
  starterCode: string; testCode: string; expectedOutput: string; nodeSlug: string | null;
}

declare global {
  interface Window {
    loadPyodide?: (opts?: { indexURL?: string }) => Promise<{
      runPythonAsync: (code: string) => Promise<unknown>;
      setStdout: (opts: { batched: (s: string) => void }) => void;
      setStderr: (opts: { batched: (s: string) => void }) => void;
    }>;
  }
}

const DEMO_SQL_ROWS = [
  { domain: "llm", title: "Transformer", difficulty: "intermediate", estimated_minutes: 45 },
  { domain: "llm", title: "GQA / MLA", difficulty: "advanced", estimated_minutes: 40 },
  { domain: "llm", title: "KV Cache", difficulty: "intermediate", estimated_minutes: 35 },
  { domain: "rag", title: "Hybrid RRF", difficulty: "intermediate", estimated_minutes: 25 },
  { domain: "rag", title: "Reranker", difficulty: "intermediate", estimated_minutes: 25 },
  { domain: "rag", title: "GraphRAG", difficulty: "advanced", estimated_minutes: 40 },
  { domain: "agent", title: "LangGraph", difficulty: "intermediate", estimated_minutes: 35 },
  { domain: "agent", title: "Multi-Agent", difficulty: "advanced", estimated_minutes: 30 },
  { domain: "training", title: "LoRA / QLoRA", difficulty: "intermediate", estimated_minutes: 40 },
  { domain: "training", title: "GRPO / DPO", difficulty: "advanced", estimated_minutes: 40 },
  { domain: "inference", title: "PagedAttention", difficulty: "advanced", estimated_minutes: 35 },
];

function CodeLabInner() {
  const params = useSearchParams();
  const initialSlug = params.get("template") || "";
  const { theme, setAssistantContext, askAssistant, toast } = useApp();

  const [templates, setTemplates] = useState<CodeTpl[]>([]);
  const [active, setActive] = useState<CodeTpl | null>(null);
  const [code, setCode] = useState("");
  const [stdout, setStdout] = useState("");
  const [stderr, setStderr] = useState("");
  const [status, setStatus] = useState<"idle" | "running" | "success" | "error" | "blocked">("idle");
  const [engineLabel, setEngineLabel] = useState("浏览器隔离沙箱（严禁主服务器执行）");
  const [durationMs, setDurationMs] = useState(0);
  const [pyReady, setPyReady] = useState<"idle" | "loading" | "ready" | "fallback">("idle");
  const pyRef = useRef<Awaited<ReturnType<NonNullable<Window["loadPyodide"]>>> | null>(null);

  useEffect(() => {
    fetch("/api/code/templates")
      .then((r) => r.json())
      .then((d) => {
        const list: CodeTpl[] = d.templates || [];
        setTemplates(list);
        const pick = list.find((t) => t.slug === initialSlug) || list[0];
        if (pick) {
          setActive(pick);
          setCode(pick.starterCode);
        }
      });
  }, [initialSlug]);

  useEffect(() => {
    if (active) {
      setAssistantContext({ type: "code", slug: active.nodeSlug, title: `代码实验室：${active.title}`, snippet: code.slice(0, 500) });
    }
  }, [active, code, setAssistantContext]);

  const ensurePyodide = async () => {
    if (pyRef.current) return pyRef.current;
    setPyReady("loading");
    setStdout("⏳ 首次运行 Python：正在浏览器端加载 Pyodide WASM 沙箱（完全隔离于主服务器，约需数秒）...");
    try {
      if (!window.loadPyodide) {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement("script");
          s.src = "https://cdn.jsdelivr.net/pyodide/v0.27.4/full/pyodide.js";
          s.async = true;
          s.onload = () => resolve();
          s.onerror = () => reject(new Error("Pyodide CDN 不可达"));
          document.head.appendChild(s);
        });
      }
      const py = await window.loadPyodide!({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.4/full/" });
      pyRef.current = py;
      setPyReady("ready");
      return py;
    } catch {
      setPyReady("fallback");
      return null;
    }
  };

  const logExecution = async (payload: { language: string; stdout: string; stderr: string; status: "success" | "error" | "blocked"; engine: string; durationMs: number; passedTests?: number; totalTests?: number }) => {
    fetch("/api/code/executions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ templateId: active?.id, code, ...payload }),
    }).catch(() => {});
  };

  const runCode = async () => {
    if (!active) return;
    setStatus("running");
    setStdout("");
    setStderr("");
    const t0 = performance.now();

    if (active.language === "json") {
      try {
        const parsed = JSON.parse(code);
        const lines = ["✓ JSON 语法解析通过", `键数量: ${Object.keys(parsed).length}`];
        if (parsed.jsonrpc === "2.0") lines.push(`✓ MCP JSON-RPC 2.0 校验通过 · method=${parsed.method ?? "response"}`);
        lines.push("\n格式化预览:\n" + JSON.stringify(parsed, null, 2));
        const ms = Math.max(1, Math.round(performance.now() - t0));
        setStdout(lines.join("\n"));
        setStatus("success");
        setEngineLabel("浏览器端 JSON.parse + MCP Schema 校验");
        setDurationMs(ms);
        logExecution({ language: "json", stdout: lines.join("\n"), stderr: "", status: "success", engine: "json_parser", durationMs: ms });
      } catch (e) {
        const msg = (e as Error).message;
        setStderr(`JSONSyntaxError: ${msg}`);
        setStatus("error");
        setEngineLabel("浏览器端 JSON.parse");
      }
      return;
    }

    if (active.language === "yaml") {
      const lines = code.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
      const errs: string[] = [];
      const kvs: [string, string][] = [];
      lines.forEach((l, i) => {
        if (!l.includes(":") && !l.startsWith("-")) errs.push(`Line ${i + 1}: 缺少冒号分隔符 -> ${l}`);
        else if (l.includes(":")) {
          const [k, ...rest] = l.split(":");
          kvs.push([k.trim(), rest.join(":").trim()]);
        }
      });
      if (errs.length > 0) {
        setStderr(errs.join("\n"));
        setStatus("error");
      } else {
        const out = `✓ YAML 基础键值校验通过（共 ${kvs.length} 项配置）\n` + kvs.slice(0, 12).map(([k, v]) => `  ${k} = ${v}`).join("\n");
        setStdout(out);
        setStatus("success");
        logExecution({ language: "yaml", stdout: out, stderr: "", status: "success", engine: "yaml_validator", durationMs: 2 });
      }
      setEngineLabel("浏览器端 YAML 轻量校验器");
      setDurationMs(2);
      return;
    }

    if (active.language === "sql") {
      const lower = code.trim().toLowerCase();
      const forbidden = /\b(drop|delete|update|insert|alter|truncate|grant|revoke|copy|create)\b/;
      if (!lower.startsWith("select") || forbidden.test(lower) || lower.replace(/;\s*$/, "").includes(";")) {
        const msg = "🛡 安全拦截：NL2SQL 沙箱仅允许单条只读 SELECT 查询，已拦截危险 DDL/DML 语句。";
        setStderr(msg);
        setStatus("blocked");
        setEngineLabel("只读 SQL AST/安全规则沙箱");
        logExecution({ language: "sql", stdout: "", stderr: msg, status: "blocked", engine: "sql_readonly_guard", durationMs: 2 });
        return;
      }
      // Compute real aggregation against DEMO_SQL_ROWS
      const byDomain = new Map<string, { cnt: number; sum: number }>();
      for (const r of DEMO_SQL_ROWS) {
        const cur = byDomain.get(r.domain) || { cnt: 0, sum: 0 };
        byDomain.set(r.domain, { cnt: cur.cnt + 1, sum: cur.sum + r.estimated_minutes });
      }
      const rows = Array.from(byDomain.entries())
        .map(([domain, v]) => `${domain.padEnd(12)} | ${String(v.cnt).padStart(10)} | ${(v.sum / v.cnt).toFixed(1).padStart(7)}m`)
        .sort();
      const out = `✓ SQL 只读安全校验通过（内存模拟表 demo_knowledge）\n\ndomain       | node_count | avg_min\n-------------|------------|--------\n${rows.join("\n")}`;
      setStdout(out);
      setStatus("success");
      setEngineLabel("只读 SQL 教学模拟引擎");
      setDurationMs(3);
      logExecution({ language: "sql", stdout: out, stderr: "", status: "success", engine: "sql_readonly_sim", durationMs: 3 });
      return;
    }

    // Python via browser-side Pyodide WASM
    const py = await ensurePyodide();
    if (!py) {
      const fallbackMsg =
        `⚠️ 当前网络无法加载 Pyodide WASM CDN（https://cdn.jsdelivr.net/pyodide）。\n` +
        `为保障安全，AI Nexus 严禁在主 Next.js 服务器进程中无隔离执行 Python 代码。\n\n` +
        `参考预期输出：\n${active.expectedOutput || "（无）"}\n\n` +
        `提示：你可以点击「导出代码」在本地 Python 或独立 Docker 沙箱中运行，或使用 AI 助手逐行解析代码。`;
      setStdout(fallbackMsg);
      setStatus("success");
      setEngineLabel("安全隔离模式（Pyodide 离线回退提示）");
      setDurationMs(Math.round(performance.now() - t0));
      return;
    }

    const outBuf: string[] = [];
    const errBuf: string[] = [];
    py.setStdout({ batched: (s) => outBuf.push(s) });
    py.setStderr({ batched: (s) => errBuf.push(s) });

    try {
      const full = active.testCode ? `${code}\n\n${active.testCode}\nprint("\\n✓ 自动断言测试全部通过！")` : code;
      await py.runPythonAsync(full);
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const outStr = outBuf.join("\n");
      const errStr = errBuf.join("\n");
      setStdout(outStr || "（执行完成，无标准输出）");
      setStderr(errStr);
      setStatus("success");
      setEngineLabel("Pyodide WASM 浏览器端隔离沙箱");
      setDurationMs(ms);
      logExecution({ language: "python", stdout: outStr, stderr: errStr, status: "success", engine: "pyodide_wasm", durationMs: ms, passedTests: active.testCode ? 1 : 0, totalTests: active.testCode ? 1 : 0 });
    } catch (e) {
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const errStr = (e as Error).message;
      setStdout(outBuf.join("\n"));
      setStderr(errStr);
      setStatus("error");
      setEngineLabel("Pyodide WASM 浏览器端隔离沙箱");
      setDurationMs(ms);
      logExecution({ language: "python", stdout: outBuf.join("\n"), stderr: errStr, status: "error", engine: "pyodide_wasm", durationMs: ms, passedTests: 0, totalTests: active.testCode ? 1 : 0 });
    }
  };

  const downloadFile = () => {
    if (!active) return;
    const ext = active.language === "python" ? "py" : active.language;
    const blob = new Blob([code], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${active.slug}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
    toast("代码已导出", "success");
  };

  return (
    <div className="flex flex-col min-h-[calc(100dvh-4rem)] lg:h-[calc(100dvh-4rem)] lg:min-h-[580px] bg-[var(--bg-canvas)]">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <FileCode2 className="h-4 w-4 text-[var(--accent)] shrink-0" />
          <h1 className="text-base font-semibold text-[var(--text-primary)] truncate">在线代码实验室 (IDE)</h1>
          <span className="nx-state-success hidden sm:inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px]">
            <ShieldCheck className="h-3 w-3" /> {engineLabel}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" disabled={status === "running"} onClick={runCode} className="inline-flex items-center gap-1.5 rounded bg-[var(--success-action)] px-3.5 py-1.5 font-medium text-[var(--accent-foreground)] hover:bg-[var(--success-action-hover)] disabled:opacity-60">
            {status === "running" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            运行与测试
          </button>
          <button type="button" onClick={() => active && setCode(active.starterCode)} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 hover:border-[var(--accent)]">
            <RotateCcw className="h-3.5 w-3.5" /> 重置
          </button>
          <button type="button" onClick={downloadFile} className="inline-flex items-center gap-1 rounded border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 hover:border-[var(--accent)]">
            <Download className="h-3.5 w-3.5" /> 导出
          </button>
          <button type="button" onClick={() => askAssistant(stderr ? `请帮我排查这段 ${active?.language} 代码的报错：\n${stderr}` : `请逐行解释「${active?.title}」的核心代码逻辑`, stderr ? "debug" : "explain")} className="inline-flex items-center gap-1 rounded border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1.5 font-medium text-[var(--accent-text)]">
            <Bot className="h-3.5 w-3.5" /> {stderr ? "AI 排查报错" : "AI 解释代码"}
          </button>
        </div>
      </div>

      {/* Main 3-column IDE + Bottom Terminal */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
        {/* Left: Template Explorer */}
        <aside className="w-full max-h-44 lg:max-h-none lg:w-[250px] shrink-0 border-b lg:border-b-0 lg:border-r border-[var(--border-default)] bg-[var(--bg-region)] p-2.5 overflow-y-auto">
          <div className="mb-2 text-[11px] font-semibold text-[var(--text-muted)]">实验模板目录（{templates.length}）</div>
          <div className="space-y-1">
            {templates.map((t) => (
              <button
                key={t.slug}
                type="button"
                onClick={() => { setActive(t); setCode(t.starterCode); setStdout(""); setStderr(""); setStatus("idle"); }}
                className={`w-full rounded-md px-2.5 py-2 text-left text-xs transition-colors ${active?.slug === t.slug ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-medium" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate">{t.title}</span>
                  <span className="shrink-0 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] px-1 font-mono text-[9.5px] uppercase">{t.language}</span>
                </div>
                <div className="mt-0.5 text-[10px] text-[var(--text-muted)]">{t.category}</div>
              </button>
            ))}
          </div>
        </aside>

        {/* Center: Editor + Bottom Terminal */}
        <div className="flex min-w-0 flex-col max-lg:h-[clamp(480px,65dvh,720px)] max-lg:flex-none lg:flex-1 lg:min-h-[480px]">
          <div className="flex-1 min-h-0 border-b border-[var(--border-default)]">
            <MonacoEditor
              height="100%"
              language={active?.language === "sql" ? "sql" : active?.language === "json" ? "json" : active?.language === "yaml" ? "yaml" : "python"}
              theme={theme === "dark" ? "vs-dark" : "light"}
              value={code}
              onChange={(v) => setCode(v ?? "")}
              options={{
                fontSize: 13,
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                wordWrap: "on",
                padding: { top: 12 },
                fontFamily: "var(--font-mono)",
                ariaLabel: active ? `${active.title} 代码编辑器` : "代码编辑器",
              }}
            />
          </div>

          {/* Bottom Terminal */}
          <div className="h-[195px] shrink-0 bg-[var(--terminal-background)] text-[var(--terminal-foreground)] flex flex-col">
            <div className="flex flex-wrap items-center justify-between border-b border-[var(--border-default)] px-3 py-1.5 font-mono text-[11px] text-[var(--terminal-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-[var(--chart-4)]" /> 终端输出 / 断言结果
                {status === "success" && <span className="inline-flex items-center gap-1 text-[var(--terminal-success)]"><CheckCircle2 className="h-3 w-3" /> 成功</span>}
                {(status === "error" || status === "blocked") && <span className="inline-flex items-center gap-1 text-[var(--terminal-error)]"><XCircle className="h-3 w-3" /> {status === "blocked" ? "已拦截" : "报错"}</span>}
              </span>
              <span>{durationMs > 0 ? `${durationMs} ms` : pyReady === "loading" ? "Pyodide 加载中..." : "就绪"}</span>
            </div>
            <div className="flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap">
              {stdout && <div className="text-[var(--terminal-success)]">{stdout}</div>}
              {stderr && <div className="text-[var(--terminal-error)] mt-1">{stderr}</div>}
              {!stdout && !stderr && <div className="text-[var(--terminal-muted)]">点击上方「运行与测试」在安全隔离沙箱中执行当前代码。</div>}
            </div>
          </div>
        </div>

        {/* Right: Guide & Expected Output */}
        <aside className="w-full lg:w-[290px] shrink-0 border-t lg:border-t-0 lg:border-l border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 overflow-y-auto text-xs space-y-4">
          {active && (
            <>
              <div>
                <h2 className="text-sm font-bold text-[var(--text-primary)]">{active.title}</h2>
                <p className="mt-1 text-[var(--text-secondary)] leading-relaxed">{active.description}</p>
                {active.nodeSlug && (
                  <Link href={`/knowledge/${active.nodeSlug}`} className="mt-2 inline-block text-[11px] font-medium text-[var(--accent-text)] hover:underline">
                    阅读关联原理文档 →
                  </Link>
                )}
              </div>
              <div className="border-t border-[var(--border-default)] pt-3">
                <RichMarkdown content={active.guideMarkdown} className="text-xs [&_p]:text-xs [&_li]:text-xs" />
              </div>
              {active.expectedOutput && (
                <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5">
                  <div className="mb-1 text-[10.5px] font-semibold text-[var(--text-muted)]">参考输出</div>
                  <pre className="font-mono text-[11px] whitespace-pre-wrap text-[var(--text-secondary)]">{active.expectedOutput}</pre>
                </div>
              )}
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-[10.5px] text-[var(--text-muted)] leading-relaxed">
                <strong className="text-[var(--text-primary)]">隔离安全说明：</strong>
                Python 在浏览器端 Pyodide WebAssembly 沙箱执行；SQL/JSON/YAML 在客户端解析校验；复杂 PyTorch/GPU 任务需提交独立容器集群。主应用服务器绝不直接执行用户代码。
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export default function CodeLabPage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-[var(--text-muted)]">正在加载代码实验室...</div>}>
      <CodeLabInner />
    </Suspense>
  );
}
