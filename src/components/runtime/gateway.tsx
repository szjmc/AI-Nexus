import { useEffect, useState } from "react";
import { type GatewayState, units } from "@/runtime/gateway";
import { useRuntime } from "./context";
import { Grid, Workbench } from "./shared";

const tabs = ["发送请求", "模型与路由", "访问密钥", "限流与熔断", "请求分析"];
const limits = {
  qps: "每秒请求 QPS",
  rpm: "每分钟请求 RPM",
  tpm: "每分钟 Token 上限",
  retries: "额外重试次数",
  threshold: "连续失败阈值",
  cooldown: "熔断时间（秒）",
};
const bounds = {
  qps: [1, 20],
  rpm: [1, 100],
  tpm: [1, 1000000],
  retries: [0, 3],
  threshold: [1, 10],
  cooldown: [1, 300],
};
const pools = {
  local: "本地回显",
  primary: "主推理服务",
  fallback: "备用推理服务",
};
type Pool = keyof typeof pools;
type Rule = keyof typeof limits;
const price = (n: number) => "¥" + n.toFixed(6);
function Policy() {
  const { data: s, run, busy } = useRuntime<GatewayState>();
  return (
    <form
      className="box pad stack"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        void run(
          "policy",
          Object.fromEntries(
            Object.keys(limits).map((k) => [k, Number(fields.get(k))]),
          ),
        );
      }}
    >
      <h2>流量控制</h2>
      <p>
        每个客户端独立计算滚动窗口。调用前用输入估算量和输出上限预检，成功后按本次用量记账。
      </p>
      <div className="row">
        {(Object.keys(limits) as Rule[]).map((k) => (
          <label className="field" key={k}>
            {limits[k]}
            <input
              required
              type="number"
              name={k}
              min={bounds[k][0]}
              max={bounds[k][1]}
              defaultValue={s.rules[k]}
            />
          </label>
        ))}
      </div>
      <p>
        首选副本失败后，在重试预算内切换到同一类服务的其他副本。连续失败达到阈值后暂停路由，冷却结束后允许再次请求。
      </p>
      <div>
        <button className="action primary" disabled={busy}>
          保存策略
        </button>
      </div>
    </form>
  );
}
export function GatewayProduct() {
  const { data: s, run, busy, health } = useRuntime<GatewayState>();
  const [tab, pick] = useState(tabs[0]),
    [now, tick] = useState(() => Date.now());
  const [selected, select] = useState(""),
    [remote, setRemote] = useState(false),
    [target, route] = useState("");
  const [prompt, write] = useState("请给出三条企业知识库检索建议。"),
    [maximum, limit] = useState(128);
  const [client, setClient] = useState(""),
    [name, setName] = useState(""),
    [pool, setPool] = useState<Pool>("local"),
    [rate, setRate] = useState(1);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const available = (Object.keys(pools) as Pool[]).filter(
    (p) => p === "local" || health.capabilities.includes("model:" + p),
  );
  const id =
    selected || s.keys.find((k) => k.enabled)?.id || s.keys[0]?.id || "";
  const recent = s.usage.filter((r) => r.key === id && r.at > now - 60000);
  const models = s.models.filter(
    (m) => m.enabled && remote === (m.pool !== "local"),
  );
  const last = s.records[0];
  const times = s.records.map((r) => r.ms).sort((a, b) => a - b);
  const aside = (
    <div className="box pad stack">
      <h3>流量窗口</h3>
      <label className="field">
        当前客户端
        <select value={id} onChange={(e) => select(e.target.value)}>
          {!s.keys.length && <option value="">请先创建虚拟 Key</option>}
          {s.keys.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
              {k.enabled ? "" : " · 已撤销"}
            </option>
          ))}
        </select>
      </label>
      <Grid
        columns={["指标", "已放行", "上限"]}
        rows={[
          ["QPS", recent.filter((u) => u.at > now - 1000).length, s.rules.qps],
          ["RPM", recent.length, s.rules.rpm],
          ["TPM", recent.reduce((n, u) => n + u.tokens, 0), s.rules.tpm],
        ]}
      />
      <button className="brand" onClick={() => pick(tabs[3])}>
        调整限流策略 →
      </button>
    </div>
  );
  return (
    <Workbench tabs={tabs} tab={tab} onSelect={pick} aside={aside}>
      {tab === tabs[0] && (
        <>
          <form
            className="box pad stack"
            onSubmit={(e) => {
              e.preventDefault();
              void run("request", { key: id, prompt, maximum, target, remote });
            }}
          >
            <div className="rtHeader">
              <h2>请求调试</h2>
              <span className="tag">
                {remote ? "调用自有模型" : "本地回显实验"}
              </span>
            </div>
            <div className="row">
              <label className="field">
                服务类型
                <select
                  value={remote ? "remote" : "local"}
                  onChange={(e) => {
                    setRemote(e.target.value === "remote");
                    route("");
                  }}
                >
                  <option value="local">本地回显</option>
                  <option value="remote" disabled={available.length === 1}>
                    自有推理服务
                  </option>
                </select>
              </label>
              <label className="field">
                路由首选
                <select value={target} onChange={(e) => route(e.target.value)}>
                  <option value="">自动轮询</option>
                  {models.map((m) => (
                    <option key={m.name}>{m.name}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                输出上限
                <input
                  required
                  type="number"
                  min={1}
                  max={1024}
                  value={maximum}
                  onChange={(e) => limit(Number(e.target.value))}
                />
              </label>
            </div>
            <label className="field">
              请求内容
              <textarea
                rows={3}
                required
                maxLength={4000}
                value={prompt}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <small>
              {remote
                ? "请求将交给 Agent 配置的模型，可能产生服务费用。"
                : "本地按字符上限截取原文，用来测试路由和故障转移，不生成模型答案。"}{" "}
              输入约 {units(prompt)} Token（英文数字串或单个非空白符号各计 1）。
            </small>
            {available.length === 1 && (
              <small>
                接入自有模型需在 Real 环境配置推理服务，再到「模型与路由」注册。
              </small>
            )}
            <div className="row">
              <button
                className="action primary"
                disabled={busy || !id || !models.length || !prompt.trim()}
              >
                发送请求
              </button>
              {!id && (
                <button
                  type="button"
                  className="brand"
                  onClick={() => pick(tabs[2])}
                >
                  创建虚拟 Key
                </button>
              )}
              <button
                type="button"
                className="action"
                onClick={() => pick(tabs[1])}
              >
                {models.length ? "配置模型与故障" : "请先注册或启用模型"}
              </button>
            </div>
          </form>
          {last && (
            <div className="box pad stack" aria-live="polite">
              <div className="rtHeader">
                <h3>最近响应 · HTTP {last.status}</h3>
                <span>{last.ms} ms</span>
              </div>
              <strong>{last.attempts.join(" → ") || "未调用副本"}</strong>
              <pre className="terminal">{s.response}</pre>
              <small>
                {last.key} · 输入 {last.input} / 输出 {last.output} Token
                {last.estimated && "（估算）"} · {price(last.cost)}
              </small>
            </div>
          )}
        </>
      )}
      {tab === tabs[1] && (
        <>
          <form
            className="box pad stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("model", { name, rate, pool })) setName("");
            }}
          >
            <h2>注册模型副本</h2>
            <div className="row">
              <label className="field">
                副本名称
                <input
                  required
                  maxLength={42}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                服务
                <select
                  value={pool}
                  onChange={(e) => setPool(e.target.value as Pool)}
                >
                  {available.map((k) => (
                    <option key={k} value={k}>
                      {pools[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                单价（元 / 千 Token）
                <input
                  type="number"
                  required
                  min={0}
                  max={1000}
                  step="any"
                  value={rate}
                  onChange={(e) => setRate(Number(e.target.value))}
                />
              </label>
            </div>
            <div>
              <button className="action primary" disabled={busy}>
                注册模型
              </button>
            </div>
            <small>
              副本名是路由别名。真实模型由 Agent
              的主、备服务配置决定，远程请求只在远程副本间切换。
            </small>
          </form>
          {s.models.map((m) => (
            <div key={m.name} className="box pad stack">
              <div className="rtHeader">
                <h3>{m.name}</h3>
                <span className="tag">
                  {!m.enabled
                    ? "暂停"
                    : now < m.until
                      ? "熔断 " + Math.ceil((m.until - now) / 1000) + " 秒"
                      : m.down
                        ? "已注入故障"
                        : "允许路由"}
                </span>
              </div>
              <p>
                {pools[m.pool]} · 连续失败 {m.failures} 次
              </p>
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void run("configure", {
                    name: m.name,
                    rate: Number(new FormData(e.currentTarget).get("rate")),
                  });
                }}
              >
                <label className="field">
                  元 / 千 Token
                  <input
                    name="rate"
                    required
                    type="number"
                    step="any"
                    min={0}
                    max={1000}
                    defaultValue={m.rate}
                  />
                </label>
                <button className="action" disabled={busy}>
                  更新单价
                </button>
                <button
                  type="button"
                  className="action"
                  disabled={busy}
                  onClick={() =>
                    run("configure", { name: m.name, enabled: !m.enabled })
                  }
                >
                  {m.enabled ? "暂停路由" : "启用路由"}
                </button>
                <button
                  type="button"
                  className="action"
                  disabled={busy}
                  onClick={() =>
                    run("configure", { name: m.name, down: !m.down })
                  }
                >
                  {m.down ? "恢复副本" : "注入故障"}
                </button>
              </form>
            </div>
          ))}
        </>
      )}
      {tab === tabs[2] && (
        <div className="box pad stack">
          <h2>虚拟 API Key</h2>
          <p>
            用客户端 ID 练习鉴权、限流与撤销。ID
            仅在本项目中生效。真实推理密钥由 Agent 保管，请勿填入此处。
          </p>
          <form
            className="row"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await run("key", { name: client })) setClient("");
            }}
          >
            <label className="field">
              应用名称
              <input
                required
                maxLength={42}
                value={client}
                onChange={(e) => setClient(e.target.value)}
              />
            </label>
            <button className="action primary" disabled={busy}>
              创建虚拟 Key
            </button>
          </form>
          {s.keys.map((k) => (
            <div className="box pad stack" key={k.id}>
              <strong>{k.name}</strong>
              <code>{k.id}</code>
              <div className="row">
                <button
                  disabled={busy}
                  className="action"
                  onClick={() => {
                    select(k.id);
                    pick(tabs[0]);
                  }}
                >
                  用于调试
                </button>
                <button
                  className="action"
                  disabled={busy || !k.enabled}
                  onClick={() => run("revoke", { id: k.id })}
                >
                  {k.enabled ? "撤销密钥" : "已撤销"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === tabs[3] && <Policy />}
      {tab === tabs[4] && (
        <div className="box pad stack">
          <h2>请求分析</h2>
          <p>
            累计 {s.count} 次请求 · {s.tokens} Token · 按配置单价折算{" "}
            {price(s.cost)}
          </p>
          {times.length > 0 && (
            <p>
              最近 {times.length} 次请求（含拒绝） · 成功{" "}
              {s.records.filter((r) => r.status === 200).length} 次 · P50{" "}
              {times[Math.ceil(times.length * 0.5) - 1]} ms · P95{" "}
              {times[Math.ceil(times.length * 0.95) - 1]} ms
            </p>
          )}
          <small>
            耗时从网关开始处理到产生响应，含上游调用。保留最近 250 条明细。*
            表示估算用量。
          </small>
          <Grid
            columns={[
              "时间",
              "客户端",
              "状态",
              "尝试路径",
              "耗时 ms",
              "输入 / 输出",
              "折算成本",
            ]}
            rows={s.records.map((r) => [
              new Date(r.at).toLocaleTimeString(),
              r.key,
              r.status,
              r.attempts.join(" → ") || "—",
              r.ms,
              r.input + " / " + r.output + (r.estimated ? " *" : ""),
              price(r.cost),
            ])}
          />
        </div>
      )}
    </Workbench>
  );
}
