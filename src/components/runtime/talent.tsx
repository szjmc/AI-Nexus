"use client";
import { useState } from "react";
import { analytics, transitions, type TalentState } from "@/runtime/talent";
import { useRuntime } from "./context";
import { Workbench, ImportText, Grid } from "./shared";
import { UserRoundSearch } from "lucide-react";

const sample =
  "2022.01 至 2024.12 · 使用 Python 和 SQL 维护 RAG 检索服务。\n2024.01 至 2024.12 · 参与 FastAPI 后端开发。";
const split = (value: string) =>
  value
    .split(/[,，、\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
type Person = TalentState["people"][number];
type RecordItem = TalentState["applications"][number];

export function TalentProduct() {
  const { data: s, snapshot } = useRuntime<TalentState>();
  return (
    <Office
      key={
        s.role +
        s.dept +
        snapshot.history.find((h) => h.type.startsWith("$"))?.id
      }
    />
  );
}

function Office() {
  const { data: s, busy, run } = useRuntime<TalentState>();
  const hr = s.role === "HR";
  const tabs = hr
    ? [
        "简历导入",
        "人才档案",
        "岗位管理",
        "人岗匹配",
        "测评与就业",
        "培训管理",
        "智能问数",
      ]
    : s.role === "面试官"
      ? ["测评与就业"]
      : ["智能问数", "测评与就业"];
  const [tab, pick] = useState(tabs[0]),
    [which, select] = useState(0),
    [job, choose] = useState(0),
    [application, focus] = useState(0);
  const jobs = s.jobs.filter((j) => j.open);
  const people = s.people.filter((p) => !p.archived);
  const person = people.find((p) => p.id === which) ?? people[0];
  const vacancy = jobs.find((j) => j.id === job) ?? jobs[0];
  const agreements = s.applications.filter(
    (a) => hr || s.jobs.find((j) => j.id === a.job)?.dept === s.dept,
  );
  const active = agreements.find((a) => a.id === application) ?? agreements[0];
  const [text, write] = useState(sample),
    [alias, name] = useState(""),
    [tags, tag] = useState(""),
    [search, find] = useState(""),
    [question, ask] = useState(s.analysis?.question ?? analytics[0]),
    [topic, train] = useState("");
  const view = s.people.filter((p) =>
    [p.alias, ...p.tags, ...p.evidence.map((e) => e.skill)]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  const visible = view.find((p) => p.id === which) ?? view[0];
  const departments = [...new Set([s.dept, ...s.jobs.map((j) => j.dept)])];
  const label = (a: RecordItem) =>
    s.people.find((p) => p.id === a.person)?.alias +
    "  ·  " +
    s.jobs.find((j) => j.id === a.job)?.title +
    "  ·  " +
    a.stage;
  const target = (
    <label className="field">
      目标岗位
      <select
        value={vacancy?.id ?? 0}
        onChange={(e) => choose(+e.target.value)}
      >
        {!jobs.length && <option value={0}>请先开放岗位</option>}
        {jobs.map((j) => (
          <option key={j.id} value={j.id}>
            {j.dept} · {j.title}
          </option>
        ))}
      </select>
    </label>
  );
  const candidate = (
    <label className="field">
      候选人
      <select value={person?.id ?? 0} onChange={(e) => select(+e.target.value)}>
        {!people.length && <option value={0}>请先导入档案</option>}
        {people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.alias} · #{p.id}
          </option>
        ))}
      </select>
    </label>
  );
  const role = (
    <div className="box pad stack">
      <h3>教学身份</h3>
      <select
        aria-label="人才管理角色"
        disabled={busy}
        value={s.role}
        onChange={(e) =>
          run("identity", { role: e.target.value, dept: s.dept })
        }
      >
        <option>HR</option>
        <option>面试官</option>
        <option>部门负责人</option>
      </select>
      {!hr && (
        <select
          aria-label="可见部门"
          value={s.dept}
          disabled={busy}
          onChange={(e) =>
            run("identity", { role: s.role, dept: e.target.value })
          }
        >
          {departments.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
      )}
      <small>
        {hr
          ? "可管理岗位、导入档案和复核申请。"
          : s.role === "面试官"
            ? "仅录入本部门面试中的测评。"
            : "仅读取本部门申请与统计。"}
      </small>
      <p>
        可见申请 <b>{agreements.length}</b>　待复核{" "}
        <b>{agreements.filter((a) => a.stage === "待复核").length}</b>
      </p>
    </div>
  );
  async function create(match: boolean) {
    if (
      await run("resume", {
        text,
        alias: alias.trim() || undefined,
        tags: split(tags),
        job: match ? vacancy?.id : undefined,
      })
    ) {
      select(s.seq + 1);
      focus(0);
      find("");
      write("");
      name("");
      tag("");
      pick(match ? "测评与就业" : "人才档案");
    }
  }
  return (
    <Workbench tabs={tabs} tab={tab} onSelect={pick} aside={role}>
      <div className="rtHeader">
        <h2>{tab}</h2>
        <small>招聘与发展 · {s.role}</small>
      </div>
      {tab === "简历导入" && (
        <div className="box pad stack">
          <div>
            <h3>从简历生成可复核的评分卡</h3>
            <small>
              上传脱敏材料，或直接试用下方合成履历。请勿填写姓名、电话或证件信息。
            </small>
          </div>
          <ImportText
            label="上传简历 · PDF / DOCX / TXT / Markdown"
            accept=".pdf,.docx,.txt,.md,.markdown"
            onText={(v) => write(v)}
          />
          <label className="field">
            简历正文
            <textarea
              rows={5}
              value={text}
              maxLength={100000}
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="field">
              档案代号
              <input
                placeholder="留空自动编号"
                value={alias}
                maxLength={48}
                onChange={(e) => name(e.target.value)}
              />
            </label>
            <label className="field">
              人才标签
              <input
                placeholder="用逗号分隔，不参与打分"
                value={tags}
                onChange={(e) => tag(e.target.value)}
              />
            </label>
          </div>
          {target}
          <div className="row">
            <button
              className="action primary"
              disabled={busy || !vacancy || !text.trim()}
              onClick={() => create(true)}
            >
              解析并匹配岗位
            </button>
            <button
              className="action"
              disabled={busy || !text.trim()}
              onClick={() => create(false)}
            >
              仅建档
            </button>
            <button className="brand" onClick={() => write(sample)}>
              载入示例
            </button>
          </div>
          <small>
            规则编排 · 解析技能词典与在招岗位技能 → 合并重叠月份 → 核对技能证据
            → 等待人工复核。Real
            模式将正文发往当前自托管服务，档案不保存简历全文。
          </small>
        </div>
      )}
      {tab === "人才档案" && (
        <>
          <div className="box pad stack">
            <label className="row">
              <UserRoundSearch size={18} />
              <input
                className="grow"
                type="search"
                aria-label="人才检索"
                placeholder="按代号、技能或标签查找"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
            </label>
            <div className="max-h-60 overflow-auto">
              {view.map((p) => (
                <button
                  key={p.id}
                  className="choice"
                  aria-current={p === visible}
                  onClick={() => select(p.id)}
                >
                  {p.alias} · {p.months} 个月 {p.archived ? "／已归档" : ""}
                  <br />
                  <small>
                    {p.evidence.map((e) => e.skill).join(" · ") || "未识别技能"}
                  </small>
                </button>
              ))}
              {!view.length && <p>没有符合条件的档案。</p>}
            </div>
          </div>
          {visible && (
            <Profile
              key={visible.id}
              person={visible}
              match={() => {
                select(visible.id);
                pick("人岗匹配");
              }}
            />
          )}
        </>
      )}
      {tab === "岗位管理" && <Jobs />}
      {tab === "人岗匹配" && (
        <div className="box pad stack">
          {candidate}
          {target}
          {vacancy && (
            <p>
              要求 {vacancy.months} 个月 · {vacancy.skills.join("、")}
            </p>
          )}
          {person && (
            <p>
              履历 {person.months} 个月 ·{" "}
              {person.evidence.map((e) => e.skill).join("、") || "未识别技能"}
            </p>
          )}
          <button
            className="action primary"
            disabled={busy || !person || !vacancy}
            onClick={async () => {
              if (await run("match", { person: person.id, job: vacancy.id })) {
                focus(0);
                pick("测评与就业");
              }
            }}
          >
            生成评分卡
          </button>
          <small>同一人对同一岗位仅允许一条未关闭的申请。</small>
        </div>
      )}
      {tab === "测评与就业" &&
        (active ? (
          <>
            <label className="field">
              招聘申请
              <select
                value={active.id}
                onChange={(e) => focus(+e.target.value)}
              >
                {agreements.map((a) => (
                  <option key={a.id} value={a.id}>
                    {label(a)} · #{a.id}
                  </option>
                ))}
              </select>
            </label>
            <Review
              item={active}
              key={active.id + active.stage}
              train={(skill) => {
                select(active.person);
                train(skill);
                pick("培训管理");
              }}
            />
          </>
        ) : (
          <p>没有可见申请。</p>
        ))}
      {tab === "培训管理" && (
        <div className="box pad stack">
          {candidate}
          <label className="field">
            培训主题
            <input
              value={topic}
              maxLength={48}
              onChange={(e) => train(e.target.value)}
              placeholder="如 Docker 部署实操"
            />
          </label>
          <button
            className="action primary"
            disabled={!person || busy || !topic.trim()}
            onClick={async () => {
              if (await run("course", { person: person.id, topic })) train("");
            }}
          >
            安排培训
          </button>
          <Grid
            columns={["代号", "课程", "状态"]}
            rows={s.courses.map((c) => [
              s.people.find((p) => p.id === c.person)?.alias,
              c.topic,
              c.done ? (
                "已完成"
              ) : (
                <button
                  className="brand"
                  key={c.id}
                  disabled={busy}
                  onClick={() => run("complete", { id: c.id })}
                >
                  登记完成
                </button>
              ),
            ])}
          />
        </div>
      )}
      {tab === "智能问数" && (
        <div className="box pad stack">
          <div className="row">
            {analytics.map((q) => (
              <button
                key={q}
                className="action"
                aria-pressed={q === question}
                onClick={() => ask(q)}
              >
                {q}
              </button>
            ))}
          </div>
          <label className="field">
            选择模板或输入问题
            <input
              value={question}
              onChange={(e) => ask(e.target.value)}
              maxLength={48}
            />
          </label>
          <button
            className="action primary"
            disabled={busy}
            onClick={() => run("analytics", { question })}
          >
            执行 SQLite 查询
          </button>
          <small>
            招聘漏斗以申请为单位，同一人应聘多个岗位会分别计数。读权限和受控模板在执行前校验。
          </small>
          {s.analysis && (
            <>
              <h3>{s.analysis.question} · SQLite</h3>
              <pre className="terminal">
                {s.analysis.sql +
                  "\n绑定参数 " +
                  JSON.stringify(s.analysis.params)}
              </pre>
              <Grid
                columns={Object.keys(s.analysis.rows[0] ?? {})}
                rows={s.analysis.rows.map((r) =>
                  Object.values(r).map((v) =>
                    typeof v === "number" ? +v.toFixed(2) : v,
                  ),
                )}
              />
            </>
          )}
        </div>
      )}
    </Workbench>
  );
}

function Profile({ person: p, match }: { person: Person; match: () => void }) {
  const { busy, run } = useRuntime();
  const [alias, label] = useState(p.alias),
    [tags, write] = useState(p.tags.join("、"));
  const save = (archived: boolean) =>
    run("profile", { id: p.id, alias, tags: split(tags), archived });
  return (
    <div className="box pad stack">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">
          代号
          <input
            maxLength={48}
            value={alias}
            onChange={(e) => label(e.target.value)}
          />
        </label>
        <label className="field">
          标签
          <input value={tags} onChange={(e) => write(e.target.value)} />
        </label>
      </div>
      <p>
        {p.source} · {p.months} 个月 · 隔离 {p.quarantined} 段可疑指令
      </p>
      <Grid
        columns={["技能", "原词", "清理后字符偏移"]}
        rows={p.evidence.map((e) => [e.skill, e.quote, e.offset])}
      />
      <div className="row">
        <button
          className="action"
          disabled={busy}
          onClick={() => save(p.archived)}
        >
          保存档案
        </button>
        <button
          className="action"
          disabled={busy}
          onClick={() => save(!p.archived)}
        >
          {p.archived ? "恢复档案" : "归档"}
        </button>
        {!p.archived && (
          <button className="brand" onClick={match}>
            匹配岗位 →
          </button>
        )}
      </div>
    </div>
  );
}

function Jobs() {
  const { data: s, busy, run } = useRuntime<TalentState>();
  const [title, label] = useState(""),
    [dept, org] = useState(s.dept),
    [skills, write] = useState(""),
    [months, exp] = useState("24");
  return (
    <div className="box pad stack">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="field">
          岗位名称
          <input
            maxLength={48}
            value={title}
            onChange={(e) => label(e.target.value)}
          />
        </label>
        <label className="field">
          部门
          <input
            value={dept}
            maxLength={48}
            onChange={(e) => org(e.target.value)}
          />
        </label>
        <label className="field">
          所需技能
          <input
            placeholder="逗号分隔，如 Python, SQL"
            value={skills}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <label className="field">
          最低经验月数
          <input
            type="number"
            min={0}
            max={720}
            value={months}
            onChange={(e) => exp(e.target.value)}
          />
        </label>
      </div>
      <button
        className="action primary"
        disabled={busy || months === ""}
        onClick={async () => {
          if (
            await run("job", {
              title,
              dept,
              months: +months,
              skills: split(skills),
            })
          ) {
            label("");
            write("");
          }
        }}
      >
        发布岗位
      </button>
      <small>新增自定义技能后导入的简历才会识别该技能。</small>
      {s.jobs.map((j) => (
        <div key={j.id} className="rtHeader line">
          <div>
            <strong>{j.title}</strong> · {j.dept}
            <br />
            <small>
              {j.months} 个月 · {j.skills.join("、")}
            </small>
          </div>
          <button
            disabled={busy}
            className="action"
            onClick={() => run("vacancy", { id: j.id })}
          >
            {j.open ? "暂停招聘" : "重新开放"}
          </button>
        </div>
      ))}
    </div>
  );
}

function Review({
  item: a,
  train,
}: {
  item: RecordItem;
  train: (skill: string) => void;
}) {
  const { data: s, busy, run } = useRuntime<TalentState>();
  const [tech, t] = useState(String(a.assessment?.technical ?? "")),
    [practice, p] = useState(String(a.assessment?.practice ?? "")),
    [note, n] = useState(a.assessment?.note ?? ""),
    [reason, r] = useState("");
  const person = s.people.find((x) => x.id === a.person)!,
    job = s.jobs.find((x) => x.id === a.job)!;
  return (
    <>
      <div className="box pad stack">
        <div className="rtHeader">
          <div>
            <small>岗位匹配度 · 仅供人工复核</small>
            <h2>{a.score} / 100</h2>
          </div>
          <span className="tag">{a.stage}</span>
        </div>
        <div className="bar">
          <i style={{ width: a.score + "%" }} />
        </div>
        <p>
          技能 {a.covered.length} / {job.skills.length} × 70 ={" "}
          {a.skills.toFixed(1)}
          <br />
          经验 {person.months} 个月 · 要求 {job.months} 个月，最高 30 分，得{" "}
          {a.experience.toFixed(1)}
        </p>
        <small>
          经验按履历月数与要求月数的比值计分，达到要求后封顶。岗位无年限要求时计满分。
          {person.source} · 隔离 {person.quarantined} 段可疑指令
        </small>
        <div className="row">
          技能证据{" "}
          {a.covered.map((skill) => (
            <span key={skill} className="tag">
              {
                person.evidence.find(
                  (e) => e.skill.toLowerCase() === skill.toLowerCase(),
                )?.quote
              }
            </span>
          ))}
          {!a.covered.length && "无"}
        </div>
        <div className="row">
          待核实 {a.gaps.length ? a.gaps.join("、") : "无"}
          {s.role === "HR" && a.gaps.length > 0 && (
            <button className="brand" onClick={() => train(a.gaps[0])}>
              安排培训 →
            </button>
          )}
        </div>
      </div>
      <div className="box pad stack">
        <h3>就业跟踪</h3>
        {a.trace.map((x) => (
          <p key={x.stage}>
            <small>{new Date(x.at).toLocaleString()}</small>　<b>{x.stage}</b>　
            {x.reason}
          </p>
        ))}
        {a.assessment && (
          <p>
            已测评 · 技术 {a.assessment.technical} / 实操{" "}
            {a.assessment.practice} · {a.assessment.note}
          </p>
        )}
        {a.stage === "面试中" && s.role !== "部门负责人" && (
          <>
            <div className="row">
              <label className="field">
                技术分
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={tech}
                  onChange={(e) => t(e.target.value)}
                />
              </label>
              <label className="field">
                实操分
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={practice}
                  onChange={(e) => p(e.target.value)}
                />
              </label>
            </div>
            <label className="field">
              测评依据
              <input
                maxLength={240}
                value={note}
                onChange={(e) => n(e.target.value)}
              />
            </label>
            <button
              className="action"
              disabled={busy || !tech || !practice || !note.trim()}
              onClick={() =>
                run("assess", {
                  id: a.id,
                  technical: +tech,
                  practice: +practice,
                  note,
                })
              }
            >
              记录测评
            </button>
          </>
        )}
        {s.role === "HR" && transitions[a.stage].length > 0 && (
          <>
            <label className="field">
              人工复核意见
              <input
                placeholder="填写推进或关闭申请的依据"
                maxLength={240}
                value={reason}
                onChange={(e) => r(e.target.value)}
              />
            </label>
            <div className="row">
              {transitions[a.stage].map((stage) => (
                <button
                  key={stage}
                  className={stage === "已关闭" ? "action" : "action primary"}
                  disabled={
                    busy ||
                    !reason.trim() ||
                    (stage === "已发意向" && !a.assessment)
                  }
                  onClick={() => run("advance", { id: a.id, stage, reason })}
                >
                  确认 · {stage}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  );
}
