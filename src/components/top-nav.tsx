"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Search,
  Sun,
  Moon,
  Bot,
  Menu,
  X,
  ChevronDown,
  User,
  Settings,
  LogOut,
  Shield,
  Compass,
  GraduationCap,
} from "lucide-react";
import { useApp } from "./providers";
import { cn } from "@/lib/utils";

/* V3.0 信息架构：6 大学习空间。原有模块（知识图谱 / 技术选型 / 代码实验室 / 运行环境等）
   降级为对应学习空间的二级功能；所有旧路由保留为深链接，不删除页面。 */
interface NavSub {
  href: string;
  label: string;
}

interface NavSpace {
  href: string;
  label: string;
  match: (pathname: string) => boolean;
  subs: NavSub[];
}

const exact = (href: string) => (p: string) => p === href;
const under = (href: string) => (p: string) => p === href || p.startsWith(`${href}/`);

const PRIMARY_NAV: NavSpace[] = [
  {
    href: "/",
    label: "学习首页",
    match: exact("/"),
    subs: [],
  },
  {
    href: "/knowledge",
    label: "知识探索",
    match: (p) => under("/knowledge")(p) || under("/graph")(p) || under("/compare")(p),
    subs: [
      { href: "/knowledge", label: "知识课程" },
      { href: "/graph", label: "知识图谱" },
      { href: "/compare", label: "技术选型" },
    ],
  },
  {
    href: "/labs",
    label: "交互实验",
    match: (p) => under("/labs")(p) || under("/code")(p),
    subs: [
      { href: "/labs", label: "原理实验室" },
      { href: "/code", label: "代码实验室" },
    ],
  },
  {
    href: "/projects",
    label: "工程实战",
    match: under("/projects"),
    subs: [
      { href: "/projects", label: "项目实战" },
      { href: "/projects/runtime", label: "运行环境" },
    ],
  },
  {
    href: "/train",
    label: "能力训练",
    match: (p) => under("/train")(p) || under("/interview")(p),
    subs: [
      { href: "/train", label: "训练台" },
      { href: "/interview", label: "面试训练" },
    ],
  },
  {
    href: "/profile",
    label: "我的学习",
    match: (p) => under("/profile")(p) || under("/paths")(p),
    subs: [
      { href: "/profile", label: "学习工作台" },
      { href: "/paths", label: "职业路线" },
      { href: "/profile/settings", label: "运行环境设置" },
    ],
  },
];

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 shrink-0 select-none">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
        <rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="var(--accent)" />
        <path d="M7.5 16.5L12 7.5L16.5 16.5" stroke="var(--accent-foreground)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="12" cy="7.5" r="1.6" fill="var(--accent-foreground)" />
        <circle cx="7.5" cy="16.5" r="1.6" fill="var(--accent-foreground)" />
        <circle cx="16.5" cy="16.5" r="1.6" fill="var(--accent-foreground)" />
        <path d="M9.4 13.4H14.6" stroke="var(--accent-foreground)" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {!compact && (
        <span className="font-semibold tracking-tight text-[14.5px] text-[var(--text-primary)] whitespace-nowrap">
          AI <span className="text-[var(--accent-text)]">Nexus</span>
        </span>
      )}
    </span>
  );
}

