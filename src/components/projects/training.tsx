import { useEffect, useRef, useState } from "react";
import {
  destinations,
  stage,
  stages,
  sections,
  plan,
  progress,
  type Section,
  type Task,
} from "@/lib/project-studio";
import { useApp } from "@/components/providers";
import { Links, Resources, useStudio } from "./context";
import {Proof} from "@/components/runtime/context";import { Bar } from "./preview";

export function Tasks() {
  const { tasks, save, project: p, go } = useStudio();
  const { user, setAuthOpen } = useApp();
  const [id, pick] = useState(
    () =>
      tasks.find((t) => t.status === "in_progress")?.id ??
      tasks.find((t) => t.status !== "done")?.id ??
      tasks[0]?.id,
  );
  const [draft, edit] = useState<Record<number, Partial<Task>>>({}),
    [saving, busy] = useState(false);
  const t = tasks.find((x) => x.id === id) ?? tasks[0];
  if (!t) return <p>项目尚未配置任务。</p>;
  const task = { ...t, ...draft[t.id] },
    n = stage(task.title),
    v = destinations[n],
    stats = progress(tasks);
  const labels = {
    todo: "未开始",
    in_progress: "进行中",
    paused: "已暂停",
    done: "已完成",
  };
  async function update(status: Task["status"]) {
    busy(true);
    if (await save({ ...task, status }))
      edit((old) => ({ ...old, [task.id]: {} }));
    busy(false);
  }
  return (
    <div className="stack">
      <div className="row">
        <h2>
          项目任务 · {stats.doneTasks}/{tasks.length}
        </h2>
        <div className="grow">
          <Bar pct={stats.progressPct} />
        </div>
        <b>{stats.progressPct}%</b>
        {!user && (
          <button className="action" onClick={() => setAuthOpen(true)}>
            登录查看账号进度
          </button>
        )}
      </div>
      <div className="columns">
        <div className="box pad">
          {stages.map((s, i) => {
            const items = tasks.filter((x) => stage(x.title) === i);
            return (
              <div key={s} className="line">
                <h3>
                  0{i + 1}　{s}{" "}
                  <small>
                    {items.filter((x) => x.status === "done").length}/
                    {items.length}
                  </small>
                </h3>
                {items.map((x) => (
                  <button
                    key={x.id}
                    className="choice"
                    aria-current={id === x.id}
                    onClick={() => pick(x.id)}
                  >
                    <span className="tag mr-2">{labels[x.status]}</span>
                    {x.title}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
        <div className="box pad stack lg:sticky lg:top-0">
          <small>
            {task.phase} · {task.estimatedHours} h · {labels[task.status]}
          </small>
          <h3>{task.title}</h3>
          <p>{task.description}</p>
          {p.code === "PRJ-01" && (
            <div className="box pad">
              <strong>参考工程起点 · 本地验证</strong>
              <p>
                本地测试只验证教学实现，生产扩展需另外提交证据。测试不改变自评进度。
              </p>
              {(
                [
                  [/RLS/, "grant"],
                  [/解析/, "upload"],
                  [/Dense/, "retrieve"],
                  [/SSE/, "stream"],
                  [/Golden/, "evaluate"],
                  [/容器/, "health"],
                  [/管理员上传/, "upload"],
                  [/业务分析/, "libraries"],
                ] as [RegExp, string][]
              )
                .filter(([pattern]) => pattern.test(task.title))
                .map(([, feature]) => (
                  <div key={feature} className="row">
                    <button
                      className="brand"
                      onClick={() => go("source", { feature })}
                    >
                      定位 {feature} 源码 ↗
                    </button>
                    <button
                      className="brand"
                      onClick={() => go("brief", { feature })}
                    >
                      核对需求 ↗
                    </button>
                  </div>
                ))}
            </div>
          )}
          <p>
            前置　{n ? "建议先完成" + stages[n - 1] : "阅读业务背景与用户角色"}
          </p>
          <div>
            1. 打开{" "}
            <button className="brand" onClick={() => go(v)}>
              {sections[v]} ↗
            </button>
            <br />
            2. {task.description}
            <br />
            3. 提交 {task.deliverable}
          </div>
          <p>验收　{task.acceptanceCriteria}</p>
          <div className="row">
            <Resources term={plan(p).knowledge} />
            <button className="brand" onClick={() => go("code", { code: 4 })}>
              项目算法实验 ↗
            </button>
          </div>
          <fieldset className="stack" disabled={saving}><Proof notes={task.notes} change={notes=>edit({...draft,[id]:{...draft[id],notes}})}/>
            <label className="field">
              学习笔记与任务复盘
              <textarea
                rows={4}
                maxLength={1000}
                value={task.notes}
                onChange={(e) =>
                  edit({
                    ...draft,
                    [id]: { ...draft[id], notes: e.target.value },
                  })
                }
              />
            </label>
            <input
              aria-label="交付物链接"
              maxLength={300}
              placeholder="交付物链接（可选）"
              value={task.submissionLink ?? ""}
              onChange={(e) =>
                edit({
                  ...draft,
                  [id]: { ...draft[id], submissionLink: e.target.value },
                })
              }
            />
            <div className="row">
              <button className="action" onClick={() => update(t.status)}>
                保存笔记
              </button>
              {t.status !== "done" ? (
                <>
                  <button
                    className="action"
                    onClick={() =>
                      update(
                        t.status === "in_progress" ? "paused" : "in_progress",
                      )
                    }
                  >
                    {t.status === "in_progress"
                      ? "暂停任务"
                      : t.status === "paused"
                        ? "继续任务"
                        : "开始任务"}
                  </button>
                  <button
                    className="action primary"
                    onClick={() => update("done")}
                  >
                    自评完成任务
                  </button>
                </>
              ) : (
                <button className="action" onClick={() => update("todo")}>
                  重新学习
                </button>
              )}
            </div>
          </fieldset>
        </div>
      </div>
    </div>
  );
}

type Answer = {
  id: number;
  question: string;
  text: string;
  feedback: string;
  audio?: Blob;
};
function records() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("nexus-practice", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("answers");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function Recording({ blob }: { blob: Blob }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(blob);
    if (ref.current) ref.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return <audio className="max-w-full" controls ref={ref} />;
}
export function Interview() {
  const { project: p, scope, view, go } = useStudio(),
    s = p.specJson;
  const questions: [string, string, string, Section][] = [
    [
      "项目介绍",
      "用两分钟说明目标用户、痛点和关键结果。",
      s.interviewPitch,
      "overview",
    ],
    [
      "业务架构",
      "用五分钟从业务请求讲到系统边界和交付。",
      s.businessFlow.join(" → "),
      "architecture",
    ],
    [
      "技术选型",
      "为什么选择 " + s.techChoices[0].choice + "？替代方案呢？",
      s.techChoices[0].reason,
      "prd",
    ],
    [
      "Agent",
      "哪些操作适合自动编排，哪些必须审批？",
      s.challenges[0] + "。说明工具权限与人工复核。",
      "architecture",
    ],
    [
      "RAG",
      "项目是否需要检索增强？哪些数据适合作为证据？",
      "结合" + s.prdGoals[0] + "，说明数据更新频率、权限与引用。",
      "architecture",
    ],
    [
      "数据库",
      "如何设计 " + s.erEntities[0].table + " 的主键和索引？",
      s.erEntities[0].fields + " · " + s.erEntities[0].relation,
      "database",
    ],
    [
      "API",
      "如何设计 " + s.apis[0].path + " 的失败响应？",
      s.apis[0].auth + " · 区分输入错误、鉴权失败与服务异常。",
      "api",
    ],
    [
      "权限",
      "跨角色访问如何隔离？",
      plan(p).roles.join(" / ") + " · " + s.apis[0].auth,
      "api",
    ],
    ["性能优化", "如何设计压测并解释瓶颈？", s.perfPlan.join("；"), "deploy"],
    [
      "故障排查",
      s.troubleshooting[0].symptom + "，你先查什么？",
      s.troubleshooting[0].resolution,
      "incidents",
    ],
    ["部署运维", "如何安排依赖启动、验收和回滚？", s.deployYaml, "deploy"],
    ...s.interviewFollowUps.map(
      (x) =>
        ["技术追问", x.q, x.a, "code"] as [string, string, string, Section],
    ),
  ];
  const [index, set] = useState(0),
    [text, write] = useState(""),
    [duration, time] = useState(120),
    [left, tick] = useState(0),
    [history, list] = useState<Answer[]>([]),
    [err, fail] = useState(""),
    [audio, clip] = useState<Blob>(),
    [recording, mark] = useState(false),
    [ready, start] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const [category, q, hint, dest] = questions[index];
  useEffect(() => {
    let live = true;
    records()
      .then((db) => {
        const req = db.transaction("answers").objectStore("answers").get(scope);
        req.onsuccess = () => {
          if (live) {
            list(req.result ?? []);
            start(true);
          }
        };
        req.onerror = () => fail("读取记录失败");
        db.close();
      })
      .catch(() => fail("浏览器存储不可用"));
    return () => {
      live = false;
      recorder.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, [scope]);
  useEffect(() => {
    if (!left || view !== "interview") return;
    const id = setTimeout(() => tick(left - 1), 1000);
    return () => clearTimeout(id);
  }, [left, view]);
  useEffect(() => {
    if (
      (view !== "interview" || left === 0) &&
      recorder.current?.state === "recording"
    )
      recorder.current.stop();
  }, [view, left]);
  async function speak() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      recorder.current = r;
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop());
        clip(new Blob(chunks, { type: r.mimeType }));
        mark(false);
      };
      r.start();
      mark(true);
      fail("");
      if (!left) tick(duration);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      fail("麦克风不可用或未授权，可改用文字回答。");
    }
  }
  function choose(i: number) {
    set(i);
    write("");
    clip(undefined);
    tick(0);
  }
  async function submit() {
    const checks: [RegExp, string][] = [
      [/目标|业务|用户|场景/, "说明业务目标"],
      [/因为|所以|权衡|选择|对比/, "解释选型与取舍"],
      [/\d/, "给出带来源的数据"],
      [/失败|异常|回滚|风险|边界/, "覆盖失败场景"],
    ];
    const missing = checks
      .filter(([test]) => !test.test(text))
      .map(([, tip]) => tip);
    const feedback = !text.trim()
      ? "录音未转写，请回听并对照参考答案自评。"
      : missing.length
        ? "建议补充：" + missing.join("、")
        : "已覆盖四类表达要点，请对照参考核实技术细节。";
    const next = [
      { id: Date.now(), question: q, text, feedback, audio },
      ...history,
    ];
    try {
      const db = await records();
      const tx = db.transaction("answers", "readwrite");
      tx.objectStore("answers").put(next, scope);
      tx.oncomplete = () => {
        list(next);
        fail("");
        tick(0);
      };
      tx.onabort = () => fail("保存失败，请检查本地空间");
      db.close();
    } catch {
      fail("保存失败，请检查浏览器存储");
    }
  }
  return (
    <div className="stack">
      <div className="box pad">
        <h2>模拟面试 · {category}</h2>
        <div className="row">
          <select
            aria-label="题目"
            disabled={recording}
            value={index}
            onChange={(e) => choose(+e.target.value)}
          >
            {questions.map(([k], i) => (
              <option value={i} key={i}>
                {i + 1} · {k}
              </option>
            ))}
          </select>
          <select
            aria-label="讲解时长"
            value={duration}
            onChange={(e) => time(+e.target.value)}
          >
            <option value={120}>2 分钟简述</option>
            <option value={300}>5 分钟详述</option>
          </select>
          <button className="action" onClick={() => tick(duration)}>
            {left ? "剩余 " + left + " 秒 · 重新计时" : "开始计时"}
          </button>
          <button
            className="action"
            disabled={recording}
            onClick={() => choose((index + 1) % questions.length)}
          >
            下一题 →
          </button>
        </div>
        <h3 className="mt-5">{q}</h3>
        <textarea
          className="w-full"
          rows={6}
          placeholder="用业务目标、方案取舍、数据和风险组织回答"
          value={text}
          onChange={(e) => write(e.target.value)}
        />
        <div className="row my-3">
          <button className="action" onClick={speak}>
            {recording ? "结束录音" : "语音回答"}
          </button>
          <button
            className="action primary"
            disabled={!ready || recording || (!audio && !text.trim())}
            onClick={submit}
          >
            记录并评价
          </button>
          <button className="brand" onClick={() => go(dest)}>
            {sections[dest]} ↗
          </button>
        </div>
        {audio && <Recording blob={audio} />}
        <small>
          文字按表达要点匹配，不判断技术正确性。录音和回答只保存在本浏览器。
        </small>
        {err && <p role="alert">{err}</p>}
        <details className="rule" key={q}>
          <summary>参考思路</summary>
          {hint}
        </details>
        <Links />
      </div>
      <div className="box pad">
        <h3>回答记录 · {history.length}</h3>
        {history.map((a) => (
          <div className="line" key={a.id}>
            <small>{new Date(a.id).toLocaleString()}</small>
            <p>{a.question}</p>
            <p>{a.text}</p>
            {a.audio && <Recording blob={a.audio} />}
            <strong className="brand">{a.feedback}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
