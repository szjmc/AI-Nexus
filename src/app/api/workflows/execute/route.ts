import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { workflowRuns } from "@/db/schema";
import {
  createWorkflowStepper,
  executeWorkflowGraph,
  type WfNode,
  type WfEdge,
  type WfExecutionResult,
} from "@/lib/engines/workflow-engine";
import { getCurrentUser, recordAudit } from "@/lib/auth";

const execSchema = z.object({
  workflowId: z.number().int().positive().optional(),
  workflowName: z.string().max(120).optional().default("未命名工作流"),
  nodes: z.array(z.record(z.string(), z.unknown())).max(100),
  edges: z.array(z.record(z.string(), z.unknown())).max(200),
  query: z.string().trim().min(1, "请输入测试输入").max(2000),
  stream: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  try {
    const parsed = execSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    const d = parsed.data;
    const user = await getCurrentUser();
    const nodes = d.nodes as unknown as WfNode[];
    const edges = d.edges as unknown as WfEdge[];
    const visibleState = (state: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(state).filter(([key]) => key !== "_graphSnapshot"));

    const persistResult = async (result: WfExecutionResult) => {
      const [saved] = await db
        .insert(workflowRuns)
        .values({
          workflowId: d.workflowId ?? null,
          userId: user?.id ?? null,
          workflowName: d.workflowName,
          status: result.status,
          inputJson: { query: d.query },
          stateJson: result.state,
          logsJson: result.logs as unknown as Record<string, unknown>[],
          pendingApprovalNode: result.pendingApprovalNode,
          durationMs: result.durationMs,
        })
        .returning();

      await recordAudit(user?.id ?? null, "workflow:execute", "workflow_run", saved.id, {
        status: result.status,
        steps: result.logs.length,
      });
      return saved;
    };

    if (d.stream) {
      const encoder = new TextEncoder();
      let cancelled = false;
      let stepper: ReturnType<typeof createWorkflowStepper> | null = null;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (event: unknown) => {
            if (!cancelled) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          };
          void (async () => {
            try {
              stepper = createWorkflowStepper(nodes, edges, {
                query: d.query,
                _graphSnapshot: { nodes: d.nodes, edges: d.edges },
              });
              send({ type: "run_started" });
              while (!cancelled) {
                const step = stepper.startNext();
                if (!step) break;
                if (step.phase === "waiting_approval") {
                  send({
                    type: "node_log",
                    log: step.log,
                    pendingApprovalNode: step.pendingApprovalNode,
                  });
                  break;
                }
                if (step.phase !== "started") break;

                send({
                  type: "node_started",
                  nodeId: step.node.id,
                  nodeType: step.node.data.nodeType,
                  label: step.node.data.label,
                });
                // Short pacing exists only so the real per-node computation is observable.
                // The engine's duration metric measures computation, not this presentation delay.
                await new Promise((resolve) => setTimeout(resolve, 140));
                if (cancelled) {
                  stepper.stop();
                  break;
                }

                const completed = stepper.completeCurrent();
                if (completed?.phase === "completed" || completed?.phase === "failed") {
                  send({
                    type: "node_log",
                    log: completed.log,
                    pendingApprovalNode: completed.pendingApprovalNode,
                  });
                }
                const currentResult = stepper.getResult();
                if (currentResult.status === "failed" || currentResult.status === "cancelled") break;
              }

              const result = stepper.getResult();
              const saved = await persistResult(result);
              send({
                type: "done",
                run: { id: saved.id },
                result: { ...result, state: visibleState(result.state) },
              });
              controller.close();
            } catch (err) {
              console.error("[POST /api/workflows/execute stream]", err);
              send({ type: "error", error: "执行工作流失败" });
              try { controller.close(); } catch { /* client may have cancelled */ }
            }
          })();
        },
        cancel() {
          cancelled = true;
          stepper?.stop();
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          "X-Content-Type-Options": "nosniff",
          "X-Accel-Buffering": "no",
        },
      });
    }

    const result = executeWorkflowGraph(
      nodes,
      edges,
      { query: d.query, _graphSnapshot: { nodes: d.nodes, edges: d.edges } }
    );
    const saved = await persistResult(result);
    return NextResponse.json({ run: saved, result });
  } catch (err) {
    console.error("[POST /api/workflows/execute]", err);
    return NextResponse.json({ error: "执行工作流失败" }, { status: 500 });
  }
}
