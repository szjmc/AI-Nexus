import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { workflows, workflowNodes, workflowEdges, workflowRuns } from "@/db/schema";
import { desc, eq, or } from "drizzle-orm";
import { getCurrentUser, recordAudit } from "@/lib/auth";
import { slugify } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    const list = user
      ? await db
          .select()
          .from(workflows)
          .where(or(eq(workflows.isTemplate, true), eq(workflows.userId, user.id)))
          .orderBy(desc(workflows.isTemplate), desc(workflows.updatedAt))
      : await db.select().from(workflows).where(eq(workflows.isTemplate, true)).orderBy(desc(workflows.updatedAt));

    const runs = await db.select().from(workflowRuns).orderBy(desc(workflowRuns.createdAt)).limit(15);
    return NextResponse.json({ workflows: list, runs });
  } catch (err) {
    console.error("[GET /api/workflows]", err);
    return NextResponse.json({ error: "加载工作流失败" }, { status: 500 });
  }
}

const saveSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().min(1, "请输入工作流名称").max(100),
  description: z.string().max(400).optional().default(""),
  category: z.string().max(50).optional().default("自定义"),
  nodesJson: z.array(z.record(z.string(), z.unknown())).default([]),
  edgesJson: z.array(z.record(z.string(), z.unknown())).default([]),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "请先登录后再保存自定义工作流" }, { status: 401 });
    const parsed = saveSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    const d = parsed.data;

    let saved;
    if (d.id) {
      const existing = (await db.select().from(workflows).where(eq(workflows.id, d.id)).limit(1))[0];
      if (!existing || (existing.userId !== user.id && user.roleCode !== "admin") || existing.isTemplate) {
        // Save as new copy instead of mutating template or other user's workflow
        const slug = `${slugify(d.name)}-${Date.now().toString(36)}`;
        [saved] = await db
          .insert(workflows)
          .values({
            userId: user.id,
            slug,
            name: d.name,
            description: d.description,
            category: d.category,
            isTemplate: false,
            nodesJson: d.nodesJson,
            edgesJson: d.edgesJson,
          })
          .returning();
      } else {
        [saved] = await db
          .update(workflows)
          .set({
            name: d.name,
            description: d.description,
            category: d.category,
            nodesJson: d.nodesJson,
            edgesJson: d.edgesJson,
            version: existing.version + 1,
            updatedAt: new Date(),
          })
          .where(eq(workflows.id, existing.id))
          .returning();
      }
    } else {
      const slug = `${slugify(d.name)}-${Date.now().toString(36)}`;
      [saved] = await db
        .insert(workflows)
        .values({
          userId: user.id,
          slug,
          name: d.name,
          description: d.description,
          category: d.category,
          isTemplate: false,
          nodesJson: d.nodesJson,
          edgesJson: d.edgesJson,
        })
        .returning();
    }

    // Sync normalized workflow_nodes and workflow_edges tables
    await db.delete(workflowNodes).where(eq(workflowNodes.workflowId, saved.id));
    await db.delete(workflowEdges).where(eq(workflowEdges.workflowId, saved.id));

    if (d.nodesJson.length > 0) {
      await db.insert(workflowNodes).values(
        d.nodesJson.map((n, idx) => {
          const data = (n.data as Record<string, unknown>) || {};
          const pos = (n.position as Record<string, unknown>) || {};
          return {
            workflowId: saved.id,
            nodeKey: String(n.id ?? `n${idx}`),
            nodeType: String(data.nodeType ?? "llm"),
            label: String(data.label ?? "Node"),
            positionX: Number(pos.x ?? 0),
            positionY: Number(pos.y ?? 0),
            configJson: (data.config as Record<string, unknown>) || {},
          };
        })
      );
    }
    if (d.edgesJson.length > 0) {
      await db.insert(workflowEdges).values(
        d.edgesJson.map((e, idx) => ({
          workflowId: saved.id,
          edgeKey: String(e.id ?? `e${idx}`),
          sourceKey: String(e.source ?? ""),
          targetKey: String(e.target ?? ""),
          label: String(e.label ?? ""),
          conditionExpr: String(((e.data as Record<string, unknown>) || {}).condition ?? ""),
        }))
      );
    }

    await recordAudit(user.id, "workflow:save", "workflow", saved.id, { name: saved.name });
    return NextResponse.json({ workflow: saved }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/workflows]", err);
    return NextResponse.json({ error: "保存工作流失败" }, { status: 500 });
  }
}
