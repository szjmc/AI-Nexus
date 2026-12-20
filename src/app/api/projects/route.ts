import { progress as summarize, stage, type Task } from "@/lib/project-studio";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { projects, projectTasks, projectProgress } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { getActiveOrDemoUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user, isDemoPreview } = await getActiveOrDemoUser(true);
    const [list, tasks, progress] = await Promise.all([
      db.select().from(projects).orderBy(asc(projects.sortOrder)),
      db
        .select()
        .from(projectTasks)
        .orderBy(asc(projectTasks.phaseOrder), asc(projectTasks.taskOrder)),
      user
        ? db
            .select()
            .from(projectProgress)
            .where(eq(projectProgress.userId, user.id))
        : Promise.resolve([]),
    ]);

    const progMap = new Map(progress.map((p) => [p.taskId, p]));
    return NextResponse.json({
      isDemoPreview,
      projects: list.map((p) => {
        const pTasks = tasks.filter((t) => t.projectId === p.id);
        const states = pTasks
          .map((t) => ({
            title: t.title,
            status: (progMap.get(t.id)?.status ?? "todo") as Task["status"],
          }))
          .sort((a, b) => stage(a.title) - stage(b.title));
        const lastStudy = Math.max(
          0,
          ...pTasks.map((t) => progMap.get(t.id)?.updatedAt.getTime() ?? 0),
        );
        return {
          ...p,
          ...summarize(states),
          lastStudy: lastStudy ? new Date(lastStudy) : null,
        };
      }),
    });
  } catch (err) {
    console.error("[GET /api/projects]", err);
    return NextResponse.json({ error: "加载实战项目失败" }, { status: 500 });
  }
}
