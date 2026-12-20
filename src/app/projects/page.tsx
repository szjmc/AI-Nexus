"use client";
import { localList } from "@/runtime/catalog";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Grid2X2, List, Clock, ArrowUpRight, Search } from "lucide-react";
import { useApp } from "@/components/providers";
import { Bar, Preview } from "@/components/projects/preview";
import { DIFFICULTY_META } from "@/lib/utils";
import type { Listing } from "@/lib/project-studio";
const difficulty = (p: Listing) =>
  DIFFICULTY_META[p.difficulty]?.label ?? p.difficulty;
const state = (p: Listing) =>
  p.progressPct === 100 ? "已完成" : p.started ? "学习中" : "未开始";
const time = (p: Listing) =>
  p.estimatedHours <= 32
    ? "32 小时以内"
    : p.estimatedHours <= 48
      ? "33–48 小时"
      : "超过 48 小时";
const filters: Record<string, (p: Listing) => string[]> = {
  项目领域: (p) => [p.industry],
  难度: (p) => [difficulty(p)],
  学习状态: (p) => [state(p)],
  技术栈: (p) => p.stackJson,
  当前阶段: (p) => [p.currentPhase],
  学习时长: (p) => [time(p)],
};
export default function Explorer() {
  const { user } = useApp();
  const owner = user?.id;
  const [data, setData] = useState<{
    projects: Listing[];
    isDemoPreview: boolean;
  }>();
  const [error, fail] = useState(false);
  const [query, search] = useState("");
  const [compact, mode] = useState(false);
  const [criteria, set] = useState<Record<string, string>>({});
  const [sort, order] = useState("项目编号");
  useEffect(() => {
    let current = true;
    const load = owner
      ? fetch("/api/projects", { cache: "no-store" })
          .then(async (r) => {
            if (!r.ok) throw Error();
            return r.json();
          })
          .catch(() => localList(owner))
      : localList();
    load
      .then((d) => {
        if (current) {
          setData(d);
          fail(false);
        }
      })
      .catch(() => {
        if (current) fail(true);
      });
    return () => {
      current = false;
    };
  }, [owner]);
  if (error)
    return (
      <div className="pad error">
        无法读取项目。
        <button className="action" onClick={() => location.reload()}>
          重试
        </button>
      </div>
    );
  if (!data)
    return (
      <div className="pad" role="status">
        正在加载项目…
      </div>
    );
  const all = data.projects;
  const sum = (k: "totalTasks" | "doneTasks") =>
    all.reduce((n, p) => n + p[k], 0);
  const tasks = sum("totalTasks");
  const stats = {
    全部项目: all.length,
    已完成: all.filter((p) => state(p) === "已完成").length,
    学习中: all.filter((p) => state(p) === "学习中").length,
    总进度: (tasks ? Math.round((sum("doneTasks") / tasks) * 100) : 0) + "%",
    技术领域: new Set(
      all.flatMap((p) => p.specJson.techChoices.map((t) => t.topic)),
    ).size,
    实践任务: sum("doneTasks") + " / " + tasks,
  };
  const rows = all
    .filter(
      (p) =>
        [
          p.code,
          p.title,
          p.summary,
          p.industry,
          ...p.stackJson,
          ...p.specJson.archLayers.flatMap((l) => l.components),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()) &&
        Object.entries(filters).every(
          ([name, fn]) => !criteria[name] || fn(p).includes(criteria[name]),
        ),
    )
    .sort((a, b) =>
      sort === "最近学习"
        ? (b.lastStudy ?? "").localeCompare(a.lastStudy ?? "")
        : sort === "进度优先"
          ? b.progressPct - a.progressPct
          : sort === "用时最短"
            ? a.estimatedHours - b.estimatedHours
            : a.code.localeCompare(b.code),
    );
  return (
    <div className="stack mx-auto max-w-[1440px] px-4 py-6 lg:px-9">
      <div className="row justify-between">
        <div>
          <small className="brand font-mono">AI NEXUS / PROJECT EXPLORER</small>
          <h1 className="mt-2">企业项目实战</h1>
        </div>
        <Link className="action" href="/projects/runtime">
          运行环境管理
        </Link>
        {data.isDemoPreview && (
          <small>当前显示本机学习进度 · 登录后使用账号记录</small>
        )}
      </div>
      <div className="box pad row">
        {Object.entries(stats).map(([k, v]) => (
          <div className="stat" key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="stack">
        <div className="row">
          <label className="row grow">
            <Search size={18} />
            <input
              className="flex-1"
              type="search"
              placeholder="搜索项目、组件或技术栈"
              aria-label="搜索项目"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <select
            value={sort}
            aria-label="排序"
            onChange={(e) => order(e.target.value)}
          >
            {["项目编号", "最近学习", "进度优先", "用时最短"].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          {[Grid2X2, List].map((Icon, i) => (
            <button
              key={i}
              className="action"
              aria-pressed={compact === !!i}
              onClick={() => mode(!!i)}
            >
              <Icon size={16} />
              {i ? "列表" : "卡片"}
            </button>
          ))}
        </div>
        <div className="row">
          {Object.entries(filters).map(([k, fn]) => (
            <select
              key={k}
              className="flex-1 basis-32"
              aria-label={k}
              value={criteria[k] ?? ""}
              onChange={(e) => set({ ...criteria, [k]: e.target.value })}
            >
              <option value="">{k}</option>
              {[...new Set(all.flatMap(fn))].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ))}
          <button
            className="brand"
            onClick={() => {
              set({});
              search("");
            }}
          >
            清空筛选
          </button>
        </div>
      </div>
      <div className="row justify-between">
        <strong>{rows.length} 个项目</strong>
        <small>进度按已完成任务占比计算</small>
      </div>
      <div className={compact ? "stack" : "explore"}>
        {rows.map((p) => (
          <Link key={p.id} className="project box" href={"/projects/" + p.slug}>
            <div className="pad">
              <div className="row">
                <b className="brand font-mono">{p.code}</b>
                <small>{p.industry}</small>
                <span className="tag">{difficulty(p)}</span>
                <span className="row ml-auto">
                  <Clock size={14} />
                  {p.estimatedHours}h
                </span>
              </div>
              <h2 className="row mt-3 justify-between">
                {p.title}
                <ArrowUpRight size={18} />
              </h2>
              {!compact && <p className="text-[var(--sub)]">{p.summary}</p>}
            </div>
            {!compact && (
              <>
                <Preview p={p} peek />
                <div className="row px-5 pt-4">
                  {p.stackJson.map((t) => (
                    <span className="tag" key={t}>
                      {t}
                    </span>
                  ))}
                </div>
              </>
            )}
            <div className="mt-auto px-5 pb-4 pt-3">
              <div className="row mb-2 justify-between">
                <span>
                  {p.currentPhase} · {p.doneTasks}/{p.totalTasks}
                </span>
                <b>{p.progressPct}%</b>
              </div>
              <Bar pct={p.progressPct} />
              <small className="mt-2 block">
                最近学习　
                {p.lastStudy
                  ? new Date(p.lastStudy).toLocaleString("zh-CN")
                  : "暂无记录"}
              </small>
            </div>
          </Link>
        ))}
      </div>
      {!rows.length && (
        <p className="pad">没有匹配项目，请调整关键词或筛选条件。</p>
      )}
    </div>
  );
}
