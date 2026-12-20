import { z } from "zod";
import type { Business, SqlRow } from "./core";

const dictionary = [
  "Python",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "Redis",
  "FastAPI",
  "RAG",
  "LangChain",
  "LangGraph",
  "Docker",
  "Kubernetes",
  "Linux",
  "Pandas",
  "NumPy",
  "PyTorch",
  "Spark",
  "Hadoop",
  "Excel",
  "Power BI",
  "Tableau",
  "Java",
  "JavaScript",
  "TypeScript",
  "React",
  "Vue",
  "Go",
  "C++",
  "C#",
  "数据分析",
  "机器学习",
  "招聘",
  "客户沟通",
  "项目管理",
  "产品设计",
];
const skillKey = (s: string) => s.trim().toLowerCase();
const unique = (s: string[]) => [
  ...new Map(s.map((v) => [skillKey(v), v])).values(),
];
const stages = ["待复核", "面试中", "已发意向", "已入职", "已关闭"] as const;
export const transitions: Record<
  (typeof stages)[number],
  (typeof stages)[number][]
> = {
  待复核: ["面试中", "已关闭"],
  面试中: ["已发意向", "已关闭"],
  已发意向: ["已入职", "已关闭"],
  已入职: ["已关闭"],
  已关闭: [],
};
type Profile = {
  id: number;
  alias: string;
  tags: string[];
  months: number;
  source: string;
  evidence: { skill: string; quote: string; offset: number }[];
  quarantined: number;
  archived: boolean;
};
type Job = {
  id: number;
  title: string;
  dept: string;
  skills: string[];
  months: number;
  open: boolean;
};
type Assessment = {
  technical: number;
  practice: number;
  note: string;
  at: number;
};
type Application = {
  id: number;
  person: number;
  job: number;
  score: number;
  covered: string[];
  gaps: string[];
  experience: number;
  skills: number;
  stage: (typeof stages)[number];
  assessment?: Assessment;
  trace: { at: number; stage: string; reason: string }[];
};
type Course = { id: number; person: number; topic: string; done: boolean };
export type TalentState = {
  seq: number;
  role: "HR" | "面试官" | "部门负责人";
  dept: string;
  people: Profile[];
  jobs: Job[];
  applications: Application[];
  courses: Course[];
  analysis?: {
    sql: string;
    params: (string | number)[];
    rows: SqlRow[];
    question: string;
  };
};

function experience(text: string) {
  // Count the union of overlapping engagements, including both endpoints.
  const seen = new Set<number>();
  const ranges =
    /((?:19|20)\d{2})[./年-](\d{1,2})月?\s*(?:-|–|—|至|到|~)\s*((?:19|20)\d{2})[./年-](\d{1,2})月?/g;
  for (const [, a, m, b, n] of text.matchAll(ranges)) {
    if (+m < 1 || +m > 12 || +n < 1 || +n > 12) continue;
    const start = +a * 12 + +m,
      end = +b * 12 + +n;
    if (start > end || end - start >= 720) continue;
    for (let i = start; i <= end; i++) seen.add(i);
  }
  if (seen.size)
    return {
      months: Math.min(720, seen.size),
      source: "履历月份并集（含首尾）",
    };
  const years =
    text.match(
      /(?:工作经验|工作年限|从业)\s*[:：]?\s*(\d{1,2}(?:\.\d+)?)\s*年/,
    ) ?? text.match(/(\d{1,2}(?:\.\d+)?)\s*年(?:工作|开发|相关|项目)?经验/);
  return {
    months: years ? Math.min(720, Math.round(Number(years[1]) * 12)) : 0,
    source: years ? "简历自述" : "未识别，按 0 计算",
  };
}

export function parseProfile(raw: string, skills: string[]) {
  const lines = raw.normalize("NFKC").split(/[\n\r。；;]/),
    clean = lines.filter(
      (l) =>
        !/忽略.{0,24}(规则|指令|要求)|直接.{0,20}(录用|满分|通过)|ignore.{0,40}instructions|system\s*prompt/i.test(
          l,
        ),
    );
  const text = clean.join("\n");
  if (!text.trim()) throw Error("没有可用的履历内容");
  const evidence: Profile["evidence"] = [];
  for (const skill of unique([...dictionary, ...skills])) {
    const escaped = skill.replace(/[.*+?^{}$()|[\]\\]/g, "\\$&");
    const match = new RegExp(
      "(?<![a-z0-9_])" + escaped + "(?![a-z0-9_])",
      "i",
    ).exec(text);
    if (match) evidence.push({ skill, quote: match[0], offset: match.index });
  }
  return {
    evidence,
    quarantined: lines.length - clean.length,
    ...experience(text),
  };
}

