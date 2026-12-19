import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} 分钟`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
}

export function formatRelativeDate(dateInput: string | Date | null | undefined): string {
  if (!dateInput) return "最近";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return "最近";
  const diffMs = Date.now() - d.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} 天前`;
  return d.toISOString().slice(0, 10);
}

export const DIFFICULTY_META: Record<
  string,
  { label: string; color: string; bg: string }
> = {
  beginner: { label: "入门", color: "text-[var(--status-beginner)]", bg: "bg-[var(--status-beginner-soft)] border-[color-mix(in_srgb,var(--status-beginner)_28%,transparent)]" },
  intermediate: { label: "进阶", color: "text-[var(--status-intermediate)]", bg: "bg-[var(--status-intermediate-soft)] border-[color-mix(in_srgb,var(--status-intermediate)_28%,transparent)]" },
  advanced: { label: "高级", color: "text-[var(--status-advanced)]", bg: "bg-[var(--status-advanced-soft)] border-[color-mix(in_srgb,var(--status-advanced)_28%,transparent)]" },
  expert: { label: "专家", color: "text-[var(--status-expert)]", bg: "bg-[var(--status-expert-soft)] border-[color-mix(in_srgb,var(--status-expert)_28%,transparent)]" },
};

export const MASTERY_META: Record<
  string,
  { label: string; rank: number; color: string; dot: string; bg: string }
> = {
  unlearned: { label: "未学习", rank: 0, color: "text-[var(--text-muted)]", dot: "bg-[var(--status-neutral)]", bg: "bg-[var(--surface-inset)]" },
  aware: { label: "已了解", rank: 1, color: "text-[var(--mastery-aware)]", dot: "bg-[var(--mastery-aware)]", bg: "bg-[var(--mastery-aware-soft)]" },
  understood: { label: "理解原理", rank: 2, color: "text-[var(--mastery-understood)]", dot: "bg-[var(--mastery-understood)]", bg: "bg-[var(--mastery-understood-soft)]" },
  implementable: { label: "能够实现", rank: 3, color: "text-[var(--mastery-implementable)]", dot: "bg-[var(--mastery-implementable)]", bg: "bg-[var(--mastery-implementable-soft)]" },
  production: { label: "能够工程落地", rank: 4, color: "text-[var(--mastery-production)]", dot: "bg-[var(--mastery-production)]", bg: "bg-[var(--mastery-production-soft)]" },
  teachable: { label: "能够独立讲解", rank: 5, color: "text-[var(--mastery-teachable)]", dot: "bg-[var(--mastery-teachable)]", bg: "bg-[var(--mastery-teachable-soft)]" },
};

export const DOMAIN_COLOR_TOKENS: Record<string, string> = {
  math: "var(--domain-math)",
  ml: "var(--domain-ml)",
  dl: "var(--domain-dl)",
  llm: "var(--domain-llm)",
  training: "var(--domain-training)",
  prompt: "var(--domain-prompt)",
  rag: "var(--domain-rag)",
  agent: "var(--domain-agent)",
  mcp: "var(--domain-mcp)",
  nl2sql: "var(--domain-nl2sql)",
  multimodal: "var(--domain-multimodal)",
  inference: "var(--domain-inference)",
  llmops: "var(--domain-llmops)",
};

export function getDomainColor(slug: string, fallback = "var(--accent)"): string {
  return DOMAIN_COLOR_TOKENS[slug] ?? fallback;
}

export const RELATION_META: Record<string, { label: string; color: string; dashed?: boolean }> = {
  prerequisite: { label: "前置依赖", color: "var(--relation-prerequisite)" },
  next: { label: "后续进阶", color: "var(--relation-next)" },
  component: { label: "技术组成", color: "var(--relation-component)" },
  evolution: { label: "技术演进", color: "var(--relation-evolution)" },
  alternative: { label: "技术替代", color: "var(--relation-alternative)", dashed: true },
  comparison: { label: "技术对比", color: "var(--relation-comparison)", dashed: true },
  framework: { label: "框架实现", color: "var(--relation-framework)" },
  application: { label: "业务应用", color: "var(--relation-application)" },
  dependency: { label: "工程依赖", color: "var(--relation-dependency)", dashed: true },
};

export function safeUrl(url: string | null | undefined): string {
  if (!url) return "#";
  try {
    const u = new URL(url);
    if (u.protocol === "http:" || u.protocol === "https:") return u.toString();
    return "#";
  } catch {
    return url.startsWith("/") ? url : "#";
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || `node-${Date.now()}`;
}
