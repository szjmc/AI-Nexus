import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { workflowRuns } from "@/db/schema";
import { executeWorkflowGraph, type WfNode, type WfEdge } from "@/lib/engines/workflow-engine";
import { getCurrentUser, recordAudit } from "@/lib/auth";

const execSchema = z.object({
  workflowId: z.number().int().positive().optional(),
  workflowName: z.string().max(120).optional().default("未命名工作流"),
  nodes: z.array(z.record(z.string(), z.unknown())),
  edges: z.array(z.record(z.string(), z.unknown())),
  query: z.string().min(1, "请输入测试输入").max(2000),
});

export async function POST(req: Request) {
  try {
    const parsed = execSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    const d = parsed.data;
    const user = await getCurrentUser();

    const result = executeWorkflowGraph(
      d.nodes as unknown as WfNode[],
      d.edges as unknown as WfEdge[],
      { query: d.query, _graphSnapshot: { nodes: d.nodes, edges: d.edges } }
    );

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

    return NextResponse.json({ run: saved, result });
  } catch (err) {
    console.error("[POST /api/workflows/execute]", err);
    return NextResponse.json({ error: "执行工作流失败" }, { status: 500 });
  }
}
