"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import type { AuthUser } from "@/lib/types";

export interface AssistantContextInfo {
  type: string;
  slug?: string | null;
  title?: string;
  snippet?: string;
}

interface AppContextValue {
  user: AuthUser | null;
  authLoading: boolean;
  refreshUser: () => Promise<void>;
  setUser: (u: AuthUser | null) => void;
  logout: () => Promise<void>;
  theme: "light" | "dark";
  toggleTheme: () => void;
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  authOpen: boolean;
  setAuthOpen: (v: boolean) => void;
  assistantOpen: boolean;
  setAssistantOpen: (v: boolean) => void;
  assistantContext: AssistantContextInfo;
  setAssistantContext: (ctx: AssistantContextInfo) => void;
  pendingPrompt: { text: string; mode?: "explain" | "formula" | "debug" | "compare" | "socratic" | "interview" } | null;
  clearPendingPrompt: () => void;
  askAssistant: (text: string, mode?: "explain" | "formula" | "debug" | "compare" | "socratic" | "interview") => void;
  toast: (msg: string, tone?: "info" | "success" | "error") => void;
}

const AppContext = createContext<AppContextValue | null>(null);

// A notification only invalidates the current session. Never trust a peer tab
// to supply an identity, or transmit a user, cookie or Runtime credential.
export function listenForSessionChanges(onChange: () => void) {
  const key = "ai-nexus-auth-change";
  try {
    const channel = new BroadcastChannel(key);
    channel.onmessage = onChange;
    return {
      notify: () => channel.postMessage("refresh"),
      close: () => channel.close(),
    };
  } catch {
    const receive = (event: StorageEvent) => {
      if (event.key === key) onChange();
    };
    window.addEventListener("storage", receive);
    return {
      notify() {
        try {
          localStorage.setItem(key, String(Date.now()) + "-" + String(Math.random()));
        } catch {
          // If storage is blocked, the focus/visibility check still runs.
        }
      },
      close: () => window.removeEventListener("storage", receive),
    };
  }
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [user, updateUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const sessionEvents = useRef<ReturnType<typeof listenForSessionChanges> | null>(null);
  const checkingUser = useRef<AbortController | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [searchOpen, setSearchOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantContext, setAssistantContext] = useState<AssistantContextInfo>({ type: "global" });
  const [pendingPrompt, setPendingPrompt] = useState<AppContextValue["pendingPrompt"]>(null);
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: string }[]>([]);

  const toast = useCallback((msg: string, tone: "info" | "success" | "error" = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, msg, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const setUser = useCallback((next: AuthUser | null) => {
    checkingUser.current?.abort();
    updateUser(next);
    setAuthLoading(false);
    sessionEvents.current?.notify();
  }, []);

  const refreshUser = useCallback(async () => {
    checkingUser.current?.abort();
    const check = checkingUser.current = new AbortController();
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store", signal: check.signal });
      if (!res.ok && res.status !== 401 && res.status !== 403) return;
      const next: AuthUser | null = res.ok ? (await res.json()).user ?? null : null;
      if (!check.signal.aborted) {
        // A routine focus check should not reset open forms or projects.
        updateUser(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
      }
    } catch {
      // Keep local Demo work available if the site is offline.
    } finally {
      if (!check.signal.aborted) setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    const result = await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    if (!result?.ok) {
      toast("退出失败，请检查网络后重试", "error");
      return;
    }
    setUser(null);
    toast("已安全退出登录", "info");
  }, [setUser, toast]);

  useEffect(() => {
    const events = sessionEvents.current = listenForSessionChanges(() => {
      // Drop the previous RuntimeRoot and abort its requests immediately,
      // including when a server refresh is slow or fails.
      updateUser(null);
      setAuthLoading(true);
      void refreshUser();
    });
    let refreshTimer: number;
    const checkVisible = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => { void refreshUser(); }, 0);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) checkVisible();
    };
    window.addEventListener("focus", checkVisible);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", checkVisible);
    refreshTimer = window.setTimeout(() => { void refreshUser(); }, 0);
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem("ai-nexus-theme");
      } catch {
        // Storage can be disabled; in that case keep following the OS preference.
      }
      const next: "light" | "dark" = saved === "light" || saved === "dark"
        ? saved
        : media.matches ? "dark" : "light";
      root.classList.toggle("dark", next === "dark");
      root.dataset.theme = next;
      setTheme(next);
    };
    syncTheme();
    const onSystemThemeChange = () => {
      try {
        if (localStorage.getItem("ai-nexus-theme")) return;
      } catch {
        // Fall through to sync with the system preference.
      }
      syncTheme();
    };
    media.addEventListener("change", onSystemThemeChange);

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(refreshTimer);
      events.close();
      sessionEvents.current = null;
      checkingUser.current?.abort();
      window.removeEventListener("focus", checkVisible);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", checkVisible);
      media.removeEventListener("change", onSystemThemeChange);
      window.removeEventListener("keydown", onKey);
    };
  }, [refreshUser]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      const root = document.documentElement;
      root.classList.toggle("dark", next === "dark");
      root.dataset.theme = next;
      try {
        localStorage.setItem("ai-nexus-theme", next);
      } catch {
        // The in-memory choice still applies for this session.
      }
      return next;
    });
  }, []);

  const askAssistant = useCallback(
    (text: string, mode?: "explain" | "formula" | "debug" | "compare" | "socratic" | "interview") => {
      setPendingPrompt({ text, mode });
      setAssistantOpen(true);
    },
    []
  );

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        refreshUser,
        setUser,
        logout,
        theme,
        toggleTheme,
        searchOpen,
        setSearchOpen,
        authOpen,
        setAuthOpen,
        assistantOpen,
        setAssistantOpen,
        assistantContext,
        setAssistantContext,
        pendingPrompt,
        clearPendingPrompt: () => setPendingPrompt(null),
        askAssistant,
        toast,
      }}
    >
      {children}
      {/* Toast stack */}
      <div className="fixed bottom-4 right-4 z-[90] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-md border px-3.5 py-2 text-xs font-medium shadow-sm transition-all ${
              t.tone === "success"
                ? "border-[color-mix(in_srgb,var(--success)_28%,transparent)] bg-[var(--success-soft)] text-[var(--success)]"
                : t.tone === "error"
                ? "border-[color-mix(in_srgb,var(--danger)_28%,transparent)] bg-[var(--danger-soft)] text-[var(--danger)]"
                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)]"
            }`}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProviders");
  return ctx;
}
