import { useState } from "react";
import { useStudio } from "../projects/context";
import { Ready, useRuntime } from "./context";
import { useEnvironment } from "./environment";
import { Grid } from "./shared";
import { examples } from "@/runtime/datasets";
import { errorText, validateCommand, type Code } from "@/runtime/core";
import type { Section } from "@/lib/project-studio";

type Flow = {
  name: string;
  source: string;
  entities: string;
  steps: [string, string, string, string][];
};
export const flows: Record<Code, Flow> = {
  "PRJ-01": {
    name: "从文档到可核验的回答",
    source: "rag",
    entities:
      "知识库 → 文档及历史版本 → 切片。会话按所有者保存问答，引用指向具体版本的切片。",
    steps: [
      [
        "文档入库",
        "upload reparse",
        "编辑者清洗文本，建立切片、词频与向量索引。",
        "正文为空、无权编辑或超过切片上限时拒绝写入。",
      ],
      [
        "检索与问答",
        "retrieve ask",
        "按租户、部门、启用状态筛选，在可见切片中检索并生成带引用的回答。",
        "缺少有效证据时拒答，未配置的外部模型不能被调用。",
      ],
      [
        "核查引用",
        "feedback",
        "读者对照原文给当前回答反馈。",
        "会话归属和来源可见性限制可访问的记录。",
      ],
      [
        "回归评估",
        "golden evaluate",
        "登记参考切片，使用同一套检索参数统计命中与耗时。",
        "文档或权限变更后需重新核实标注。",
      ],
    ],
  },
  "PRJ-02": {
    name: "从简历到入职",
    source: "talent",
    entities:
      "人才与岗位通过申请关联，每份申请保留阶段轨迹和测评。培训记录归属人才。",
    steps: [
      [
        "建立档案",
        "resume profile",
        "HR 从简历抽取技能证据和经历区间，核对标签。",
        "重复档案须人工核实，指令性文本不作为技能依据。",
      ],
      [
        "匹配岗位",
        "job match",
        "按岗位技能和经验要求给出匹配依据。",
        "已关闭的岗位和已归档的档案不能继续匹配。",
      ],
      [
        "人工复核",
        "assess advance",
        "待复核 → 面试中 → 已发意向 → 已入职。每次推进都保留理由。",
        "测评和权限校验失败会阻止越级推进。",
      ],
      [
        "培训与问数",
        "course complete analytics",
        "登记培训进度，按角色生成受控 SQL 并在 SQLite 执行。",
        "未命中查询模板时要求更换问题。",
      ],
    ],
  },
  "PRJ-03": {
    name: "从告警到验收",
    source: "ops",
    entities:
      "工单关联设备和技能，工具绑定决定实际调用。执行轨迹与工单状态一起保存。",
    steps: [
      [
        "识别意图",
        "ticket",
        "值班员选择设备并提交工单，按文本选择工具和分派组，设置 SLA 时限。",
        "未知设备不会创建工单。",
      ],
      [
        "分派与执行",
        "assign execute",
        "待分派 → 处理中。执行器读取设备状态或搜索处理手册。",
        "重启请求进入待审批，尚未修改设备。",
      ],
      [
        "主管审批",
        "approve reject",
        "主管批准后执行重启并检查结果，驳回则退回处理中。",
        "值班员不能代替主管放行。",
      ],
      [
        "验收关闭",
        "close",
        "已解决 → 已关闭，保留执行结果与 SLA 时间。",
        "未解决的工单不能直接关闭。",
      ],
    ],
  },
  "PRJ-04": {
    name: "从选品到入库",
    source: "commerce",
    entities:
      "商品以 SKU 标识，报价和合规记录随商品保存，采购单通过 SKU 关联库存。",
    steps: [
      [
        "维护商品",
        "import edit",
        "运营人员导入商品并核对每日销量。",
        "表头错误、缺少销量或 SKU 冲突时整批拒绝。",
      ],
      [
        "核价与复核",
        "save quote adopt review",
        "采购员比较供应商报价，按汇率、配送和费率计算单件利润。",
        "测算草稿不参与采购，合规风险需要人工处置。",
      ],
      [
        "生成补货单",
        "plan",
        "依据销量、交期、现有和在途库存计算数量。",
        "利润不足、风险未解除或存在待批订单时拦截。",
      ],
      [
        "审批与收货",
        "approve reject receive",
        "待审批 → 在途 → 已入库。确认收货后增加库存。",
        "已驳回或已入库的单据不能再次收货。",
      ],
    ],
  },
  "PRJ-05": {
    name: "从标注样本到版本对比",
    source: "tuning",
    entities:
      "数据集版本包含训练与验证样本，训练任务和评估报告通过版本编号关联。",
    steps: [
      [
        "清洗划分",
        "dataset",
        "数据管理员解析 JSON 或 JSONL，去重后按稳定顺序划分训练集与验证集。",
        "同一问题有冲突标注或有效样本不足时终止。",
      ],
      [
        "配置任务",
        "simulate submit",
        "校验 LoRA 或 QLoRA 参数，创建教学任务或向自有训练服务提交。",
        "没有训练服务时无法提交 GPU 作业。",
      ],
      [
        "演练批次",
        "step stop",
        "待演练 → 演练中 → 演练完成。逐轮计算批次数。",
        "已停止或结束的任务不能继续演练。",
      ],
      [
        "验证模型",
        "baseline evaluate",
        "在同一验证集对比检索基线和实际导入的预测，计算完全匹配与字符 F1。",
        "预测数量须与验证集样本数一致。",
      ],
    ],
  },
  "PRJ-06": {
    name: "从客户端请求到计费",
    source: "gateway",
    entities:
      "每个虚拟客户端有独立用量窗口。模型记录熔断状态，回执记录尝试路径与计费。",
    steps: [
      [
        "注册副本",
        "model configure",
        "管理员设置单价、服务绑定与可用状态。",
        "重复名称和未连接的推理服务不能注册。",
      ],
      [
        "管理访问",
        "key revoke",
        "为客户端分配虚拟标识，撤销后拒绝访问。",
        "失效客户端收到 401，不消耗调用预算。",
      ],
      [
        "配置策略",
        "policy",
        "按每个客户端限制 QPS、RPM、TPM，设置重试与冷却。",
        "超出请求频率或 Token 预算时返回 429。",
      ],
      [
        "路由与计费",
        "request",
        "轮询或优先选择指定副本，失败时尝试同类副本，成功后计算用量和费用。",
        "跳过熔断副本，耗尽重试预算后返回 503。",
      ],
    ],
  },
};

