import { eq, sql } from "drizzle-orm";
import { db } from "./index";
import { projects, projectTasks } from "./schema";
import { supplemental, type Project } from "../lib/project-studio";

// Add only missing stages. Existing task IDs, notes and completion records stay intact.
export async function addProjectStages() {
  await db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE project_tasks IN SHARE ROW EXCLUSIVE MODE`);
    for (const row of await tx.select().from(projects)) {
      const tasks = await tx
        .select()
        .from(projectTasks)
        .where(eq(projectTasks.projectId, row.id));
      const additions = supplemental(
        row as unknown as Project,
        tasks.map((t) => t.title),
      );
      if (additions.length)
        await tx
          .insert(projectTasks)
          .values(additions.map((t) => ({ ...t, projectId: row.id })));
    }
  });
}
