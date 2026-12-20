import { PROJECTS_SEED } from "@/db/seed-data/projects";
import {
  progress,
  supplemental,
  stage,
  type Project,
  type Task,
} from "@/lib/project-studio";
import { vault } from "./storage";
// Fallback identifies platform tasks by their stable course titles, never by synthetic platform IDs.
const catalog = PROJECTS_SEED.map(({ tasks, ...item }, i) => {
  const project = { ...item, id: -i - 1 } as Project;
  const all = [
    ...tasks,
    ...supplemental(
      project,
      tasks.map((t) => t.title),
    ),
  ];
  const entries: Task[] = all.map((t, j) => ({
    ...t,
    id: -(100 * (i + 1) + j),
    notes: "",
    status: "todo",
  }));
  entries.sort((a, b) => stage(a.title) - stage(b.title));
  return { project, tasks: entries, isDemoPreview: true };
});
export function course(slug: string) {
  const match = catalog.find((c) => c.project.slug === slug);
  if (!match) throw Error("没有对应项目");
  return match;
}

type Notes = Record<
  string,
  Pick<Task, "notes" | "status" | "submissionLink" | "updatedAt">
>;
const key = (slug: string, owner?: number) =>
  (owner ? "user:" + owner : "guest") + ":learning:" + slug;
export async function saveLocal(slug: string, t: Task, owner?: number) {
  const updatedAt = new Date().toISOString();
  if (t.notes.length > 1000 || String(t.submissionLink ?? "").length > 300)
    throw Error("请缩短笔记或链接");
  await vault<Notes>(key(slug, owner), (prev) => ({
    ...prev,
    [t.title]: {
      status: t.status,
      notes: t.notes,
      submissionLink: t.submissionLink,
      updatedAt,
    },
  }));
  return updatedAt;
}
export async function localDetail(slug: string, owner?: number) {
  const detail = course(slug);
  const notes = await vault<Notes>(key(slug, owner)).catch(() => undefined);
  return {
    ...detail,
    tasks: detail.tasks.map((t) => ({ ...t, ...notes?.[t.title] })),
  };
}
export async function localList(owner?: number) {
  const projects = await Promise.all(
    catalog.map(async ({ project }) => {
      const { tasks } = await localDetail(project.slug, owner);
      return {
        ...project,
        ...progress(tasks),
        lastStudy:
          tasks
            .map((t) => t.updatedAt ?? "")
            .sort()
            .at(-1) || null,
      };
    }),
  );
  return { projects, isDemoPreview: true };
}