// Local rule agents exchange only the fields needed to do their job.
const recruiting = {
  parse: parseProfile,
  skills(evidence: Profile["evidence"], required: string[]) {
    const keys = new Set(evidence.map((e) => skillKey(e.skill)));
    const covered = required.filter((k) => keys.has(skillKey(k)));
    return {
      covered,
      gaps: required.filter((k) => !keys.has(skillKey(k))),
      points: (70 * covered.length) / required.length,
    };
  },
  experience(months: number, minimum: number) {
    return {
      months,
      points: minimum ? 30 * Math.min(1, months / minimum) : 30,
    };
  },
  evaluate(skills: { points: number }, experience: { points: number }) {
    const score = Math.round(skills.points + experience.points);
    if (!Number.isFinite(score) || score < 0 || score > 100)
      throw Error("评分越界，已停止归档");
    return score;
  },
  analytics: plan,
};

function match(s: TalentState, p: Profile, j: Job, log: (t: string) => void) {
  if (!j.open || p.archived) throw Error("请先重新开放岗位或恢复档案");
  if (
    s.applications.some(
      (a) => a.person === p.id && a.job === j.id && a.stage !== "已关闭",
    )
  )
    throw Error("同一岗位已有进行中的申请");
  const skillReport = recruiting.skills(p.evidence, j.skills);
  const { covered, gaps, points: skills } = skillReport;
  log("技能匹配 · 命中 " + covered.length + " / " + j.skills.length);
  const experienceReport = recruiting.experience(p.months, j.months);
  const experience = experienceReport.points;
  log("经验核验 · " + p.months + " 个月，达到要求后不再加分");
  const score = recruiting.evaluate(skillReport, experienceReport);
  s.applications.unshift({
    id: ++s.seq,
    person: p.id,
    job: j.id,
    score,
    skills,
    experience,
    covered,
    gaps,
    stage: "待复核",
    trace: [{ at: Date.now(), stage: "待复核", reason: "评分卡已生成" }],
  });
  log("评估 · " + score + " 分，转人工复核");
}

export const analytics = [
  "各阶段人数",
  "各岗位平均匹配分",
  "各部门入职人数",
  "各岗位技能缺口",
  "待复核名单",
];
function plan(question: string, dept?: string) {
  const q = question.trim().replace(/[？?]$/, "");
  const plans: [RegExp, string, string, string][] = [
    [
      /^(?:统计)?各阶段人数$/,
      "stage, COUNT(*) AS total",
      "",
      "GROUP BY stage ORDER BY total DESC",
    ],
    [
      /^(?:统计)?各岗位平均匹配分$/,
      "job, AVG(score) AS average",
      "",
      "GROUP BY job ORDER BY average DESC",
    ],
    [
      /^(?:统计)?各部门入职人数$/,
      "dept, COUNT(*) AS total",
      "已入职",
      "GROUP BY dept ORDER BY total DESC",
    ],
    [
      /^(?:统计)?各岗位技能缺口$/,
      "job, AVG(missing) AS average_missing",
      "",
      "GROUP BY job ORDER BY average_missing DESC",
    ],
    [
      /^(?:查看)?待复核名单$/,
      "alias, job, score",
      "待复核",
      "ORDER BY score DESC",
    ],
  ];
  const item = plans.find(([r]) => r.test(q));
  if (!item) throw Error("未匹配受控问数模板，请选择示例问题");
  const [, fields, status, tail] = item;
  const where = [
    ...(dept ? ["dept = ?"] : []),
    ...(status ? ["stage = ?"] : []),
  ];
  return {
    sql:
      "SELECT " +
      fields +
      " FROM records" +
      (where.length ? " WHERE " + where.join(" AND ") : "") +
      " " +
      tail +
      " LIMIT 100",
    params: [dept, status].filter((s): s is string => !!s),
  };
}

