import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { projectProgress, projectTasks } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";

const schema = z.object({
  taskId: z.number().int().positive(),
  status: z.enum(["todo", "in_progress", "paused", "done"]),
  notes: z.string().max(1000).optional(),
  submissionLink: z.string().max(300).optional(),
});

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    if (!user)
      return NextResponse.json(
        { error: "请先登录以保存项目实战进度" },
        { status: 401 },
      );
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success)
      return NextResponse.json({ error: "参数无效" }, { status: 400 });
    const d = parsed.data;

    const task = (
      await db
        .select()
        .from(projectTasks)
        .where(eq(projectTasks.id, d.taskId))
        .limit(1)
    )[0];
    if (!task)
      return NextResponse.json({ error: "任务不存在" }, { status: 404 });

    const existing = (
      await db
        .select()
        .from(projectProgress)
        .where(
          and(
            eq(projectProgress.userId, user.id),
            eq(projectProgress.taskId, task.id),
          ),
        )
        .limit(1)
    )[0];

    let saved;
    if (existing) {
      [saved] = await db
        .update(projectProgress)
        .set({
          status: d.status,
          notes: d.notes ?? existing.notes,
          submissionLink: d.submissionLink ?? existing.submissionLink,
          updatedAt: new Date(),
        })
        .where(eq(projectProgress.id, existing.id))
        .returning();
    } else {
      [saved] = await db
        .insert(projectProgress)
        .values({
          userId: user.id,
          projectId: task.projectId,
          taskId: task.id,
          status: d.status,
          notes: d.notes ?? "",
          submissionLink: d.submissionLink ?? "",
        })
        .returning();
    }

    return NextResponse.json({ progress: saved });
  } catch (err) {
    console.error("[POST /api/projects/progress]", err);
    return NextResponse.json({ error: "更新任务进度失败" }, { status: 500 });
  }
}
