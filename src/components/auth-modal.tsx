"use client";

import React, { useEffect, useRef, useState } from "react";
import { X, Loader2, ShieldCheck } from "lucide-react";
import { useApp } from "./providers";
import { BrandLogo } from "./top-nav";

export function AuthModal() {
  const { authOpen, setAuthOpen, setUser, toast } = useApp();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!authOpen) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLInputElement>("input")?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setAuthOpen(false);
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
      )).filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dialog.contains(document.activeElement) || (event.shiftKey && document.activeElement === first)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [authOpen, setAuthOpen]);

  if (!authOpen) return null;

  const submitLogin = async (idVal: string, pwVal: string) => {
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: idVal, password: pwVal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "登录失败");
        return;
      }
      setUser(data.user);
      setAuthOpen(false);
      toast(`欢迎回来，${data.user.displayName}`, "success");
    } catch {
      setError("网络请求失败");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === "login") {
      await submitLogin(identifier, password);
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, username, displayName: displayName || username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "注册失败");
        return;
      }
      setUser(data.user);
      setAuthOpen(false);
      toast(`账号注册成功，欢迎加入 AI Nexus`, "success");
    } catch {
      setError("网络请求失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="nx-backdrop fixed inset-0 z-[85] flex items-center justify-center px-4" onClick={() => setAuthOpen(false)}>
      <div
        ref={dialogRef}
        role="dialog"
        tabIndex={-1}
        aria-modal="true"
        aria-label={tab === "login" ? "账号登录" : "注册新账号"}
        className="nx-overlay max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto p-6 shadow-md"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <BrandLogo />
          <button type="button" onClick={() => setAuthOpen(false)} aria-label="关闭登录窗口" className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-subtle)] p-1 mb-4">
          <button
            type="button"
            onClick={() => { setTab("login"); setError(""); }}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${tab === "login" ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-card" : "text-[var(--text-muted)]"}`}
          >
            账号登录
          </button>
          <button
            type="button"
            onClick={() => { setTab("register"); setError(""); }}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors ${tab === "register" ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-card" : "text-[var(--text-muted)]"}`}
          >
            注册新账号
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {tab === "login" ? (
            <>
              <div>
                <label htmlFor="auth-identifier" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">邮箱或用户名</label>
                <input
                  id="auth-identifier"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="demo@ainexus.dev"
                  className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="auth-login-password" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">密码</label>
                <input
                  id="auth-login-password"
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="请输入密码"
                  className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">邮箱</label>
                <input
                  id="auth-email"
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="auth-username" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">用户名</label>
                  <input
                    id="auth-username"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="zhangsan"
                    className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="auth-display-name" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">显示昵称</label>
                  <input
                    id="auth-display-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="张工程师"
                    className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="auth-register-password" className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">密码（至少 6 位）</label>
                <input
                  id="auth-register-password"
                  required
                  type="password"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="设置登录密码"
                  className="w-full rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            </>
          )}

          {error && <p role="alert" className="nx-state-error rounded-md border px-3 py-1.5 text-xs">{error}</p>}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[var(--accent)] py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {tab === "login" ? "登录" : "创建账号"}
          </button>
        </form>

        <div className="mt-4 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" /> 快速体验演示账号（密码经 scrypt 加盐哈希）
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => submitLogin("demo@ainexus.dev", "Demo1234!")}
              className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-[11px] hover:border-[var(--accent)] transition-colors"
            >
              <div className="font-medium text-[var(--text-primary)]">学习者 (Demo)</div>
              <div className="font-mono text-[10px] text-[var(--text-muted)]">demo@ainexus.dev</div>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => submitLogin("admin@ainexus.dev", "Admin123!")}
              className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-left text-[11px] hover:border-[var(--accent)] transition-colors"
            >
              <div className="font-medium text-[var(--text-primary)]">管理员 (Admin/CMS)</div>
              <div className="font-mono text-[10px] text-[var(--text-muted)]">admin@ainexus.dev</div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