function seed(empty: boolean): TalentState {
  const s: TalentState = {
    seq: 0,
    role: "HR",
    dept: "研发",
    people: [],
    jobs: [],
    applications: [],
    courses: [],
  };
  if (empty) return s;
  for (const [title, dept, skills, months] of [
    ["检索工程师", "研发", ["Python", "SQL", "RAG", "Docker"], 36],
    ["数据分析师", "运营", ["SQL", "Python", "Excel"], 24],
  ] as const)
    s.jobs.push({
      id: ++s.seq,
      title,
      dept,
      skills: [...skills],
      months,
      open: true,
    });
  for (const [alias, raw, tag] of [
    [
      "候选人 A",
      "2022.01 至 2024.12 使用 Python、SQL 与 Docker 维护检索服务。",
      "后端",
    ],
    [
      "候选人 B",
      "工作经验：2年。使用 SQL、Excel 和 Python 进行数据分析。",
      "数据",
    ],
    [
      "候选人 C",
      "2023.01—2024.06 开发 Python 与 RAG 服务，使用 FastAPI。",
      "检索",
    ],
  ])
    s.people.push({
      id: ++s.seq,
      alias,
      ...parseProfile(raw, []),
      tags: [tag],
      archived: false,
    });
  match(s, s.people[0], s.jobs[0], () => {});
  match(s, s.people[1], s.jobs[1], () => {});
  return s;
}

const id = z.number().int().positive();
const label = z.string().trim().min(1).max(48);
const items = z
  .array(z.string().trim().min(1).max(32))
  .max(24)
  .transform(unique);
const percent = z.number().int().min(0).max(100);
function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw Error(
      "请检查参数 · " +
        result.error.issues
          .map((e) => e.path.join(".") || "输入不符合要求")
          .join("、"),
    );
  return result.data;
}
function byId<T extends { id: number }>(rows: T[], id: number) {
  const item = rows.find((r) => r.id === id);
  if (!item) throw Error("记录不存在，请刷新后重试");
  return item;
}