export function RuntimeDesign({ page }: { page: Section }) {
  return (
    <Ready>
      {page === "workflow" ? (
        <Business />
      ) : page === "debug" ? (
        <Debug />
      ) : (
        <Architecture />
      )}
    </Ready>
  );
}
function Business() {
  const { code, snapshot } = useRuntime();
  const { go } = useStudio();
  const flow = flows[code];
  const [step, select] = useState(0);
  const [title, commands, action, exception] = flow.steps[step];
  const events = snapshot.history.filter((x) =>
    commands.split(" ").includes(x.type),
  );
  return (
    <div className="stack">
      <div className="rtHeader">
        <h2>{flow.name}</h2>
        <button className="action primary" onClick={() => go("product")}>
          进入产品体验 →
        </button>
      </div>
      <p>
        选择下方环节，查看业务规则和当前环境的实操记录。每个环节可独立查看。
      </p>
      <div className="rtFlow">
        {flow.steps.map(([name, cmd], i) => (
          <button
            key={name}
            className="box pad"
            aria-pressed={step === i}
            onClick={() => select(i)}
          >
            <small>
              0{i + 1}　
              {
                snapshot.history.filter((x) => cmd.split(" ").includes(x.type))
                  .length
              }{" "}
              条记录
            </small>
            <strong>{name}</strong>
          </button>
        ))}
      </div>
      <div className="columns">
        <div className="box pad stack">
          <h3>{title}</h3>
          <p>{action}</p>
          <div className="rule">
            <strong>异常处理</strong>
            <p>{exception}</p>
          </div>
          <div className="rule">
            <strong>数据关系</strong>
            <p>{flow.entities}</p>
          </div>
          <div className="row">
            {commands.split(" ").map((c) => (
              <code className="tag" key={c}>
                {c}
              </code>
            ))}
            <button className="brand" onClick={() => go("execution")}>
              查看 {flow.source}.ts ↗
            </button>
          </div>
        </div>
        <aside className="box pad stack">
          <h3>最近执行 · {title}</h3>
          {events.length === 0 ? (
            <p>最近 100 条记录中还没有这个环节的操作。</p>
          ) : (
            events.slice(0, 6).map((e) => (
              <div className="line" key={e.id}>
                <strong>
                  {e.type} · {e.ms} ms
                </strong>
                <small>　{new Date(e.at).toLocaleString()}</small>
                {e.notes.map((note, i) => (
                  <p key={i}>{note}</p>
                ))}
              </div>
            ))
          )}
        </aside>
      </div>
    </div>
  );
}
function Architecture() {
  const { health, code, snapshot } = useRuntime<Record<string, unknown>>();
  const { profile } = useEnvironment();
  const { go } = useStudio();
  const flow = flows[code];
  const path = profile
    ? [
        "Real.execute",
        "Agent /v1/projects/" + code,
        "Registry.dispatch",
        flow.source + ".apply",
        health.capabilities[0] + " 事务",
      ]
    : [
        "Demo.execute",
        "Worker",
        "Registry.dispatch",
        flow.source + ".apply",
        "IndexedDB 事务",
      ];
  return (
    <div className="stack">
      <div className="rtHeader">
        <h2>产品运行架构 · {health.name}</h2>
        <button className="action" onClick={() => go("debug")}>
          调试命令 →
        </button>
      </div>
      <p>
        产品界面通过 Runtime Context 取得
        Manager。一次业务写入依次经过下列模块。
      </p>
      <ol className="rtChain">
        {path.map((item, i) => (
          <li className="box pad" key={item}>
            <small>0{i + 1}</small>
            <strong>{item}</strong>
          </li>
        ))}
      </ol>
      <div className="columns">
        <div className="box pad stack">
          <h3>数据模型 · v{snapshot.version}</h3>
          <p>{flow.entities}</p>
          <Grid
            columns={["当前快照中的集合", "记录数"]}
            rows={Object.entries(snapshot.data).flatMap(([k, v]) =>
              Array.isArray(v) ? [[k, v.length]] : [],
            )}
          />
          <small>
            {profile
              ? "服务端 nexus_snapshot 以主体和项目为复合主键，成功写入与 nexus_events 审计在同一事务提交。"
              : "本地 vault 按浏览器身份和项目区分。任务入队后由 Worker 计算，成功时在一个事务内写入结果并移除待办。"}
          </small>
        </div>
        <aside className="box pad stack">
          <h3>调用契约与取舍</h3>
          <p>
            读取快照 → 携带版本提交命令 → 校验项目和参数 → 在副本上执行 →
            提交新版快照。
          </p>
          <p>
            {profile
              ? "浏览器直连已授权的 Agent。GET 读取 JSON，POST 接收 SSE 片段，最终确认帧才表示已保存。"
              : "浏览器通过 postMessage 提交任务，Worker 逐段返回文本与最终快照。文件解析和业务计算无需算法 API。"}
          </p>
          <p>
            采用版本号防止其他窗口覆盖更新。每个项目保留最近 100 条操作，限制 12
            MiB。整份快照便于复现小规模实验，数据增长后需拆分存储与索引。
          </p>
          <div className="row">
            <button className="action" onClick={() => go("execution")}>
              打开实现源码
            </button>
            <button className="action" onClick={() => go("records")}>
              查看运行日志
            </button>
          </div>
        </aside>
      </div>
      <p className="muted">
        系统架构与数据库课程还包括面向生产的扩展设计。当前连接报告的能力为{" "}
        {health.capabilities.join("、")}。
      </p>
    </div>
  );
}
function Debug() {
  const { code, snapshot, run, busy, health } = useRuntime();
  const { profile } = useEnvironment();
  const example = examples[code];
  const [text, set] = useState(JSON.stringify(example, null, 2));
  const [error, fail] = useState(""),
    [result, save] = useState<number>();
  const history = {
    type: "$history",
    input: {
      sql: "SELECT type, COUNT(*) AS runs FROM records GROUP BY type ORDER BY runs DESC",
    },
  };
  function update(v: string) {
    set(v);
    fail("");
    save(undefined);
  }
  async function execute() {
    fail("");
    save(undefined);
    try {
      const body: unknown = JSON.parse(text);
      validateCommand(body);
      if (body.type !== example.type && body.type !== "$history")
        throw Error(
          "本页只支持当前项目示例命令和记录查询，其他操作请在产品体验中执行。",
        );
      if (
        body.type === example.type &&
        !confirm("将在当前运行环境新增业务数据，确认执行？")
      )
        return;
      if (await run(body.type, body.input)) save(snapshot.version + 1);
    } catch (e) {
      fail(
        e instanceof SyntaxError
          ? "不是有效的 JSON，请检查引号与逗号"
          : errorText(e),
      );
    }
  }
  return (
    <div className="stack">
      <h2>命令调试 · {health.name}</h2>
      <p>
        {profile
          ? "POST " + profile.url + "/v1/projects/" + code
          : "本机 Worker · " + code}
        　提交时自动携带版本 {snapshot.version}。该操作会保存到当前项目。
      </p>
      <div className="columns">
        <div className="box pad stack">
          <div className="row">
            <button
              className="action"
              onClick={() => update(JSON.stringify(example, null, 2))}
            >
              载入 {example.type} 示例
            </button>
            <button
              className="action"
              onClick={() => update(JSON.stringify(history, null, 2))}
            >
              查询操作次数
            </button>
          </div>
          <label className="field">
            command · JSON
            <textarea
              className="font-mono"
              rows={10}
              value={text}
              onChange={(e) => update(e.target.value)}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <div>
            <button
              disabled={busy || health.write === false}
              className="action primary"
              onClick={execute}
            >
              执行当前命令
            </button>
          </div>
        </div>
        <aside className="box pad stack">
          <h3>提交回执</h3>
          {result === snapshot.version ? (
            <pre className="terminal">
              {JSON.stringify(
                {
                  code,
                  version: result,
                  event: snapshot.history[0],
                  rows: snapshot.rows,
                },
                null,
                2,
              )}
            </pre>
          ) : (
            <p>
              执行成功后显示提交版本、日志与可选查询结果。完整快照可在「数据与记录」导出。
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
