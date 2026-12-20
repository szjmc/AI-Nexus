import type { ProjectSeed } from "@/db/seed-data/projects";

export const sections = {
  overview: "项目概览",
  workflow: "实操流程",
  runtime: "运行架构",
  debug: "命令调试",
  product: "业务体验",
  execution: "运行时代码",
  records: "运行监控",
  brief: "需求追踪",
  design: "架构视图",
  postgres: "生产模型",
  contract: "接口契约",
  source: "参考工程",
  verify: "测试与评估",
  fault: "故障注入",
  coach: "项目答辩",
  prd: "需求分析",
  architecture: "系统架构",
  database: "数据库设计",
  api: "API 接口",
  code: "核心代码",
  deploy: "部署运维",
  incidents: "故障排查",
  tasks: "项目任务",
  interview: "面试实战",
};
export type Section = keyof typeof sections;
export const stages = [
  "业务分析",
  "架构设计",
  "数据库设计",
  "API 开发",
  "核心功能",
  "测试验证",
  "部署上线",
];
export const destinations: Section[] = [
  "prd",
  "architecture",
  "database",
  "api",
  "code",
  "incidents",
  "deploy",
];
export type Task = ProjectSeed["tasks"][number] & {
  id: number;
  status: "todo" | "in_progress" | "paused" | "done";
  notes: string;
  updatedAt?: string;
  submissionLink?: string;
};
export type Spec = {
  background: string;
  prdGoals: string[];
  prdNonGoals: string[];
  archLayers: { layer: string; components: string[]; note: string }[];
  techChoices: { topic: string; choice: string; reason: string }[];
  businessFlow: string[];
  dataFlow: string[];
  erEntities: { table: string; pk: string; fields: string; relation: string }[];
  apis: { method: string; path: string; desc: string; auth: string }[];
  dirTree: string;
  coreCodeTitle: string;
  coreCode: string;
  deployYaml: string;
  perfPlan: string[];
  challenges: string[];
  troubleshooting: { symptom: string; rootCause: string; resolution: string }[];
  interviewPitch: string;
  interviewFollowUps: { q: string; a: string }[];
  targetMetrics: { label: string; kind: string; value: string }[];
};
export type Project = Omit<ProjectSeed, "specJson" | "tasks"> & {
  id: number;
  specJson: Spec;
};
export type Detail = {
  project: Project;
  tasks: Task[];
  isDemoPreview: boolean;
};
export type Listing = Project & {
  totalTasks: number;
  doneTasks: number;
  progressPct: number;
  currentPhase: string;
  lastStudy: string | null;
  started: boolean;
};
export function stage(title: string) {
  const explicit = stages.findIndex((s) => title.startsWith(s + " ·"));
  if (explicit >= 0) return explicit;
  if (/部署|K8s|挂载/.test(title)) return 6;
  if (/测试|回归|评估报告/.test(title)) return 5;
  if (/Schema|数据表/.test(title)) return 2;
  if (/SSE|Server/.test(title)) return 3;
  if (/编排|决策流|Supervisor/.test(title)) return 1;
  return 4;
}
export function progress(tasks: Pick<Task, "status" | "title">[]) {
  const doneTasks = tasks.filter((t) => t.status === "done").length;
  const pending =
    tasks.find((t) => t.status === "in_progress") ??
    tasks.find((t) => t.status === "paused") ??
    tasks.find((t) => t.status !== "done");
  return {
    doneTasks,
    totalTasks: tasks.length,
    started: tasks.some((t) => t.status !== "todo"),
    progressPct: tasks.length
      ? Math.round((doneTasks * 100) / tasks.length)
      : 0,
    currentPhase: pending
      ? stages[stage(pending.title)]
      : tasks.length
        ? "已完成"
        : "待规划",
  };
}
export function supplemental(p: Project, titles: string[]) {
  const s = p.specJson;
  const goals = [
    "界定" + p.industry + "的业务边界",
    "追踪" + s.businessFlow[0],
    "验证 " + s.erEntities[0].table + " 表约束",
    "调试 " + s.apis[0].path,
    s.coreCodeTitle,
    "复现" + s.troubleshooting[0].symptom,
    "演练服务启动和健康检查",
  ];
  const criteria = [
    "列出用户、输入、成功条件和一项非目标",
    "标注至少一条正常路径和一个失败分支",
    "执行插入和关联查询，验证外键行为",
    "保存一个成功响应和一个错误响应",
    "解释关键输入并运行一次业务查询",
    "记录故障参数、前后结果与根因",
    "按依赖顺序启动并记录故障恢复日志",
  ];
  return stages.flatMap((name, i) =>
    titles.some((title) => stage(title) === i)
      ? []
      : [
          {
            phase: name,
            phaseOrder: i + 1,
            taskOrder: 100 + i,
            title: name + " · " + goals[i],
            description: goals[i],
            deliverable: criteria[i],
            acceptanceCriteria: criteria[i],
            estimatedHours: 1,
          },
        ],
  );
}

