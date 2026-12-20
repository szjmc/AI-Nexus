// Small executable equivalents of the business rules, independent of production services.
export const examples: Record<
  string,
  { title: string; why: string; source: string }
> = {
  "PRJ-01": {
    title: "权限预过滤与 RRF 融合",
    why: "两路召回先做相同的租户和角色校验，再按名次融合，避免把未授权的文档传入生成阶段。",
    source: `const viewer = { tenant: 1, role: "staff" };
const docs = [
  { id: "leave", tenant: 1, roles: ["staff"] },
  { id: "payroll", tenant: 1, roles: ["manager"] },
  { id: "travel", tenant: 1, roles: ["staff"] }
];
const visible = new Set(docs.filter(d =>
  d.tenant === viewer.tenant && d.roles.includes(viewer.role)
).map(d => d.id));
const dense = ["travel", "payroll", "leave"];
const lexical = ["payroll", "leave"];
const scores = new Map();
for (const channel of [dense, lexical]) {
  channel.filter(id => visible.has(id)).forEach((id, rank) => {
    scores.set(id, (scores.get(id) || 0) + 1 / (61 + rank));
  });
}
[...scores].sort((a,b) => b[1] - a[1]);`,
  },
  "PRJ-02": {
    title: "合并重叠的全职经历",
    why: "先按起始月份排序并合并时间区间。实习与重复月份不进入全职年限，最终结果交给招聘人员复核。",
    source: `const jobs = [
  {from:0,to:36,type:"full"},
  {from:12,to:36,type:"full"},
  {from:36,to:48,type:"intern"}
];
let end = 0, months = 0;
for (const j of jobs.filter(j => j.type === "full").sort((a,b)=>a.from-b.from)) {
  if (j.to < j.from) throw Error("日期顺序有误");
  months += Math.max(0, j.to - Math.max(end, j.from));
  end = Math.max(end, j.to);
}
({months, years: months/12});`,
  },
  "PRJ-03": {
    title: "审批状态与幂等检查",
    why: "只允许待审批状态转换一次。示例演示串行状态机，生产环境需数据库原子更新和审计。",
    source: `const ticket = {id:42, status:"pending"};
const audit = [];
function approve(role) {
  if (role !== "approver") throw Error("无审批权限");
  if (ticket.status !== "pending") return "忽略重复请求";
  ticket.status = "approved";
  audit.push(ticket.id);
  return "已批准";
}
const responses = [approve("approver"), approve("approver")];
({responses, audit});`,
  },
  "PRJ-04": {
    title: "毛利率与补货安全库存",
    why: "金额用整数分计算，预测分位数与现有库存独立参与补货决策。",
    source: `const sale = 12900, cost = 7200, freight = 1500;
const stock = 80, p50 = 100, p90 = 145;
if (sale <= 0) throw Error("售价必须为正");
const profit = sale - cost - freight;
const order = demand => Math.max(0, demand - stock);
({profitCents:profit, margin:(profit / sale * 100).toFixed(2)+"%",
  normal:order(p50), conservative:order(p90)});`,
  },
  "PRJ-05": {
    title: "训练样本去重与测试集隔离",
    why: "对输入做统一清洗，剔除重复问题和与评估集重叠的样本。",
    source: `const train = [" 退款时限 ", "退款时限", "订单查询", "发票开具"];
const evaluation = new Set(["订单查询"]);
const unique = new Set(train.map(q=>q.trim()).filter(Boolean));
const clean = [...unique].filter(q=>!evaluation.has(q));
({clean, removed:train.length-clean.length});`,
  },
  "PRJ-06": {
    title: "首字前切换健康上游",
    why: "跳过不健康节点。输出首个词元后禁止重试，以免用户收到两段不一致的答案。",
    source: `const models = [
  {id:"primary", healthy:false},
  {id:"backup", healthy:true}
];
const started = false;
function route() {
  if (started) throw Error("已经开始输出，不能切换");
  const target = models.find(m=>m.healthy);
  if (!target) throw Error("无健康上游");
  return {target:target.id, fallback:target!==models[0]};
}
route();`,
  },
};

export const traces: Record<
  string,
  { name: string; api: number; steps: [number, number, string][] }[]
