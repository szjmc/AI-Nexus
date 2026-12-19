"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { KnowledgeGraphWorkbench } from "@/components/knowledge/knowledge-graph-workbench";

function GraphPageContent() {
  const params = useSearchParams();
  return <KnowledgeGraphWorkbench mode="full" initialFocus={params.get("focus") ?? ""} initialPath={params.get("path") ?? ""} />;
}

export default function GraphPage() {
  return <Suspense fallback={<div className="flex min-h-[calc(100vh-3.5rem)] items-center justify-center text-xs text-[var(--text-muted)]">正在载入 Knowledge Explorer…</div>}>
    <GraphPageContent />
  </Suspense>;
}
