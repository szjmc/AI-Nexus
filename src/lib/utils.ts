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
  beginner: { label: "入门", color: "text-emerald-700 dark:text-emerald-400", bg: "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60" },
  intermediate: { label: "进阶", color: "text-blue-700 dark:text-blue-400", bg: "bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/60" },
  advanced: { label: "高级", color: "text-amber-700 dark:text-amber-400", bg: "bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/60" },
  expert: { label: "专家", color: "text-rose-700 dark:text-rose-400", bg: "bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800/60" },
};

export const MASTERY_META: Record<
  string,
  { label: string; rank: number; color: string; dot: string; bg: string }
> = {
  unlearned: { label: "未学习", rank: 0, color: "text-slate-600 dark:text-slate-400", dot: "bg-slate-300 dark:bg-slate-600", bg: "bg-slate-100 dark:bg-slate-800" },
  aware: { label: "已了解", rank: 1, color: "text-sky-700 dark:text-sky-400", dot: "bg-sky-400", bg: "bg-sky-50 dark:bg-sky-950/50" },
  understood: { label: "理解原理", rank: 2, color: "text-blue-700 dark:text-blue-400", dot: "bg-blue-500", bg: "bg-blue-50 dark:bg-blue-950/50" },
  implementable: { label: "能够实现", rank: 3, color: "text-indigo-700 dark:text-indigo-400", dot: "bg-indigo-500", bg: "bg-indigo-50 dark:bg-indigo-950/50" },
  production: { label: "能够工程落地", rank: 4, color: "text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500", bg: "bg-emerald-50 dark:bg-emerald-950/50" },
  teachable: { label: "能够独立讲解", rank: 5, color: "text-violet-700 dark:text-violet-400", dot: "bg-violet-500", bg: "bg-violet-50 dark:bg-violet-950/50" },
};

export const RELATION_META: Record<string, { label: string; color: string; dashed?: boolean }> = {
  prerequisite: { label: "前置依赖", color: "#2563eb" },
  next: { label: "后续进阶", color: "#0284c7" },
  component: { label: "技术组成", color: "#059669" },
  evolution: { label: "技术演进", color: "#7c3aed" },
  alternative: { label: "技术替代", color: "#dc2626", dashed: true },
  comparison: { label: "技术对比", color: "#d97706", dashed: true },
  framework: { label: "框架实现", color: "#0d9488" },
  application: { label: "业务应用", color: "#4f46e5" },
  dependency: { label: "工程依赖", color: "#64748b", dashed: true },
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
