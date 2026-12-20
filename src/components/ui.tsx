"use client";

import React from "react";
import { cn } from "@/lib/utils";

/* ---------- Badge ---------- */
export function Badge({ className, tone = "neutral", children }: { className?: string; tone?: "neutral" | "accent" | "success" | "warning" | "error"; children: React.ReactNode }) {
  const map = {
    neutral: "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)]",
    accent: "bg-[var(--accent-soft)] text-[var(--accent-text)] border-[color-mix(in_srgb,var(--accent)_25%,transparent)]",
    success: "bg-[var(--success-soft)] text-[var(--success)] border-[color-mix(in_srgb,var(--success)_30%,transparent)]",
    warning: "bg-[var(--warning-soft)] text-[var(--warning)] border-[color-mix(in_srgb,var(--warning)_30%,transparent)]",
    error: "bg-[var(--error-soft)] text-[var(--error)] border-[color-mix(in_srgb,var(--error)_30%,transparent)]",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded border px-1.5 py-0 text-[11px] font-medium leading-[1.6] whitespace-nowrap", map[tone], className)}>
      {children}
    </span>
  );
}

/* ---------- Button ---------- */
export function Button({
  className,
  variant = "default",
  size = "md",
  type = "button",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "outline" | "ghost" | "subtle" | "danger"; size?: "sm" | "md" | "lg" }) {
  const variants = {
    default: "bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent hover:bg-[var(--accent-hover)]",
    outline: "bg-[var(--surface-card)] text-[var(--text-primary)] border-[var(--border-strong)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]",
    ghost: "bg-transparent text-[var(--text-secondary)] border-transparent hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]",
    subtle: "bg-[var(--surface-inset)] text-[var(--text-secondary)] border-transparent hover:text-[var(--text-primary)]",
    danger: "bg-[var(--danger-action)] text-[var(--accent-foreground)] border-transparent hover:bg-[var(--danger-action-hover)]",
  };
  const sizes = { sm: "min-h-8 px-2.5 py-1 text-xs", md: "min-h-9 px-3 py-1.5 text-[13px]", lg: "min-h-10 px-4 py-2 text-sm" };
  return (
    <button
      type={type}
      className={cn("inline-flex items-center justify-center gap-1.5 rounded-md border font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none", variants[variant], sizes[size], className)}
      {...props}
    />
  );
}

/* ---------- Input / Search ---------- */
export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn("min-h-10 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent)_20%,transparent)] transition-colors", className)}
      {...props}
    />
  );
}

export function SearchBox({ value, onChange, placeholder, autoFocus, onEnter }: { value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean; onEnter?: () => void }) {
  return (
    <input
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && onEnter) onEnter();
      }}
      placeholder={placeholder}
      className="min-h-10 w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--accent)_18%,transparent)]"
    />
  );
}

/* ---------- Tabs ---------- */
export function Tabs({ value, onChange, items, className }: { value: string; onChange: (v: string) => void; items: { id: string; label: React.ReactNode }[]; className?: string }) {
  return (
    <div className={cn("inline-flex max-w-full overflow-x-auto items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] p-1", className)}>
      {items.map((t) => (
        <button
          key={t.id}
          aria-pressed={value === t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={cn(
            "shrink-0 rounded px-3 py-2 text-xs font-medium transition-colors",
            value === t.id
              ? "bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold"
              : "text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Dropdown helpers stay inline by design ---------- */

/* ---------- Breadcrumb ---------- */
export function Breadcrumb({ items, className }: { items: { label: string; href?: string }[]; className?: string }) {
  return (
    <nav aria-label="面包屑" className={cn("flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]", className)}>
      {items.map((it, i) => (
        <React.Fragment key={i}>
          {i > 0 && <span className="opacity-50">/</span>}
          {it.href ? (
            <a href={it.href} className="hover:text-[var(--accent-text)] transition-colors">{it.label}</a>
          ) : (
            <span className="text-[var(--text-secondary)]">{it.label}</span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}

/* ---------- Alert ---------- */
export function Alert({ tone = "info", children, className }: { tone?: "info" | "success" | "warning" | "error"; children: React.ReactNode; className?: string }) {
  const tones = {
    info: "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]",
    success: "border-[color-mix(in_srgb,var(--success)_35%,transparent)] bg-[var(--success-soft)] text-[var(--success)]",
    warning: "border-[color-mix(in_srgb,var(--warning)_35%,transparent)] bg-[var(--warning-soft)] text-[var(--warning)]",
    error: "border-[color-mix(in_srgb,var(--error)_35%,transparent)] bg-[var(--error-soft)] text-[var(--error)]",
  };
  return <div className={cn("rounded-md border px-3 py-2.5 text-xs leading-relaxed", tones[tone], className)}>{children}</div>;
}

/* ---------- Progress ---------- */
export function Progress({ value, tone = "accent", className }: { value: number; tone?: "accent" | "success" | "warning"; className?: string }) {
  const toneClass = {
    accent: "bg-[var(--accent)]",
    success: "bg-[var(--success)]",
    warning: "bg-[var(--warning)]",
  }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)] border border-[var(--border-default)]", className)}>
      <div className={cn("h-full rounded-full transition-all", toneClass)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ---------- Empty / Loading states ---------- */
export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[var(--border-strong)] py-14 px-6 text-center">
      <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
      {hint && <p className="mt-1.5 max-w-md text-xs text-[var(--text-muted)]">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "加载中…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
      <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
      {label}
    </div>
  );
}

export function CardSection({ title, description, action, className, children }: { title: string; description?: string; action?: React.ReactNode; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[var(--border-default)] pb-2.5">
        <div>
          <h2 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-[var(--text-muted)]">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