type Blueprint = {
  roles: string[];
  pain: string;
  paths: number[][];
  links: [number, number][];
  knowledge: string;
  query: string;
};
const plans: Record<string, Blueprint> = {
  "PRJ-01": {
    roles: ["知识管理员", "员工", "评测员"],
    pain: "文件分散且部门权限不同，答案难追溯原文。",
    paths: [
      [0, 2, 3, 4],
      [0, 1, 2, 4],
    ],
    links: [
      [1, 2],
      [0, 0],
      [1, 1],
      [1, 1],
      [2, 3],
    ],
    knowledge: "RAG",
    query:
      "SELECT d.title, c.content FROM documents d JOIN document_chunks c ON d.id=c.doc_id WHERE d.tenant_id=1 AND d.status='ready';",
  },
  "PRJ-02": {
    roles: ["候选人", "招聘专员", "业务主管"],
    pain: "经历重复计入、评分缺少证据，还需限制敏感信息访问。",
    paths: [
      [0, 2, 1, 3],
      [0, 1, 2, 3],
    ],
    links: [
      [0, 0],
      [1, 2],
      [0, 0],
      [2, 3],
    ],
    knowledge: "LangGraph",
    query:
      "SELECT c.masked_name, j.title, e.reviewer_status FROM applications a JOIN candidates c ON a.candidate_id=c.id JOIN job_descriptions j ON a.job_id=j.id JOIN evaluations e ON e.app_id=a.id;",
  },
  "PRJ-03": {
    roles: ["值班工程师", "审批人", "审计员"],
    pain: "跨系统定位耗时，高风险操作可能绕过审批或重复执行。",
    paths: [
      [0, 1, 2],
      [0, 1, 2, 0],
    ],
    links: [
      [1, 1],
      [0, 0],
      [2, 2],
    ],
    knowledge: "MCP",
    query:
      "SELECT t.title,a.status FROM tickets t JOIN approval_requests a ON t.id=a.ticket_id WHERE a.status='pending';",
  },
  "PRJ-04": {
    roles: ["选品运营", "采购员", "审批人"],
    pain: "核价、预测与补货分离，单一销量预测容易低估缺货风险。",
    paths: [
      [0, 2, 1, 2, 0],
      [0, 1, 2],
    ],
    links: [
      [0, 0],
      [1, 1],
      [0, 2],
    ],
    knowledge: "Agent",
    query:
      "SELECT s.title,q.price,p.qty,ROUND(q.price*p.qty,2) AS budget FROM skus s JOIN supplier_quotes q ON q.sku_id=s.id JOIN replenishment_plans p ON p.sku_id=s.id;",
  },
  "PRJ-05": {
    roles: ["数据管理员", "训练工程师", "发布负责人"],
    pain: "重复数据和模板差异会造成离线评估与上线表现不一致。",
    paths: [
      [0, 1, 2, 3],
      [0, 2, 3],
    ],
    links: [
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 2],
    ],
    knowledge: "LoRA",
    query:
      "SELECT d.name,j.method,a.stage FROM datasets d JOIN train_jobs j ON j.dataset_id=d.id JOIN model_artifacts a ON a.job_id=j.id;",
  },
  "PRJ-06": {
    roles: ["应用开发者", "平台运维", "财务管理员"],
    pain: "多模型路由缺乏统一限流、故障切换和成本归集。",
    paths: [
      [0, 1, 2, 3],
      [0, 1, 2, 1, 3],
    ],
    links: [
      [1, 0],
      [0, 1],
      [0, 1],
      [2, 2],
    ],
    knowledge: "vLLM",
    query:
      "SELECT k.tenant_id,SUM(l.in_tok+l.out_tok) AS tokens,SUM(l.cost_usd) AS cost FROM usage_logs l JOIN virtual_keys k ON k.id=l.key_id GROUP BY k.tenant_id;",
  },
};
export function plan(p: Project): Blueprint {
  const s = p.specJson;
  return (
    plans[p.code] ?? {
      roles: ["业务用户", "管理员"],
      pain: s.background,
      paths: [s.archLayers.map((_, i) => i)],
      links: s.archLayers.map((_, i) => [
        i % s.apis.length,
        i % s.erEntities.length,
      ]),
      knowledge: p.stackJson[0],
      query: "SELECT * FROM " + s.erEntities[0].table,
    }
  );
}
export function related(p: Project, layer: number) {
  const [api, table] = plan(p).links[layer] ?? [0, 0];
  return { api, table, layer, code: 1 };
}
export const knowledge = (q: string) =>
  "/knowledge?mode=directory&q=" + encodeURIComponent(q);
export const technology = (q: string) => "/compare?q=" + encodeURIComponent(q);
export function role(t: string) {
  return [
    /Next|React/i,
    /FastAPI|Go$/i,
    /Agent|MCP|LangGraph|Skills/i,
    /BGE|rerank|RAGAS/i,
    /vLLM|SGLang|VLM|PEFT|LightGBM|Factory|TRL/i,
    /PostgreSQL|pgvector|MinIO|Redis/i,
    /Kafka|Celery|Queue/i,
    /PII|Presidio|sqlglot|Sandbox/i,
    /Grafana|Langfuse|Prometheus/i,
  ].findIndex((r) => r.test(t));
}
export const groups = [
  "前端",
  "后端",
  "Agent",
  "RAG",
  "模型服务",
  "数据存储",
  "消息队列",
  "安全权限",
  "可观测性",
  "部署基础设施",
];
export function techGroups(p: Project) {
  const tech = [
    ...new Set([
      ...p.stackJson,
      ...p.specJson.archLayers.flatMap((l) =>
        l.components.filter((t) =>
          /Celery|SSO|RBAC|令牌桶|鉴权|MinIO|K8s|Prometheus/.test(t),
        ),
      ),
    ]),
  ];
  return groups.map((name, i) => ({
    name,
    tools: tech.filter(
      (t) =>
        (/SSO|RBAC|令牌桶|鉴权/.test(t) ? 7 : role(t) < 0 ? 9 : role(t)) === i,
    ),
  }));
}
