"use client";

import { useEffect, useRef } from "react";
import { useApp } from "@/components/providers";

export interface ExperimentRunRecord {
  id: number;
  title: string;
  experimentSlug: string;
  experimentName: string;
  mode: string;
  durationMs: number;
  createdAt: string;
  configJson: Record<string, unknown>;
  inputJson: Record<string, unknown>;
  outputJson: Record<string, unknown>;
  metricsJson: Record<string, unknown>;
}

/** Loads a saved run requested with ?restoreRun=<id>, then applies its saved inputs/config in the lab. */
export function useExperimentRunRestore(
  experimentSlug: string,
  applyRun: (run: ExperimentRunRecord) => void,
): void {
  const { toast } = useApp();
  const applyRunRef = useRef(applyRun);

  useEffect(() => {
    applyRunRef.current = applyRun;
  }, [applyRun]);

  useEffect(() => {
    const runId = new URLSearchParams(window.location.search).get("restoreRun");
    if (!runId) return;
    const controller = new AbortController();
    fetch(`/api/experiments/runs?id=${encodeURIComponent(runId)}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 401 ? "请登录后恢复实验记录" : "实验记录不存在或无权访问");
        return response.json();
      })
      .then((data: { run?: ExperimentRunRecord }) => {
        if (controller.signal.aborted) return;
        if (!data.run || data.run.experimentSlug !== experimentSlug) {
          toast("该记录不属于当前实验室，未加载任何内容", "error");
          return;
        }
        applyRunRef.current(data.run);
        toast(`已恢复「${data.run.title}」的输入与配置`, "success");
        const url = new URL(window.location.href);
        url.searchParams.delete("restoreRun");
        window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) toast(error instanceof Error ? error.message : "恢复实验记录失败", "error");
      });
    return () => controller.abort();
  }, [experimentSlug, toast]);
}
