import { useState, useEffect } from "react";
import { useRuntime } from "./context";
import { Workbench, Grid } from "./shared";
import { skills, type OpsState } from "@/runtime/ops";

function Deadline({ time, end }: { time: number; end?: number }) {
  const [now, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now && !end)
    return <small>SLA · {new Date(time).toLocaleTimeString()} 到期</small>;
  const delta = Math.ceil((time - (end ?? now)) / 1000);
  return (
    <small className={delta < 0 ? "error" : ""}>
      SLA · {delta < 0 ? "已超时" : end ? "按期解决" : "剩余"}{" "}
      {!end || delta < 0 ? Math.abs(delta) + " 秒" : ""}
    </small>
  );
}
export function OpsProduct() {
  const { data: s, run, busy } = useRuntime<OpsState>();
  const tabs = ["工单中心", "设备台账", "工具注册", "运维知识库"];
  const [tab, select] = useState(tabs[0]),
    [subject, write] = useState("边缘节点离线，请重启服务"),
    [device, target] = useState(s.devices[0].id),
    [owner, assign] = useState("设备专员"),
    [id, pick] = useState(0);
  const [name, label] = useState("monitor.inspect"),
    [skill, bind] = useState("device.read"),
    [question, ask] = useState("VPN 登录失败怎么办"),
    [title, heading] = useState(""),
    [text, body] = useState("");
  const t = s.tickets.find((x) => x.id === id) ?? s.tickets[0];
  return (
    <Workbench
      tabs={tabs}
      tab={tab}
      onSelect={select}
      aside={
        <div className="box pad stack">
          <label className="field">
            当前操作人
            <select
              value={s.actor}
              disabled={busy}
              onChange={(e) => run("role", { actor: e.target.value })}
            >
              <option>值班员</option>
              <option>主管</option>
            </select>
          </label>
          <small>教学审批使用两种角色。工具仅更改隔离环境中的设备状态。</small>
          {t && (
            <>
              <h3>执行轨迹 · #{t.id}</h3>
              <ol className="rtEvents">
                {t.trace.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </>
          )}
        </div>
      }
    >
      {tab === tabs[0] && (
        <>
          <div className="box pad stack">
            <div className="rtHeader">
              <h2>数字员工 · 运维工单</h2>
              <span className="tag">
                {s.tickets.filter((x) => x.status === "待审批").length} 待审批
              </span>
            </div>
            <label className="field">
              任务描述
              <textarea
                value={subject}
                onChange={(e) => write(e.target.value)}
                rows={2}
              />
            </label>
            <div className="row">
              <select
                aria-label="目标设备"
                value={device}
                onChange={(e) => target(e.target.value)}
              >
                {s.devices.map((d) => (
                  <option key={d.id}>{d.id}</option>
                ))}
              </select>
              <button
                className="action primary"
                disabled={busy || !subject.trim()}
                onClick={async () => {
                  if (await run("ticket", { subject, device })) pick(0);
                }}
              >
                创建工单
              </button>
            </div>
            <small>
              输入“巡检状态”可直接读取设备，重启需要主管批准，其他问题将检索运维手册。
            </small>
          </div>
          {t && (
            <div className="box pad stack">
              <select
                aria-label="工单列表"
                value={t.id}
                onChange={(e) => pick(+e.target.value)}
              >
                {s.tickets.map((x) => (
                  <option key={x.id} value={x.id}>
                    #{x.id} · {x.status} · {x.subject}
                  </option>
                ))}
              </select>
              <div className="rtHeader">
                <h3>
                  {t.device} · {t.team} / {t.owner || "等待指派"}
                </h3>
                <Deadline time={t.due} end={t.end} />
              </div>
              <p>{t.subject}</p>
              <b>
                {t.status} · {skills[t.skill].label}
              </b>
              {t.status === "待分派" && (
                <div className="row">
                  <select
                    aria-label="指派人员"
                    value={owner}
                    onChange={(e) => assign(e.target.value)}
                  >
                    <option>设备专员</option>
                    <option>一线支持</option>
                  </select>
                  <button
                    className="action"
                    disabled={busy}
                    onClick={() => run("assign", { id: t.id, owner })}
                  >
                    分派工单
                  </button>
                </div>
              )}
              {t.status === "处理中" && (
                <button
                  className="action primary"
                  disabled={busy}
                  onClick={() => run("execute", { id: t.id })}
                >
                  执行任务
                </button>
              )}
              {t.status === "待审批" &&
                (s.actor === "主管" ? (
                  <div className="row">
                    <button
                      className="action primary"
                      disabled={busy}
                      onClick={() => run("approve", { id: t.id })}
                    >
                      批准并执行
                    </button>
                    <button
                      className="action"
                      disabled={busy}
                      onClick={() => run("reject", { id: t.id })}
                    >
                      驳回
                    </button>
                  </div>
                ) : (
                  <p>写操作已拦截。切换到主管身份以复核本次变更。</p>
                ))}
              {t.result && <pre className="terminal">{t.result}</pre>}
              {t.status === "已解决" && (
                <button
                  disabled={busy}
                  className="action"
                  onClick={() => run("close", { id: t.id })}
                >
                  验收关闭
                </button>
              )}
            </div>
          )}
        </>
      )}
      {tab === tabs[1] && (
        <div className="box pad">
          <h2>设备台账</h2>
          <Grid
            columns={["设备", "状态", "重启次数"]}
            rows={s.devices.map((d) => [
              d.id,
              d.up ? "在线" : "离线",
              d.restarts,
            ])}
          />
        </div>
      )}
      {tab === tabs[2] && (
        <div className="box pad stack">
          <h2>本地工具注册表</h2>
          <p>
            采用 MCP
            的工具名称与调用参数形式，执行器仅允许下列本地技能。未连接外部 MCP
            服务。
          </p>
          <Grid
            columns={["名称", "技能", "权限"]}
            rows={s.tools.map((t) => [
              t.name,
              skills[t.skill].label,
              skills[t.skill].write ? "需审批" : "只读",
            ])}
          />
          <label className="field">
            工具名
            <input value={name} onChange={(e) => label(e.target.value)} />
          </label>
          <select
            aria-label="选择技能"
            value={skill}
            onChange={(e) => bind(e.target.value)}
          >
            {Object.entries(skills).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          <button
            disabled={busy}
            className="action primary"
            onClick={() => run("register", { name, skill })}
          >
            替换技能绑定
          </button>
        </div>
      )}
      {tab === tabs[3] && (
        <div className="box pad stack">
          <h2>运维知识库 · {s.manual.length} 篇</h2>
          <input
            aria-label="知识库问题"
            value={question}
            onChange={(e) => ask(e.target.value)}
          />
          <button
            className="action primary"
            disabled={busy}
            onClick={() => run("help", { question })}
          >
            查询处理建议
          </button>
          {s.answer && <pre className="terminal">{s.answer}</pre>}
          <input
            placeholder="手册标题"
            value={title}
            onChange={(e) => heading(e.target.value)}
          />
          <textarea
            placeholder="手册正文"
            value={text}
            onChange={(e) => body(e.target.value)}
          />
          <button
            disabled={busy || !text.trim() || !title.trim()}
            className="action"
            onClick={() => run("manual", { title, text })}
          >
            新增手册
          </button>
        </div>
      )}
    </Workbench>
  );
}
