"use client";

import React, { useMemo } from "react";
import katex from "katex";

export function MathBlock({ latex, display = true, className = "" }: { latex: string; display?: boolean; className?: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        displayMode: display,
        throwOnError: false,
        strict: false,
        trust: false,
      });
    } catch {
      return latex;
    }
  }, [latex, display]);

  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

function renderInline(line: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$|\[(\d+)\])/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(line)) !== null) {
    if (match.index > last) {
      nodes.push(line.slice(last, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-${idx++}`} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-${idx++}`}
          className="rounded border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[0.84em] text-[var(--accent-text)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("$") && token.endsWith("$")) {
      nodes.push(<MathBlock key={`${keyPrefix}-${idx++}`} latex={token.slice(1, -1)} display={false} />);
    } else if (match[2]) {
      nodes.push(
        <span
          key={`${keyPrefix}-${idx++}`}
          className="mx-0.5 inline-flex items-center rounded bg-[var(--accent-soft)] px-1 py-0 font-mono text-[10px] font-semibold text-[var(--accent-text)] align-super"
        >
          [{match[2]}]
        </span>
      );
    }
    last = match.index + token.length;
  }
  if (last < line.length) {
    nodes.push(line.slice(last));
  }
  return nodes;
}

export function RichMarkdown({ content, className = "" }: { content: string; className?: string }) {
  const blocks = useMemo(() => {
    const out: React.ReactNode[] = [];
    const text = (content || "").replace(/\r\n/g, "\n");
    const segments = text.split(/(```[\s\S]*?```|\$\$[\s\S]*?\$\$)/g);

    segments.forEach((seg, sIdx) => {
      if (!seg.trim()) return;
      if (seg.startsWith("```") && seg.endsWith("```")) {
        const inner = seg.slice(3, -3);
        const nl = inner.indexOf("\n");
        const lang = nl > 0 ? inner.slice(0, nl).trim() : "code";
        const code = nl > 0 ? inner.slice(nl + 1) : inner;
        out.push(
          <div key={`code-${sIdx}`} className="my-3 overflow-hidden rounded-md border border-[var(--border-default)] bg-[var(--code-background)]">
            <div className="border-b border-[var(--border-default)] bg-[var(--code-header)] px-3 py-1 font-mono text-[11px] text-[var(--text-muted)] uppercase">{lang}</div>
            <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-[var(--code-foreground)]">
              <code>{code.trimEnd()}</code>
            </pre>
          </div>
        );
        return;
      }
      if (seg.startsWith("$$") && seg.endsWith("$$")) {
        out.push(
          <div key={`math-${sIdx}`} className="my-2">
            <MathBlock latex={seg.slice(2, -2).trim()} display />
          </div>
        );
        return;
      }

      const lines = seg.split("\n");
      let listBuf: string[] = [];
      const flushList = (key: string) => {
        if (listBuf.length === 0) return;
        out.push(
          <ul key={key} className="my-2 ml-4 list-disc space-y-1 text-sm leading-relaxed text-[var(--text-secondary)]">
            {listBuf.map((item, i) => (
              <li key={i}>{renderInline(item, `${key}-${i}`)}</li>
            ))}
          </ul>
        );
        listBuf = [];
      };

      lines.forEach((raw, lIdx) => {
        const line = raw.trim();
        if (!line) {
          flushList(`ul-${sIdx}-${lIdx}`);
          return;
        }
        if (line.startsWith("- ") || line.startsWith("• ") || line.startsWith("* ")) {
          listBuf.push(line.slice(2));
          return;
        }
        if (/^\d+\.\s+/.test(line)) {
          listBuf.push(line.replace(/^\d+\.\s+/, ""));
          return;
        }
        flushList(`ul-${sIdx}-${lIdx}`);

        if (line.startsWith("### ")) {
          out.push(<h4 key={`h4-${sIdx}-${lIdx}`} className="mt-4 mb-1.5 text-sm font-semibold text-[var(--text-primary)]">{renderInline(line.slice(4), `h4i-${sIdx}-${lIdx}`)}</h4>);
        } else if (line.startsWith("## ")) {
          out.push(<h3 key={`h3-${sIdx}-${lIdx}`} className="mt-5 mb-2 text-base font-semibold text-[var(--text-primary)]">{renderInline(line.slice(3), `h3i-${sIdx}-${lIdx}`)}</h3>);
        } else if (line.startsWith("# ")) {
          out.push(<h2 key={`h2-${sIdx}-${lIdx}`} className="mt-5 mb-2 text-lg font-bold text-[var(--text-primary)]">{renderInline(line.slice(2), `h2i-${sIdx}-${lIdx}`)}</h2>);
        } else if (line.startsWith("> ")) {
          out.push(
            <blockquote key={`bq-${sIdx}-${lIdx}`} className="my-2.5 rounded-r-md border-l-2 border-[var(--accent)] bg-[var(--bg-surface)] px-3 py-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              {renderInline(line.slice(2), `bqi-${sIdx}-${lIdx}`)}
            </blockquote>
          );
        } else {
          out.push(
            <p key={`p-${sIdx}-${lIdx}`} className="my-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
              {renderInline(line, `pi-${sIdx}-${lIdx}`)}
            </p>
          );
        }
      });
      flushList(`ul-end-${sIdx}`);
    });
    return out;
  }, [content]);

  return <div className={className}>{blocks}</div>;
}
