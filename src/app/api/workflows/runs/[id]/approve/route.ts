import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { workflowRuns } from "@/db/schema";
import { eq } from "drizzle-orm";
import { executeWorkflowGraph, type WfNode, type WfEdge, type WfLogEntry } from "@/lib/engines/workflow-engine";
import { getCurrentUser, recordAudit } from "@/lib/auth";

const approveSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  comment: z.string().max(400).optional().default(""),
  nodes: z.array(z.record(z.string(), z.unknown())).optional(),
  edges: z.array(z.record(z.string(), z.unknown())).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const runId = Number(id);
    if (!Number.isInteger(runId) || runId <= 0) {
      return NextResponse.json({ error: "无效的运行 ID" }, { status: 400 });
    }
    const parsed = approveSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "参数错误" }, { status: 400 });

    const run = (await db.select().from(workflowRuns).where(eq(workflowRuns.id, runId)).limit(1))[0];
    if (!run) return NextResponse.json({ error: "运行记录不存在" }, { status: 404 });
    if (run.status !== "waiting_approval" || !run.pendingApprovalNode) {
      return NextResponse.json({ error: "该运行记录当前不处于待审批状态" }, { status: 409 });
    }

    const snap = (run.stateJson._graphSnapshot as { nodes?: unknown[]; edges?: unknown[] }) || {};
    const nodes = (parsed.data.nodes ?? snap.nodes ?? []) as unknown as WfNode[];
    const edges = (parsed.data.edges ?? snap.edges ?? []) as unknown as WfEdge[];

    const result = executeWorkflowGraph(nodes, edges, run.inputJson, {
      state: run.stateJson,
      logs: run.logsJson as unknown as WfLogEntry[],
      approvalNodeId: run.pendingApprovalNode,
      decision: parsed.data.decision,
      comment: parsed.data.comment,
    });

    const [updated] = await db
      .update(workflowRuns)
      .set({
        status: result.status,
        stateJson: result.state,
        logsJson: result.logs as unknown as Record<string, unknown>[],
        pendingApprovalNode: result.pendingApprovalNode,
        durationMs: run.durationMs + result.durationMs,
        updatedAt: new Date(),
      })
      .where(eq(workflowRuns.id, runId))
      .returning();

    const user = await getCurrentUser();
    await recordAudit(user?.id ?? null, `workflow:approval_${parsed.data.decision}`, "workflow_run", runId, {
      comment: parsed.data.comment,
    });

    return NextResponse.json({ run: updated, result });
  } catch (err) {
    console.error("[POST /api/workflows/runs/[id]/approve]", err);
    return NextResponse.json({ error: "审批恢复失败" }, { status: 500 });
  }
}
