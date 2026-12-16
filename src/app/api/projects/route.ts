import { NextResponse } from "next/server";
import { db } from "@/db";
import { projects, projectTasks, projectProgress } from "@/db/schema";
import { asc, eq } from "drizzle-orm";
import { getActiveOrDemoUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { user } = await getActiveOrDemoUser(true);
    const [list, tasks, progress] = await Promise.all([
      db.select().from(projects).orderBy(asc(projects.sortOrder)),
      db.select().from(projectTasks).orderBy(asc(projectTasks.phaseOrder), asc(projectTasks.taskOrder)),
      user ? db.select().from(projectProgress).where(eq(projectProgress.userId, user.id)) : Promise.resolve([]),
    ]);

    const progMap = new Map(progress.map((p) => [p.taskId, p]));
    return NextResponse.json({
      projects: list.map((p) => {
        const pTasks = tasks.filter((t) => t.projectId === p.id);
        const doneCount = pTasks.filter((t) => progMap.get(t.id)?.status === "done").length;
        return {
          ...p,
          totalTasks: pTasks.length,
          doneTasks: doneCount,
          progressPct: pTasks.length > 0 ? Math.round((doneCount / pTasks.length) * 100) : 0,
        };
      }),
    });
  } catch (err) {
    console.error("[GET /api/projects]", err);
    return NextResponse.json({ error: "加载实战项目失败" }, { status: 500 });
  }
}
