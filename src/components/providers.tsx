"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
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

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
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

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setUser(data.user ?? null);
      }
    } catch {
      // ignore
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    toast("已安全退出登录", "info");
  }, [toast]);

  useEffect(() => {
    refreshUser();
    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [refreshUser]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      document.documentElement.classList.toggle("dark", next === "dark");
      try {
        localStorage.setItem("ai-nexus-theme", next);
      } catch {
        // ignore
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
            className={`pointer-events-auto rounded-lg border px-3.5 py-2 text-xs font-medium shadow-sm transition-all ${
              t.tone === "success"
                ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                : t.tone === "error"
                ? "border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-200"
                : "border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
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
