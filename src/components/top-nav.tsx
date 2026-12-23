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
  MoreHorizontal,
} from "lucide-react";
import { useApp } from "./providers";
import { cn } from "@/lib/utils";

const PRIMARY_NAV = [
  { href: "/knowledge", label: "知识库" },
  { href: "/graph", label: "知识图谱" },
  { href: "/labs", label: "原理实验室" },
  { href: "/code", label: "代码实验室" },
  { href: "/compare", label: "技术选型" },
  { href: "/projects", label: "项目实战" },
  { href: "/profile", label: "学习中心" },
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const canManageContent = user?.roleCode === "admin" || user?.roleCode === "editor";

  return (
    <header className="sticky top-0 z-50 h-16 w-full border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-1 px-2 sm:gap-3 sm:px-6 lg:px-8">
        {/* LEFT */}
        <div className="flex items-center gap-4 min-w-0">
          <Link href="/" className="shrink-0" aria-label="AI Nexus 首页">
            <BrandLogo />
          </Link>
          <Link
            href="/"
            className={cn(
              "hidden md:inline-flex rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors",
              pathname === "/"
                ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            )}
          >
            首页
          </Link>
        </div>

        {/* MIDDLE */}
        <nav className="hidden xl:flex items-center gap-1" aria-label="主导航">
          {PRIMARY_NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "whitespace-nowrap shrink-0 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
                  active ? "font-semibold bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                )}
              >
                {item.label}
              </Link>
            );
          })}

          <div className="relative">
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              aria-expanded={moreOpen}
              className={cn(
                "inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors",
                moreOpen
                  ? "bg-[var(--accent-soft)] text-[var(--accent-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
              更多
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} />
                <div className="absolute right-0 mt-1.5 z-50 w-56 rounded-lg border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1.5 shadow-sm">
                  <Link href="/paths" onClick={() => setMoreOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                    <Compass className="h-3.5 w-3.5 text-[var(--accent)]" /> 学习路线
                  </Link>
                  <Link href="/interview" onClick={() => setMoreOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                    <GraduationCap className="h-3.5 w-3.5 text-[var(--accent)]" /> 面试训练
                  </Link>
                  {canManageContent && (
                    <Link href="/admin" onClick={() => setMoreOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                      <Settings className="h-3.5 w-3.5 text-[var(--accent)]" /> 内容管理后台
                    </Link>
                  )}
                </div>
              </>
            )}
          </div>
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
            title="AI 助手"
            aria-label="AI 助手"
            aria-expanded={assistantOpen}
            aria-controls={assistantOpen ? "assistant-drawer" : undefined}
          >
            <Bot className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden md:inline">AI 助手</span>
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
                      <User className="h-3.5 w-3.5" /> 个人学习中心
                    </Link>
                    {canManageContent && (
                      <Link href="/admin" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]">
                        <Settings className="h-3.5 w-3.5" /> 知识内容管理后台 (CMS)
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

      {mobileOpen && (
        <div id="mobile-primary-navigation" className="xl:hidden border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
          <div className="grid grid-cols-2 gap-1">
            {[{ href: "/", label: "首页" }, ...PRIMARY_NAV, { href: "/paths", label: "学习路线" }, { href: "/interview", label: "面试训练" }, ...(canManageContent ? [{ href: "/admin", label: "管理后台" }] : [])].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-2 text-xs font-medium",
                  isActive(item.href) ? "bg-[var(--accent-soft)] text-[var(--accent-text)]" : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                )}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