> = {
  "PRJ-01": [
    {
      name: "员工问答",
      api: 1,
      steps: [
        [0, 0, "用户问题"],
        [0, 2, "租户与角色"],
        [2, 0, "权限内向量候选"],
        [2, 1, "关键词候选"],
        [3, 0, "融合排序"],
        [3, 1, "精选证据"],
        [3, 2, "答案片段"],
        [3, 3, "已校验引用"],
        [0, 1, "SSE 流"],
        [4, 0, "调用记录"],
      ],
    },
    {
      name: "文档摄取",
      api: 0,
      steps: [
        [0, 0, "文档与权限"],
        [2, 3, "对象地址"],
        [1, 0, "异步任务"],
        [1, 1, "解析文本"],
        [1, 2, "父子切片"],
        [1, 3, "向量"],
        [2, 0, "入库记录"],
      ],
    },
  ],
  "PRJ-02": [
    {
      name: "简历解析与匹配",
      api: 1,
      steps: [
        [0, 0, "简历"],
        [2, 0, "脱敏文本"],
        [2, 1, "可信内容"],
        [1, 1, "结构化经历"],
        [3, 2, "岗位候选"],
        [1, 2, "匹配证据"],
        [1, 3, "评分卡"],
        [0, 1, "人工复核"],
      ],
    },
    {
      name: "招聘漏斗分析",
      api: 2,
      steps: [
        [0, 2, "自然语言"],
        [1, 4, "SQL 草案"],
        [2, 2, "只读查询"],
        [3, 1, "汇总结果"],
      ],
    },
  ],
  "PRJ-03": [
    {
      name: "告警分诊",
      api: 0,
      steps: [
        [0, 0, "告警"],
        [1, 0, "排障意图"],
        [1, 1, "技能说明"],
        [2, 0, "授权请求"],
        [2, 2, "监控指标"],
        [1, 0, "诊断建议"],
      ],
    },
    {
      name: "审批恢复",
      api: 1,
      steps: [
        [0, 1, "审批结果"],
        [1, 2, "恢复检查点"],
        [2, 0, "授权动作"],
        [2, 1, "工单状态"],
        [0, 2, "审计记录"],
      ],
    },
  ],
  "PRJ-04": [
    {
      name: "选品评估",
      api: 0,
      steps: [
        [0, 0, "SKU"],
        [2, 0, "并行任务"],
        [1, 0, "卖点"],
        [1, 1, "毛利"],
        [1, 3, "侵权风险"],
        [2, 1, "决策卡"],
        [2, 2, "复核结果"],
      ],
    },
    {
      name: "补货预测",
      api: 1,
      steps: [
        [0, 0, "历史销量"],
        [1, 2, "销量分位数"],
        [2, 1, "补货计划"],
        [0, 2, "审批单"],
      ],
    },
  ],
  "PRJ-05": [
    {
      name: "训练任务",
      api: 1,
      steps: [
        [0, 0, "训练数据"],
        [1, 1, "清洗样本"],
        [1, 0, "数据集地址"],
        [0, 3, "显存计划"],
        [2, 0, "GPU 作业"],
        [2, 1, "适配器"],
        [1, 2, "模型版本"],
      ],
    },
    {
      name: "评估与发布",
      api: 2,
      steps: [
        [1, 2, "候选模型"],
        [3, 0, "评测结果"],
        [3, 1, "量化产物"],
        [3, 2, "发布服务"],
      ],
    },
  ],
  "PRJ-06": [
    {
      name: "推理与计费",
      api: 0,
      steps: [
        [0, 0, "请求"],
        [0, 1, "租户身份"],
        [0, 2, "配额"],
        [1, 0, "上游选择"],
        [2, 0, "响应流"],
        [3, 0, "用量账单"],
        [3, 1, "监控指标"],
      ],
    },
    {
      name: "主备切换",
      api: 0,
      steps: [
        [0, 0, "请求"],
        [1, 0, "主节点"],
        [1, 1, "熔断事件"],
        [1, 2, "备用节点"],
        [2, 2, "备用响应"],
      ],
    },
  ],
};

export const coreComponents: Record<string, [number, number]> = {
  "PRJ-01": [3, 0],
  "PRJ-02": [1, 1],
  "PRJ-03": [1, 2],
  "PRJ-04": [1, 1],
  "PRJ-05": [1, 1],
  "PRJ-06": [1, 2],
};
