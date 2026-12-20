import { useState, useRef, useEffect } from "react";
import { features, initial, run, type Feature } from "@/lib/evidence";
import type { Bundle } from "./engineering";
import { useStudio } from "./context";
import { useApp } from "@/components/providers";
import Monaco from "@/components/local-monaco-editor";
import type { Section } from "@/lib/project-studio";
type Props = { f: Feature; b: Bundle };

export function Source({ f, b }: Props) {
  const { theme } = useApp();
  const [file, open] = useState("main.py"),
    [tabs, set] = useState(["main.py", "test_flow.py", "README.md"]),
    [q, search] = useState(""),
    [symbol, focus] = useState(f.id),
    [note, report] = useState("");
  const code = b.files[file];
  const symbols = Object.entries(b.files).flatMap(([name, text]) =>
    name.endsWith(".py")
      ? [...text.matchAll(/^(?:async )?(?:class|def) (\w+)/gm)].map((m) => ({
          name,
          s: m[1],
        }))
      : [],
  );
  function jump(name: string, s = "") {
    open(name);
    focus(s);
    if (!tabs.includes(name)) set([...tabs, name]);
    report("");
  }
  const line =
    code
      .split("\n")
      .findIndex(
        (t) =>
          symbol && t.match(/^(?:async )?(?:def|class) (\w+)/)?.[1] === symbol,
      ) + 1;
  return (
    <div className="stack">
      <div className="row">
        <a className="action primary" href="/studio/rag.zip" download>
          下载 Python 工程 ↓
        </a>
        <button className="action" onClick={() => jump("README.md")}>
          本地启动
        </button>
        <button className="action" onClick={() => jump("test_flow.py", f.test)}>
          定位测试
        </button>
        <button
          className="action"
          onClick={() =>
            navigator.clipboard
              .writeText(code)
              .then(() => report("已复制文件"))
              .catch(() => report("复制失败，请手动选择"))
          }
        >
          复制
        </button>
        {note}
      </div>
      <div className="evgrid">
        <aside className="evlist box">
          <input
            className="w-full"
            placeholder="文件或符号"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          <details open>
            <summary>rag / {Object.keys(b.files).length}</summary>
            {Object.keys(b.files)
              .filter((n) => n.includes(q))
              .map((n) => (
                <button
                  className="choice"
                  key={n}
                  aria-current={file === n}
                  onClick={() => jump(n)}
                >
                  {n}
                </button>
              ))}
          </details>
          <details open={!!q}>
            <summary>定义</summary>
            {symbols
              .filter((x) => x.s.toLowerCase().includes(q.toLowerCase()))
              .map((x) => (
                <button
                  key={x.name + x.s}
                  className="choice"
                  onClick={() => jump(x.name, x.s)}
                >
                  {x.s}
                </button>
              ))}
          </details>
        </aside>
        <div className="stack">
          <div className="row">
            {tabs.map((n) => (
              <button
                key={n}
                className="action"
                aria-pressed={file === n}
                onClick={() => jump(n)}
              >
                {n}
              </button>
            ))}
          </div>
          <Monaco
            key={file + symbol}
            value={code}
            language={
              file.endsWith(".py")
                ? "python"
                : file.endsWith(".sql")
                  ? "sql"
                  : file.endsWith(".json")
                    ? "json"
                    : "plaintext"
            }
            height="48vh"
            theme={theme === "dark" ? "vs-dark" : "light"}
            options={{
              readOnly: true,
              wordWrap: "on",
              fontSize: 15,
              minimap: { enabled: false },
              automaticLayout: true,
            }}
            onMount={(ed) => {
              if (line) {
                ed.setPosition({ lineNumber: line, column: 1 });
                ed.revealLineInCenter(line);
              }
            }}
          />
          <pre className="terminal">
            只读工程 · 本地终端执行{"\n"}python -m pytest -q test_flow.py::
            {f.test}
          </pre>
          <p>
            {f.flow}。
            <button className="brand" onClick={() => jump("main.py", f.id)}>
              跳至 main.{f.id} ↗
            </button>
            　涉及 {f.tables.join(" / ")}
          </p>
        </div>
      </div>
    </div>
  );
}

