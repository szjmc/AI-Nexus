import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono, Noto_Sans_SC } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/providers";
import { TopNav } from "@/components/top-nav";
import { GlobalSearchModal } from "@/components/global-search";
import { AuthModal } from "@/components/auth-modal";
import { AssistantDrawer } from "@/components/assistant-drawer";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

const notoSC = Noto_Sans_SC({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-noto-sc",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AI Nexus — 人工智能技术知识库与交互式实战平台",
  description:
    "覆盖数学基础、机器学习、深度学习、LLM、RAG、Agent、MCP、Skills、模型微调与推理部署的体系化 AI 技术知识库与交互式算法实验平台。",
};

const themeScript = `(function(){try{var t=localStorage.getItem('ai-nexus-theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="zh-CN"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrains.variable} ${notoSC.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen font-sans antialiased bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <AppProviders>
          <TopNav />
          <main className="min-h-[calc(100vh-3.5rem)]">{children}</main>
          <GlobalSearchModal />
          <AuthModal />
          <AssistantDrawer />
        </AppProviders>
      </body>
    </html>
  );
}
