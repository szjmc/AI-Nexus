import { NextResponse } from "next/server";
import { db } from "@/db";
import { projects, projectTasks, projectProgress } from "@/db/schema";
import { asc, eq, and } from "drizzle-orm";
import { getActiveOrDemoUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const project = (
      await db.select().from(projects).where(eq(projects.slug, slug)).limit(1)
    )[0];
    if (!project)
      return NextResponse.json({ error: "项目不存在" }, { status: 404 });

    const { user, isDemoPreview } = await getActiveOrDemoUser(true);
    const [tasks, progress] = await Promise.all([
      db
        .select()
        .from(projectTasks)
        .where(eq(projectTasks.projectId, project.id))
        .orderBy(asc(projectTasks.phaseOrder), asc(projectTasks.taskOrder)),
      user
        ? db
            .select()
            .from(projectProgress)
            .where(
              and(
                eq(projectProgress.userId, user.id),
                eq(projectProgress.projectId, project.id),
              ),
            )
        : Promise.resolve([]),
    ]);

    const progMap = new Map(progress.map((p) => [p.taskId, p]));
    return NextResponse.json({
      project,
      isDemoPreview,
      tasks: tasks.map((t) => ({
        ...t,
        status: progMap.get(t.id)?.status ?? "todo",
        updatedAt: progMap.get(t.id)?.updatedAt,
        notes: progMap.get(t.id)?.notes ?? "",
        submissionLink: progMap.get(t.id)?.submissionLink ?? "",
      })),
    });
  } catch (err) {
    console.error("[GET /api/projects/[slug]]", err);
    return NextResponse.json({ error: "加载项目详情失败" }, { status: 500 });
  }
}