export function Production({ f, b }: Props) {
  const [table, select] = useState(f.tables[0]),
    [all, expand] = useState(false);
  const { go } = useStudio();
  return (
    <div className="stack">
      <div className="row">
        <h2>PostgreSQL · 生产设计草案</h2>
        <button className="action" onClick={() => expand(!all)}>
          {all ? "只看业务域" : "完整 ER"}
        </button>
        <button className="action" onClick={() => go("database")}>
          独立 SQLite 实验 ↗
        </button>
      </div>
      <div className="columns">
        <div className="evstage evmap">
          {Object.entries(b.tables)
            .filter(([name]) => all || f.tables.includes(name))
            .map(([name, t]) => (
              <button
                key={name}
                aria-pressed={name === table}
                onClick={() => select(name)}
              >
                <strong>{name}</strong>
                <p>{t.refs.length ? "FK → " + t.refs.join(", ") : "根实体"}</p>
              </button>
            ))}
        </div>
        <div className="stack">
          <pre className="terminal">{b.tables[table].sql}</pre>
          <div>
            <h3>依赖关系</h3>
            {Object.entries(b.tables)
              .filter(
                ([t, data]) =>
                  data.refs.includes(table) || b.tables[table].refs.includes(t),
              )
              .map(([t, data]) => (
                <button
                  key={t}
                  className="choice"
                  onClick={() => {
                    expand(true);
                    select(t);
                  }}
                >
                  {data.refs.includes(table)
                    ? t + " → " + table
                    : table + " → " + t}
                </button>
              ))}
          </div>
          <h3>涉及此表的流程</h3>
          {features
            .filter((x) => x.tables.includes(table))
            .map((x) => (
              <button
                className="choice"
                key={x.id}
                onClick={() => go("contract", { feature: x.id })}
              >
                {x.req} · {x.path}
              </button>
            ))}
        </div>
      </div>
      <p>
        外键方向指向被引用表。建表与索引来自 SQLAlchemy 的 PostgreSQL
        编译器，完整事务脚本见工程
        001.sql。应用层先校验租户，再过滤授权。版本保留、下线切片不再召回。审计量增长后可按月归档，当前未分区。向量保存为文本，未启用
        RLS 或 pgvector。
      </p>
    </div>
  );
}

