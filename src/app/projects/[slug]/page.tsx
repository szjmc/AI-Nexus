"use client";
import { RuntimeDesign } from "@/components/runtime/design";

import { localDetail, saveLocal } from "@/runtime/catalog";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useApp } from "@/components/providers";
import { DIFFICULTY_META } from "@/lib/utils";
import {
  sections,
  stage,
  progress,
  type Section,
  type Detail,
  type Task,
} from "@/lib/project-studio";
import { SqlSession } from "@/components/projects/sql";
import { Studio, type Selection } from "@/components/projects/context";
import { Bar } from "@/components/projects/preview";
import { Overview, Requirements, Diagram } from "@/components/projects/maps";
import { Database, Code, Api } from "@/components/projects/tools";
import {
  Deployment,
  Incidents,
  Tasks,
  Interview,
} from "@/components/projects/practice";
import { Product } from "@/components/runtime/product";
import { RuntimeTools } from "@/components/runtime/console";
import {
  RuntimeProvider,
  Alerts,
  RuntimeBar,
  Recent,
} from "@/components/runtime/context";
import { Engineering, Evidence } from "@/components/projects/engineering";
const extra: Section[] = [
  "brief",
  "design",
  "postgres",
  "contract",
  "source",
  "verify",
  "fault",
  "coach",
];
const groups: [string, Section[]][] = [
  ["项目首页", ["overview"]],
  ["产品体验", ["product"]],
  ["业务设计", ["workflow", "brief", "prd"]],
  [
    "技术设计",
    [
      "runtime",
      "design",
      "postgres",
      "contract",
      "architecture",
      "database",
      "api",
    ],
  ],
  ["工程实现", ["execution", "debug", "source", "code"]],
  ["测试与运维", ["records", "verify", "fault", "deploy", "incidents"]],
  ["学习与面试", ["tasks", "coach", "interview"]],
];
const pages = {
  workflow: RuntimeDesign,
  runtime: RuntimeDesign,
  debug: RuntimeDesign,
  execution: RuntimeTools,
  records: RuntimeTools,
  product: Product,
  brief: Engineering,
  design: Engineering,
  postgres: Engineering,
  contract: Engineering,
  source: Engineering,
  verify: Engineering,
  fault: Engineering,
  coach: Engineering,
  overview: Overview,
  prd: Requirements,
  architecture: Diagram,
  database: Database,
  api: Api,
  code: Code,
  deploy: Deployment,
  incidents: Incidents,
  tasks: Tasks,
  interview: Interview,
};
export default function ProjectPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user, authLoading } = useApp();
  if (authLoading) return <p className="pad">正在检查本机身份…</p>;
  return <Workspace key={slug + ":" + (user?.id ?? "guest")} slug={slug} />;
}
function Workspace({ slug }: { slug: string }) {
  const { user, setAssistantContext, toast } = useApp();
  const [data, set] = useState<Detail>();
  const [error, fail] = useState("");
  const [view, show] = useState<Section>("overview");
  const [visited, visit] = useState<Section[]>([]);
  const [sel, select] = useState<Selection>({
    feature: "ask",
    layer: 0,
    table: 0,
    api: 0,
    code: 4,
    component: 0,
  });
  useEffect(() => {
    function sync() {
      select((old) => ({
        ...old,
        feature: new URLSearchParams(location.search).get("feature") || "ask",
      }));
      const key = new URLSearchParams(location.search).get("view") as Section;
      const v =
        Object.hasOwn(sections, key) &&
        (!extra.includes(key) || slug === "enterprise-knowledge-rag")
          ? key
          : "overview";
      show(v);
      visit((old) => (old.includes(v) ? old : [...old, v]));
    }
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [slug]);
  useEffect(() => {
    let alive = true;
    const load = user
      ? fetch("/api/projects/" + encodeURIComponent(slug), {
          cache: "no-store",
        })
          .then(async (r) => {
            const d = await r.json();
            if (!r.ok) throw Error(d.error);
            return d;
          })
          .catch(() => localDetail(slug, user.id))
      : localDetail(slug);
    load
      .then((d) => {
        if (!alive) return;
        d.tasks.sort((a: Task, b: Task) => stage(a.title) - stage(b.title));
        set(d);
        setAssistantContext({
          type: "project",
          slug,
          title: d.project.title,
          snippet: d.project.summary,
        });
      })
      .catch((e) => {
        if (alive) fail(e.message);
      });
    return () => {
      alive = false;
    };
  }, [slug, setAssistantContext, user]);
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(
      ".ps .spaces [aria-current]",
    );
    if (el?.parentElement) el.parentElement.scrollLeft = el.offsetLeft - 24;
    document.querySelector(".ps .panel:not([hidden])")?.scrollTo(0, 0);
  }, [view, sel.feature, slug]);
  if (error)
    return (
      <div className="pad error">
        {error} <Link href="/projects">返回项目列表</Link>
      </div>
    );
  if (!data)
    return (
      <div className="pad" role="status">
        正在加载项目…
      </div>
    );
  const { project: p, tasks } = data;
  const visible = groups
    .map(([name, items]) => ({
      name,
      items: items.filter((x) => p.code === "PRJ-01" || !extra.includes(x)),
    }))
    .filter((g) => g.items.length);
  const current = visible.find((g) => g.items.includes(view)) ?? visible[0];
  function go(v: Section, change: Partial<Selection> = {}) {
    const url = new URL(location.href);
    url.searchParams.set("view", v);
    if (change.feature) url.searchParams.set("feature", change.feature);
    if (url.href !== location.href) history.pushState(null, "", url);
    select((prev) => ({ ...prev, ...change }));
    show(v);
    visit((old) => (old.includes(v) ? old : [...old, v]));
  }
  async function save(task: Task) {
    try {
      if (!user || task.id < 0) {
        const updatedAt = await saveLocal(slug, task, user?.id);
        set(
          (prev) =>
            prev && {
              ...prev,
              tasks: prev.tasks.map((t) =>
                t.id === task.id ? { ...task, updatedAt } : t,
              ),
            },
        );
        toast("任务已保存在此浏览器", "success");
        return true;
      }
      const res = await fetch("/api/projects/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taskId: task.id,
          status: task.status,
          notes: task.notes,
          submissionLink: task.submissionLink,
        }),
      });
      const d = await res.json();
      if (!res.ok) throw Error(d.error);
      set(
        (prev) =>
          prev && {
            ...prev,
            tasks: prev.tasks.map((t) =>
              t.id === task.id
                ? { ...task, updatedAt: d.progress.updatedAt }
                : t,
            ),
          },
      );
      toast("任务与笔记已保存", "success");
      return true;
    } catch (e) {
      toast(String(e), "error");
      return false;
    }
  }
  const stats = progress(tasks);
  return (
    <Studio.Provider
      value={{
        ...data,
        ...sel,
        go,
        view,
        save,
        scope: "studio:" + p.id + ":" + (user?.id ?? "guest"),
      }}
    >
      <RuntimeProvider>
        <Evidence>
          <SqlSession>
            <div className="workspace">
              <div className="head">
                <div className="row justify-between">
                  <div className="row">
                    <Link className="brand" href="/projects">
                      ← 项目
                    </Link>
                    <small>{p.code}</small>
                    <h1>{p.title}</h1>
                    <small>
                      {p.industry} · {DIFFICULTY_META[p.difficulty]?.label}
                    </small>
                  </div>
                  <RuntimeBar />
                  <div className="min-w-44">
                    <strong>
                      {data.isDemoPreview ? "本机" : "自评"} ·{" "}
                      {stats.currentPhase} · {stats.progressPct}%
                    </strong>{" "}
                    <small>
                      {stats.doneTasks}/{tasks.length}
                    </small>
                    <Bar pct={stats.progressPct} />
                  </div>
                </div>
                <details className="mt-2" key={view}>
                  <summary className="text-sm">
                    项目简介与指标 {data.isDemoPreview ? " · 本机进度" : ""}
                  </summary>
                  <p>{p.summary}</p>
                  <div className="row mt-2">
                    {p.specJson.targetMetrics.map((m) => (
                      <span className="tag" key={m.label}>
                        {m.kind} · {m.label} <b>{m.value}</b>
                      </span>
                    ))}
                    <span className="tag">
                      理论估算 · 学时 {p.estimatedHours} h
                    </span>
                    <small>生产实测 · 未提供</small>
                  </div>
                </details>
              </div>
              <Alerts />
              <nav className="spaces" aria-label="工作空间">
                {visible.map((g) => (
                  <button
                    key={g.name}
                    aria-current={g === current ? "page" : undefined}
                    onClick={() => go(g.items[0])}
                  >
                    {g.name}
                  </button>
                ))}
              </nav>
              <div
                className={
                  current.items.length > 1 ? "body" : "body standalone"
                }
              >
                {current.items.length > 1 && (
                  <nav className="rail" aria-label="项目工作区">
                    {current.items.map((v, i) => (
                      <a
                        key={v}
                        href={"?view=" + v}
                        aria-current={view === v ? "page" : undefined}
                        onClick={(e) => {
                          if (!e.ctrlKey && !e.metaKey) {
                            e.preventDefault();
                            go(v);
                          }
                        }}
                      >
                        <small className="font-mono">
                          {String(i + 1).padStart(2, "0")}
                        </small>
                        {sections[v]}
                      </a>
                    ))}
                  </nav>
                )}
                {visited.map((v) => {
                  const Page = pages[v];
                  return (
                    <section
                      className="panel"
                      aria-label={sections[v]}
                      key={v}
                      hidden={view !== v}
                    >
                      {(!extra.includes(v) &&
                        ![
                          "product",
                          "execution",
                          "records",
                          "runtime",
                          "workflow",
                          "debug",
                        ].includes(v)) ||
                      view === v ? (
                        <>
                          {(v === "overview" || v === "tasks") && (
                            <div className="mb-4">
                              <Recent tasks={v === "tasks"} />
                            </div>
                          )}
                          <Page page={v} />
                        </>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            </div>
          </SqlSession>
        </Evidence>
      </RuntimeProvider>
    </Studio.Provider>
  );
}