export function TopNav() {
  const pathname = usePathname();
  const { user, logout, theme, toggleTheme, setSearchOpen, setAuthOpen, setAssistantOpen, assistantOpen } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const activeSpace = PRIMARY_NAV.find((s) => s.match(pathname));
  const canManageContent = user?.roleCode === "admin" || user?.roleCode === "editor";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-1 px-2 sm:gap-3 sm:px-6 lg:px-8">
        {/* LEFT */}
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/" className="shrink-0" aria-label="AI Nexus 学习首页">
            <BrandLogo />
          </Link>
        </div>

        {/* MIDDLE：6 大学习空间 */}
        <nav className="hidden xl:flex items-center gap-0.5" aria-label="学习空间导航">
          {PRIMARY_NAV.map((space) => {
            const active = activeSpace?.href === space.href;
            return (
              <Link
                key={space.href}
                href={space.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                  active
                    ? "font-semibold bg-[var(--accent-soft)] text-[var(--accent-text)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                )}
              >
                {space.label}
              </Link>
            );
          })}
        </nav>

        {/* RIGHT */}
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex h-9 items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-region)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
            title="搜索 ⌘K (Ctrl/Cmd + K)"
            aria-label="搜索 ⌘K"
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">搜索</span>
            <kbd className="hidden lg:inline rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1 font-mono text-[10px]">⌘K</kbd>
          </button>

          <button
            type="button"
            onClick={() => setAssistantOpen(!assistantOpen)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
              assistantOpen
                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            )}
            title="AI 学习导师"
            aria-label="AI 学习导师"
            aria-expanded={assistantOpen}
            aria-controls={assistantOpen ? "assistant-drawer" : undefined}
          >
            <Bot className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">AI 导师</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-colors"
            aria-label={theme === "light" ? "切换到深色主题" : "切换到浅色主题"}
            aria-pressed={theme === "dark"}
            title={theme === "light" ? "深色主题" : "浅色主题"}
          >
            {theme === "light" ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            <span className="sr-only">{theme === "light" ? "切换到深色主题" : "切换到浅色主题"}</span>
          </button>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-expanded={menuOpen}
                className="inline-flex items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] pl-1.5 pr-2 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors"
              >
                <span
                  className="inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-semibold text-white shrink-0"
                  style={{ backgroundColor: user.avatarColor }}
                >
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[78px] truncate">{user.displayName.split(" ")[0]}</span>
                <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
              </button>

              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-1.5 z-50 w-56 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1.5 shadow-sm">
                    <div className="border-b border-[var(--border-default)] px-2.5 py-2 mb-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{user.displayName}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">{user.email}</p>
                      <span className="mt-1.5 inline-flex items-center gap-1 rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-text)]">
                        <Shield className="h-2.5 w-2.5" /> {user.roleName}
                      </span>
                    </div>
                    <Link href="/profile" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                      <User className="h-3.5 w-3.5" /> 我的学习
                    </Link>
                    <Link href="/paths" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                      <Compass className="h-3.5 w-3.5" /> 职业学习路线
                    </Link>
                    <Link href="/profile/settings" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                      <GraduationCap className="h-3.5 w-3.5" /> 运行环境与 API
                    </Link>
                    {canManageContent && (
                      <Link href="/admin" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                        <Settings className="h-3.5 w-3.5" /> 内容管理后台 (CMS)
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => { setMenuOpen(false); logout(); }}
                      className="mt-0.5 flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[var(--error)] hover:bg-[var(--error-soft)]"
                    >
                      <LogOut className="h-3.5 w-3.5" /> 退出登录
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="inline-flex h-9 items-center rounded-md bg-[var(--accent)] px-2.5 sm:px-3.5 py-1.5 text-xs font-medium text-[var(--accent-foreground)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap"
            >
              登录
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls={mobileOpen ? "mobile-primary-navigation" : undefined}
            className="inline-flex xl:hidden h-9 w-9 items-center justify-center rounded-md border border-[var(--border-default)] text-[var(--text-secondary)]"
            aria-label={mobileOpen ? "关闭菜单" : "打开菜单"}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* 二级功能栏：当前学习空间的二级入口 */}
      {activeSpace && activeSpace.subs.length > 0 && (
        <div className="hidden xl:block border-t border-[var(--border-default)] bg-[var(--bg-canvas)]/60">
          <nav aria-label={`${activeSpace.label} 二级导航`} className="mx-auto flex h-10 max-w-[1440px] items-center gap-1 overflow-x-auto px-6 lg:px-8">
            <span className="mr-2 shrink-0 text-[11px] font-semibold tracking-wide text-[var(--text-muted)]">{activeSpace.label}</span>
            {activeSpace.subs.map((sub) => {
              const active = sub.href === "/" ? pathname === "/" : pathname === sub.href || pathname.startsWith(`${sub.href}/`);
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "whitespace-nowrap rounded px-2.5 py-1 text-xs transition-colors",
                    active
                      ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-text)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {sub.label}
                </Link>
              );
            })}
          </nav>
        </div>
      )}

      {mobileOpen && (
        <div id="mobile-primary-navigation" className="xl:hidden border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="grid grid-cols-2 gap-1">
            {PRIMARY_NAV.map((space) => (
              <Link
                key={space.href}
                href={space.href}
                onClick={() => setMobileOpen(false)}
                aria-current={space.match(pathname) ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-2 text-xs font-medium",
                  space.match(pathname) ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                )}
              >
                {space.label}
              </Link>
            ))}
          </div>
          {activeSpace && activeSpace.subs.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1 border-t border-[var(--border-default)] pt-2">
              {activeSpace.subs.map((sub) => (
                <Link
                  key={sub.href}
                  href={sub.href}
                  onClick={() => setMobileOpen(false)}
                  className="rounded-md border border-[var(--border-default)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
                >
                  {sub.label}
                </Link>
              ))}
            </div>
          )}
          {canManageContent && (
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className="mt-2 block rounded-md px-3 py-2 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              内容管理后台
            </Link>
          )}
        </div>
      )}
    </header>
  );
}