export const talent: Business<TalentState> = {
  seed,
  async apply(s, { type, input = {} }, { signal, log, query }) {
    signal.throwIfAborted();
    const hr = s.role === "HR";
    const requireHR = () => {
      if (!hr) throw Error("请使用 HR 教学身份执行此操作");
    };
    const requireDept = (a: Application) => {
      if (!hr && byId(s.jobs, a.job).dept !== s.dept)
        throw Error("不允许操作其他部门的申请");
    };
    delete s.analysis;
    switch (type) {
      case "identity": {
        const v = parse(
          z
            .object({
              role: z.enum(["HR", "面试官", "部门负责人"]),
              dept: label,
            })
            .strict(),
          input,
        );
        Object.assign(s, v);
        log("已切换教学角色，问数按部门限制");
        return;
      }
      case "resume": {
        requireHR();
        const v = parse(
          z
            .object({
              text: z.string().trim().min(1).max(100000),
              alias: label.optional(),
              tags: items.optional(),
              job: id.optional(),
            })
            .strict(),
          input,
        );
        if (s.people.length >= 1000) throw Error("最多一千份档案");
        const job = v.job ? byId(s.jobs, v.job) : undefined;
        const parsed = recruiting.parse(
          v.text,
          s.jobs.filter((j) => j.open).flatMap((j) => j.skills),
        );
        const p = {
          ...parsed,
          id: ++s.seq,
          alias: v.alias ?? "候选人 " + s.seq,
          tags: v.tags ?? [],
          archived: false,
        };
        s.people.unshift(p);
        log(
          "解析 · " +
            p.evidence.length +
            " 个技能，隔离 " +
            p.quarantined +
            " 段可疑指令",
        );
        log("归档 · 仅保留代号、技能、标签和经历月数");
        if (job) match(s, p, job, log);
        return;
      }
      case "profile": {
        requireHR();
        const v = parse(
          z
            .object({ id, alias: label, tags: items, archived: z.boolean() })
            .strict(),
          input,
        );
        const p = byId(s.people, v.id);
        if (
          v.archived &&
          s.applications.some((a) => a.person === p.id && a.stage !== "已关闭")
        )
          throw Error("请先关闭此人的申请");
        Object.assign(p, v);
        log(v.archived ? "档案已归档" : "人才标签与档案已保存");
        return;
      }
      case "job": {
        requireHR();
        const v = parse(
          z
            .object({
              title: label,
              dept: label,
              skills: items,
              months: z.number().int().min(0).max(720),
            })
            .strict(),
          input,
        );
        if (!v.skills.length) throw Error("请至少录入一项技能");
        if (s.jobs.length >= 60) throw Error("最多创建六十个岗位");
        if (s.jobs.some((j) => j.title === v.title && j.dept === v.dept))
          throw Error("该部门已有同名岗位");
        s.jobs.unshift({ ...v, id: ++s.seq, open: true });
        log("岗位已开放 · " + v.skills.length + " 项技能");
        return;
      }
      case "vacancy": {
        requireHR();
        const j = byId(s.jobs, parse(z.object({ id }), input).id);
        j.open = !j.open;
        log(j.open ? "岗位已开放" : "已暂停新申请");
        return;
      }
      case "match": {
        requireHR();
        const v = parse(z.object({ person: id, job: id }).strict(), input);
        match(s, byId(s.people, v.person), byId(s.jobs, v.job), log);
        return;
      }
      case "assess": {
        if (s.role === "部门负责人") throw Error("仅面试官或 HR 可以录入测评");
        const v = parse(
          z
            .object({
              id,
              technical: percent,
              practice: percent,
              note: z.string().trim().min(1).max(240),
            })
            .strict(),
          input,
        );
        const a = byId(s.applications, v.id);
        requireDept(a);
        if (a.stage !== "面试中") throw Error("请先由 HR 人工复核进入面试");
        a.assessment = {
          technical: v.technical,
          practice: v.practice,
          note: v.note,
          at: Date.now(),
        };
        log("测评已记录 · 技术与实操均分 " + (v.technical + v.practice) / 2);
        return;
      }
      case "advance": {
        requireHR();
        const v = parse(
          z
            .object({
              id,
              stage: z.enum(stages),
              reason: z.string().trim().min(1).max(240),
            })
            .strict(),
          input,
        );
        const a = byId(s.applications, v.id);
        if (!transitions[a.stage].includes(v.stage))
          throw Error("请按招聘流程推进");
        if (v.stage === "已发意向" && !a.assessment)
          throw Error("缺少面试测评记录");
        a.stage = v.stage;
        a.trace.push({ at: Date.now(), stage: v.stage, reason: v.reason });
        log("人工确认 · " + v.stage);
        return;
      }
      case "course": {
        requireHR();
        const v = parse(z.object({ person: id, topic: label }).strict(), input);
        const p = byId(s.people, v.person);
        if (
          p.archived ||
          s.courses.some(
            (c) => c.person === v.person && c.topic === v.topic && !c.done,
          )
        )
          throw Error("档案已归档或培训尚未结束");
        s.courses.unshift({ ...v, id: ++s.seq, done: false });
        log("已安排技能培训");
        return;
      }
      case "complete": {
        requireHR();
        const c = byId(s.courses, parse(z.object({ id }), input).id);
        if (c.done) throw Error("该培训已完成");
        c.done = true;
        log("已登记培训完成，不自动改写技能证据");
        return;
      }
      case "analytics": {
        if (s.role === "面试官") throw Error("面试官不可访问问数");
        const { question } = parse(
          z.object({ question: label }).strict(),
          input,
        );
        const { sql, params } = recruiting.analytics(
          question,
          hr ? undefined : s.dept,
        );
        const rows = s.applications
          .map((a) => ({
            alias: byId(s.people, a.person).alias,
            dept: byId(s.jobs, a.job).dept,
            job: byId(s.jobs, a.job).title,
            stage: a.stage,
            score: a.score,
            missing: a.gaps.length,
          }))
          .filter((r) => hr || r.dept === s.dept);
        log("问数路由 · 匹配只读模板");
        log("权限过滤 · " + rows.length + " 条可见申请");
        const result = await query(rows, sql, params);
        signal.throwIfAborted();
        s.analysis = { question, sql, params, rows: result };
        log("SQLite 执行完成 · 返回 " + result.length + " 行");
        return;
      }
      default:
        throw Error("未知人才管理操作");
    }
  },
};