const decisions = [
  [
    "01",
    "libraries library",
    "租户内唯一",
    "以租户与库名组成唯一键，数据库裁决并发创建。全局唯一会让两个租户争用同一个名称。",
  ],
  [
    "02",
    "upload job",
    "提交后解析",
    "先落盘再启动进程内任务，客户端可查 job。服务重启可能中断任务，大规模部署应引入可靠队列和幂等消费。",
  ],
  [
    "03",
    "replace cite",
    "新版本优先",
    "仅允许最大版本号参与召回。切换时可能短暂无答案，避免继续展示过期政策。高可用场景可先构建再原子切换。",
  ],
  [
    "04",
    "chunks toggle",
    "父子分离",
    "保留完整父块，子句单独召回与下架。比整篇召回更易定位，但跨句条件需要再次核对父文。",
  ],
  [
    "05",
    "grant",
    "先授权后检索",
    "在候选查询中限制部门租户和文档授权。排序后过滤会挤掉有效候选，生产可叠加 RLS 做纵深隔离。",
  ],
  [
    "06",
    "retrieve",
    "按排名融合",
    "RRF 不依赖两个通道分值同尺度。直方图会碰撞，真实语义检索需替换向量模型并重标测试集。",
  ],
  [
    "07",
    "ask",
    "原文摘录",
    "首条证据可逐字复核，无法综合多份制度。接入生成模型时需要逐主张引用验证和拒答阈值。",
  ],
  [
    "08",
    "stream",
    "SSE 单向传输",
    "逐帧传递证据，结束帧让客户端识别完整响应。双向交互可考虑 WebSocket，当前批量检索后才发帧。",
  ],
  [
    "09",
    "feedback evaluate",
    "反馈与金标隔离",
    "投票会受表达偏好影响，不参与真值计算。评估只认人工标注的切片编号，换版本须重新标注。",
  ],
  [
    "10",
    "health monitor",
    "探针与审计分离",
    "匿名健康接口只验证租户表可读，详细审计需鉴权。数据库故障时应摘流，并用独立日志排查。",
  ],
];
function Decision({ f }: { f: Feature }) {
  return (
    <>
      {decisions
        .filter(([, ids]) => ids.split(" ").includes(f.id))
        .map(([id, , title, text]) => (
          <article key={id} className="rule">
            <h3>
              ADR-{id} · {title}
            </h3>
            {text}
          </article>
        ))}
    </>
  );
}
export function Design({ f }: { f: Feature }) {
  const asyncJob = ["upload", "replace"].includes(f.id);
  const query = ["retrieve", "ask", "stream", "evaluate"].includes(f.id);
  const views: Record<string, string[][]> = {
    业务: [
      ["业务起点", f.why],
      [f.name, f.flow],
      ["交付", f.accept],
    ],
    功能: features
      .filter((x) => x.domain === f.domain)
      .map((x) => [x.name, x.accept]),
    应用: [
      ["Next.js", "收集 " + Object.keys(f.input).join(" / ") + "，展示响应"],
      ["FastAPI", f.method + " " + f.path],
      ["main." + f.id, f.flow],
      ...(asyncJob
        ? [["BackgroundTasks", "提交后启动 consume，按 job_id 读取版本"]]
        : query
          ? [["retrieval.search", "过滤可见子块并按 RRF 排名"]]
          : []),
      ["SQLAlchemy", f.tables.join(" · ")],
    ],
    技术: [
      ["HTTP", f.path],
      [f.id, "Python 3.10 · " + f.flow],
      ["关系存储", "SQLite 开发 / PostgreSQL 集成"],
      ["遥测", "独立日志 · 路径、状态码、耗时"],
    ],
    数据: [
      ["输入", JSON.stringify(f.input)],
      ...f.tables.map((t) => [
        t,
        "数据实体 · 进入表结构查看 " + t + " 外键与字段",
      ]),
      ["输出条件", f.accept],
    ],
    安全:
      f.id === "health"
        ? [
            ["匿名探针", "无需证书"],
            ["最小披露", "仅返回 ready"],
          ]
        : [
            ["Bearer", "匹配本机环境变量密钥"],
            ["角色门禁", "允许用户编号 " + f.access.split("").join("、")],
            [
              "资源范围",
              f.id === "cite"
                ? "会话本人 + 当前可见子块"
                : "部门租户与资源归属",
            ],
            ["异常边界", f.branch],
          ],
    部署: [
      ["宿主回环", "127.0.0.1:8100"],
      ["api", "Uvicorn · /health"],
      ["db", "Compose 内网 · PostgreSQL 16"],
      ["data", "持久卷 /var/lib/postgresql/data"],
    ],
    时序: [
      ["用户 → API", f.method + " " + f.path],
      ["API → 服务", JSON.stringify(f.input)],
      ["服务 → 数据库", f.tables.join(", ")],
      ...(asyncJob ? [["服务 ⇢ worker", "job_id · 返回后解析"]] : []),
      ["API → 用户", f.accept],
    ],
    调用链: [
      ["measure", "开始计时"],
      ...(f.id === "health" ? [] : [["authorize", "从 Bearer 查用户与角色"]]),
      [f.id, f.flow],
      ...(query
        ? [
            ["search", "q → 候选排序"],
            ["visible", "仅当前版本且已启用的授权子块"],
          ]
        : []),
      ["响应", f.accept],
    ],
  };
  const [name, pick] = useState("应用"),
    [step, move] = useState(0),
    [playing, play] = useState(false),
    [scale, zoom] = useState(1),
    [expanded, expand] = useState(true),
    [mode, change] = useState("正常"),
    [q, search] = useState("");
  const stage = useRef<HTMLDivElement>(null);
  const base = views[name],
    steps =
      mode === "正常"
        ? base
        : [base[0], ["分支", f.branch], ...(mode === "重试" ? base : [])];
  const index = Math.min(steps.length - 1, step);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (step + 1 < steps.length) move(step + 1);
      else play(false);
    }, 1100);
    return () => clearTimeout(timer);
  }, [step, playing, steps.length]);
  useEffect(() => {
    const el = stage.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (el && stage.current)
      stage.current.scrollTop =
        index === 0
          ? 0
          : stage.current.scrollTop +
            el.getBoundingClientRect().top -
            stage.current.getBoundingClientRect().top -
            120;
  }, [index, scale]);
  return (
    <div className="stack">
      <div className="row">
        {Object.keys(views).map((k) => (
          <button
            key={k}
            className="action"
            aria-pressed={k === name}
            onClick={() => {
              pick(k);
              move(0);
              play(false);
            }}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="columns">
        <div className="evstage" ref={stage}>
          <div className="row mb-4 evbar">
            <input
              placeholder="搜索节点"
              className="w-36"
              value={q}
              onChange={(e) => {
                search(e.target.value);
                const i = steps.findIndex((x) =>
                  x.join("").includes(e.target.value),
                );
                if (i >= 0) move(i);
              }}
            />
            <button
              className="action"
              onClick={() => zoom(Math.min(1.6, scale + 0.1))}
            >
              ＋
            </button>
            <button
              className="action"
              onClick={() => zoom(Math.max(0.9, scale - 0.1))}
            >
              −
            </button>
            <button className="action" onClick={() => expand(!expanded)}>
              {expanded ? "折叠" : "展开"}
            </button>
            <button
              className="action"
              onClick={() =>
                document.fullscreenElement
                  ? document.exitFullscreen()
                  : stage.current?.requestFullscreen()
              }
            >
              全屏
            </button>
          </div>
          <div className="stack" style={{ zoom: scale }}>
            {name === "时序" && mode === "正常" ? (
              <Sequence steps={steps} index={index} move={move} />
            ) : (
              steps.map(([title, text], i) => (
                <div key={i}>
                  {i > 0 && name !== "功能" && (
                    <p className="brand text-center">
                      {title === "遥测"
                        ? "┄ 旁路日志"
                        : title.includes("Background")
                          ? "⇣ 异步任务"
                          : name === "数据"
                            ? "↓ 数据"
                            : "↓ " + (name === "时序" ? "消息" : "控制")}
                    </p>
                  )}
                  <button
                    className="w-full"
                    aria-pressed={index === i}
                    onClick={() => move(i)}
                  >
                    <strong>
                      {i + 1}　{title}
                    </strong>
                    {expanded && <p>{text}</p>}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
        <aside className="box pad stack">
          <h2>{steps[index][0]}</h2>
          <p>{steps[index][1]}</p>
          <div className="row">
            <select
              aria-label="演示路径"
              value={mode}
              onChange={(e) => {
                change(e.target.value);
                move(0);
              }}
            >
              {["正常", "异常", "重试"].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
            <button
              className="action"
              onClick={() => {
                if (index === steps.length - 1) move(0);
                play(!playing);
              }}
            >
              {playing ? "暂停" : "播放路径"}
            </button>
            <button
              className="action"
              onClick={() => move((index + 1) % steps.length)}
            >
              下一步
            </button>
          </div>
          <small>
            教学分步说明 ·
            非实测调用。旁路日志独立记录请求，不阻塞业务节点。重试写入前先核对是否已提交。
          </small>
          <a
            className="brand"
            download={f.id + ".mmd"}
            href={
              "data:text/plain;charset=utf-8," +
              encodeURIComponent(
                "flowchart TD\n" +
                  steps
                    .map(
                      ([title, text], i) =>
                        "N" +
                        i +
                        '["' +
                        (title + " " + text).replaceAll('"', "'") +
                        '"]' +
                        (i && name !== "功能"
                          ? "\nN" +
                            (title === "遥测" ? 0 : i - 1) +
                            (title === "遥测" ? " -.-> " : " --> ") +
                            "N" +
                            i
                          : ""),
                    )
                    .join("\n"),
              )
            }
          >
            导出 Mermaid ↓
          </a>
          <Decision f={f} />
        </aside>
      </div>
    </div>
  );
}

function sample(
  id: string,
  lab = initial(),
  uid = 3,
  change: Record<string, unknown> = {},
) {
  const item = features.find((x) => x.id === id)!;
  return run(lab, item, uid, { ...item.input, ...change });
}
export const cases = [
  [
    "解析任务没有产物",
    "upload",
    "查看作业状态而非上传响应",
    "正文只含分隔符，清洗后没有句子",
    "补入有效条款并重新发布",
  ],
  [
    "差旅答案消失",
    "toggle",
    "核验最新版本的子块状态",
    "目标切片被禁用",
    "恢复切片并重测金标",
  ],
  [
    "薪酬隔离失效",
    "grant",
    "检查 grants 与角色的交集",
    "多授予读者一条文档权限",
    "回滚多余授权并换用户验证",
  ],
  [
    "引用为空",
    "cite",
    "比较问答与引用查询之间的版本",
    "新版本已经替换引用目标",
    "按新版本重问，禁止沿用旧引用",
  ],
  [
    "评估集不可读",
    "evaluate",
    "检查运行身份而非更改样本",
    "普通读者无评估权限",
    "改用审计员并保持读者受限",
  ],
  [
    "问答请求失败",
    "ask",
    "核对请求参数范围",
    "k 超出 1 到 10 的契约",
    "改为 k=3 并保留边界测试",
  ],

  [
    "检索索引漏条",
    "retrieve",
    "检查可见子块与向量表的记录数是否一致",
    "向量缺失导致内连接丢失差旅条款",
    "重新生成 #2 的向量后复查",
  ],
  [
    "融合得分减半",
    "retrieve",
    "检查参与排名的通道数和首位得分",
    "仅词法通道参与 RRF，另一路结果没有加入",
    "合并双通道名次并对照 2/61",
  ],
  [
    "无依据的生成答案",
    "ask",
    "比较回答中的主张与 sources 数量",
    "模拟生成器在检索为空时仍返回肯定答复",
    "加入空证据拒答门禁",
  ],
  [
    "建库事务冲突",
    "library",
    "核对请求重试时组织和库名",
    "同一租户重复建库触发唯一约束",
    "重试时读取已创建的同名库",
  ],
  [
    "事件流未收尾",
    "stream",
    "查看最后一个完整 SSE 数据帧",
    "模拟代理截断导致客户端未收到结束事件",
    "恢复完整帧并确认结束标志",
  ],
  [
    "任务一直排队",
    "job",
    "比对入队记录、消费状态和子块数",
    "模拟进程退出，提交的任务未被消费",
    "恢复消费者并核验新子块数",
  ],
  [
    "探针返回失败",
    "health",
    "从 API 的数据库依赖向上游查找",
    "模拟数据库无法读取租户表，应用不可接流量",
    "恢复数据库连通性，再执行就绪探测",
  ],
];
function reproduce(i: number, broken: boolean) {
  const s = initial();
  try {
    if (i === 0) {
      sample("upload", s, 2, { file: broken ? "。" : "差旅" });
      return sample("job", s, 2, { job_id: 4 });
    }
    if (i === 1) {
      sample("toggle", s, 2, { enabled: !broken });
      return sample("evaluate", s, 4);
    }
    if (i === 2) {
      if (broken) sample("grant", s, 1);
      return sample("ask", s, 3, { question: "薪酬" });
    }
    if (i === 3) {
      sample("ask", s);
      sample("replace", s, 2);
      if (!broken) sample("ask", s);
      return sample("cite", s, 3, { message_id: broken ? 1 : 2 });
    }
    if (i === 4) return sample("evaluate", s, broken ? 3 : 4);
    if (i === 6 || i === 7) {
      const search = features.find((x) => x.id === "retrieve")!;
      const hits = run(
        s,
        search,
        3,
        search.input,
        broken ? (i === 6 ? "missing-vector" : "no-fusion") : undefined,
      ) as { id: number; rrf: number }[];
      return i === 6
        ? { ids: hits.map((h) => h.id) }
        : { score: hits[0].rrf.toFixed(5) };
    }
    if (i === 8) {
      const answer = sample("ask", s, 3, { question: "XYZ" }) as {
        answer: string;
        sources: number[];
      };
      return {
        text: broken && !answer.sources.length ? "可以全额报销" : answer.answer,
        sources: answer.sources,
      };
    }
    if (i === 9) {
      sample("library", s, 1);
      if (broken) return sample("library", s, 1);
      return sample("libraries", s, 1);
    }
    if (i === 10) {
      const frames = String(sample("stream", s)).trim().split("\n\n");
      if (broken) frames.pop();
      return {
        frames: frames.length,
        closed: frames.at(-1) === "data: [DONE]",
      };
    }
    if (i === 11) {
      if (broken) s.jobs.push({ doc: 1, status: "queued" });
      else sample("replace", s, 2);
      return {
        task: sample("job", s, 2, { job_id: 4 }),
        indexed: s.counter - 7,
      };
    }
    if (i === 12) {
      if (broken) s.libs = [];
      const accessible = Object.keys(
        sample("libraries", s, 1) as object,
      ).length;
      return { accessible, traffic: accessible ? "ready" : "blocked" };
    }
    return sample("ask", s, 3, { k: broken ? 30 : 3 });
  } catch (e) {
    return String(e);
  }
}
const expected = [
  { status: "ready" },
  { ranks: [1, 1] },
  { message: 1, answer: "没有可用证据", sources: [] },
  { "9": "差旅报销期限改为45天" },
  { ranks: [1, 1] },
  { message: 1, answer: "差旅报销期限为30天", sources: [2] },
  { ids: [2] },
  { score: (2 / 61).toFixed(5) },
  { text: "没有可用证据", sources: [] },
  { "1": "制度", "3": "采购制度" },
  { frames: 2, closed: true },
  { task: { status: "ready" }, indexed: 2 },
  { accessible: 1, traffic: "ready" },
];
const metrics = [
  ["Recall@3", "每题命中金标数 / 金标总数，再取均值"],
  ["Precision@3", "每题命中数 / 3，缺位按未命中"],
  ["MRR", "首个正确名次倒数均值，缺失为 0"],
  ["NDCG@3", "单正例取 1/log₂(1+排名)，未命中为 0"],
  ["Faithfulness", "证据支持的主张占比，需逐句人工核验"],
  ["Answer Relevancy", "盲审答案是否回应问题，记录通过率"],
  ["Context Precision", "按相关段落位置计算平均精度"],
  ["Context Recall", "金标事实中被上下文覆盖的占比"],
  ["引用准确性", "能支持对应主张的引用 / 全部引用"],
  ["越权检索", "未授权命中数，目标 0"],
  ["无答案拒答", "无证据题中正确拒答的比例"],
  ["检索延迟", "search 调用前后单调时钟差"],
  ["TTFT", "发出请求到首个生成 token，摘录模式不适用"],
  ["端到端延迟", "从请求到最后一帧的耗时，按负载统计 P95"],
];
export function Practice({ page, f }: { page: Section; f: Feature }) {
  const { go } = useStudio();
  const { feature } = useStudio();
  const idx = Number(feature.split(":")[1]);
  const i =
    cases[idx]?.[1] === f.id
      ? idx
      : Math.max(
          0,
          cases.findIndex((c) => c[1] === f.id),
        );
  const [step, set] = useState(0),
    [mode, change] = useState("浏览器实测"),
    [result, record] = useState<string[]>([]),
    [off, toggle] = useState(false);
  const c = cases[i];
  if (page === "fault")
    return (
      <div className="columns">
        <aside className="box evlist">
          {cases.map(([name], j) => (
            <button
              key={name}
              className="choice"
              aria-current={i === j}
              onClick={() => {
                go("fault", { feature: cases[j][1] + ":" + j });
                set(0);
              }}
            >
              {j === 2 ? "P0" : "P1"}　{name}
            </button>
          ))}
        </aside>
        <div className="stack box pad">
          <small>隔离教学快照 · 每次从种子状态复现</small>
          <h2>{c[0]}</h2>
          <p>
            {f.why}。受影响流程 · {f.name}
          </p>
          <small>
            {f.method} {f.path} → main.{f.id} → {f.tables.join(" / ")}
          </small>
          <button className="action primary" onClick={() => set(1)}>
            注入故障
          </button>
          {step > 0 && (
            <pre className="terminal">
              {c[1] + " → " + JSON.stringify(reproduce(i, true))}
            </pre>
          )}
          {step >= 2 && <p>{c[2]}</p>}
          {step >= 3 && <p>{c[3]}</p>}
          {step > 0 && step < 4 && (
            <button className="action" onClick={() => set(step + 1)}>
              {["", "提示一", "查看根因", c[4]][step]}
            </button>
          )}
          {step === 4 && (
            <>
              <pre className="terminal">
                {JSON.stringify(reproduce(i, false)) +
                  " · " +
                  (JSON.stringify(reproduce(i, false)) ===
                  JSON.stringify(expected[i])
                    ? "回归通过"
                    : "回归失败")}
              </pre>
              <button
                className="brand"
                onClick={() => go("brief", { feature: c[1] })}
              >
                核对验收规则 ↗
              </button>
            </>
          )}
        </div>
      </div>
    );
  if (page === "coach")
    return (
      <article className="box pad stack">
        <h2>如何设计{f.name}？</h2>
        <Decision f={f} />
        <p>
          2 分钟 · 交代“{f.why}”的背景，解释如何通过“{f.accept}”验收。
        </p>
        <p>
          5 分钟 · 画出 {f.path} 到 {f.tables.join("、")}{" "}
          的调用关系。展示一次失败、恢复和复测，区分模拟观察、本地实测和未验证的生产假设。
        </p>
        {[
          ["为什么需要这个环节？", f.why],
          ["如何落地？", f.flow],
          ["哪些情况不能沿用正常路径？", f.branch],
          [
            "怎样证明改动有效？",
            f.accept + "。本地运行 test_flow.py::" + f.test,
          ],
        ].map(([a, b]) => (
          <details key={a}>
            <summary>{a}</summary>
            {b}
          </details>
        ))}
        <button className="action" onClick={() => go("interview")}>
          进入计时模拟面试
        </button>
      </article>
    );
  return (
    <div className="stack">
      <div className="evhero">
        <h2>证据质量与回归测试</h2>两条单正例标注 · 差旅 → #2，发票 →
        #3。仅评估浏览器教学检索。Python 版本请运行 pytest，再从 /evaluate
        读取排名。
      </div>
      <div className="row">
        {["浏览器实测", "教学示例", "目标"].map((t) => (
          <button
            key={t}
            className="action"
            aria-pressed={mode === t}
            onClick={() => change(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {mode === "浏览器实测" && (
        <>
          <div className="row">
            <label>
              <input
                type="checkbox"
                checked={off}
                onChange={(e) => {
                  toggle(e.target.checked);
                  record([]);
                }}
              />{" "}
              停用差旅切片
            </label>
            <button
              className="action primary"
              onClick={() => {
                const s = initial();
                if (off) sample("toggle", s, 2);
                const start = performance.now(),
                  { ranks } = sample("evaluate", s, 4) as { ranks: number[] },
                  ms = performance.now() - start;
                const mean = (fn: (r: number) => number) =>
                  (
                    ranks.reduce((a, r) => a + (r ? fn(r) : 0), 0) /
                    ranks.length
                  ).toFixed(3);
                record([
                  mean(() => 1),
                  mean(() => 1 / 3),
                  mean((r) => 1 / r),
                  mean((r) => 1 / Math.log2(1 + r)),
                  ...cases.map(
                    ([name], j) =>
                      name +
                      " · " +
                      (JSON.stringify(reproduce(j, false)) ===
                        JSON.stringify(expected[j]) &&
                      JSON.stringify(reproduce(j, true)) !==
                        JSON.stringify(expected[j])
                        ? "通过"
                        : "失败"),
                  ),
                  "评估循环 " + ms.toFixed(3) + " ms",
                ]);
              }}
            >
              运行本地测试
            </button>
          </div>
          {result.length > 0 && (
            <pre className="terminal">{result.slice(4).join("\n")}</pre>
          )}
        </>
      )}
      <div className="box pad">
        {metrics.map(([name, rule], j) => (
          <div key={name} className="row justify-between rule">
            <strong>{name}</strong>
            <p>{rule}</p>
            <span className="tag">
              {mode === "目标"
                ? (["1", "0.333", "1", "1"][j] ?? "待制定")
                : mode === "教学示例"
                  ? (["0.5", "0.167", "0.5", "0.5"][j] ?? "无示例")
                  : j < 4
                    ? (result[j] ?? "待运行")
                    : "未实测"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Sequence({
  steps,
  index,
  move,
}: {
  steps: string[][];
  index: number;
  move: (n: number) => void;
}) {
  const lanes = ["用户", "API", "服务", "数据库", "worker"].slice(
    0,
    steps.length,
  );
  return (
    <div style={{ minWidth: lanes.length * 132 }}>
      <div className="flex">
        {lanes.map((n) => (
          <strong key={n} className="flex-1 text-center">
            {n}
          </strong>
        ))}
      </div>
      {steps.map(([label, text], i) => {
        const [a, b] = label.split(/ [→⇢] /),
          start = lanes.indexOf(a),
          end = lanes.indexOf(b),
          unit = 100 / lanes.length;
        return (
          <div key={label} className="relative py-4">
            {lanes.map((l, n) => (
              <i
                key={l}
                className="absolute inset-y-0 border-l border-dashed"
                style={{ left: unit * (n + 0.5) + "%" }}
              />
            ))}
            <button
              className="relative"
              style={{
                marginLeft: unit * (Math.min(start, end) + 0.5) + "%",
                maxWidth: "56%",
              }}
              onClick={() => move(i)}
              aria-pressed={i === index}
            >
              {label}
              <br />
              {text}
            </button>
            <div
              className="relative brand"
              style={{
                borderTop: label.includes("⇢") ? "2px dashed" : "2px solid",
                marginLeft: unit * (Math.min(start, end) + 0.5) + "%",
                width: unit * Math.abs(start - end) + "%",
              }}
            >
              <span
                className="absolute -top-3.5"
                style={start < end ? { right: 0 } : { left: 0 }}
              >
                {start < end ? "▶" : "◀"}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
