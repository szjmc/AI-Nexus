import { z } from "zod";
import type { Business } from "./core";
const label = z.string().trim().min(1).max(42);
const schema = z
  .object({
    name: label,
    rate: z.number().min(0).max(1000),
    pool: z.enum(["local", "primary", "fallback"]).default("local"),
  })
  .strict();
const rules = z
  .object({
    rpm: z.number().int().min(1).max(100),
    tpm: z.number().int().min(1).max(1000000),
    qps: z.number().int().min(1).max(20),
    retries: z.number().int().min(0).max(3),
    threshold: z.number().int().min(1).max(10),
    cooldown: z.number().int().min(1).max(300),
  })
  .strict();
type Model = z.infer<typeof schema> & {
  enabled: boolean;
  down: boolean;
  failures: number;
  until: number;
};
type Key = { id: string; name: string; enabled: boolean };
type Receipt = {
  at: number;
  ms: number;
  key: string;
  status: number;
  model: string;
  attempts: string[];
  input: number;
  output: number;
  estimated: boolean;
  cost: number;
};
export type GatewayState = {
  models: Model[];
  keys: Key[];
  rules: z.infer<typeof rules>;
  records: Receipt[];
  cursor: number;
  usage: { key: string; at: number; tokens: number }[];
  response: string;
  count: number;
  tokens: number;
  cost: number;
};
function model(
  name: string,
  rate: number,
  pool: Model["pool"] = "local",
): Model {
  return {
    name,
    rate,
    pool,
    enabled: true,
    down: false,
    failures: 0,
    until: 0,
  };
}
export function units(s: string) {
  return s.match(/[a-zA-Z0-9_]+|[^\sA-Za-z0-9_]/gu)?.length ?? 0;
}
export const gateway: Business<GatewayState> = {
  seed(empty) {
    return {
      models: empty ? [] : [model("local-a", 0.5), model("local-b", 0.8)],
      keys: empty ? [] : [{ name: "实验客户端", id: "lesson", enabled: true }],
      rules: {
        rpm: 20,
        tpm: 5000,
        qps: 3,
        retries: 1,
        threshold: 2,
        cooldown: 30,
      },
      cursor: 0,
      usage: [],
      records: [],
      response: "",
      count: 0,
      tokens: 0,
      cost: 0,
    };
  },
  async apply(
    s,
    { type, input = {} },
    { log, signal, infer, upstreams, emit },
  ) {
    const now = Date.now();
    if (type === "model") {
      const x = schema.parse(input);
      if (s.models.some((m) => m.name === x.name) || s.models.length >= 32)
        throw Error("模型名称已存在或模型池已满");
      if (x.pool !== "local" && !upstreams?.includes(x.pool))
        throw Error("目标推理服务未连接");
      s.models.push(model(x.name, x.rate, x.pool));
      log("注册模型 " + x.name + " · " + x.pool);
      return;
    }
    if (type === "configure") {
      const m = s.models.find((m) => m.name === input.name);
      if (!m) throw Error("模型不存在");
      const change = z
        .object({
          name: label,
          enabled: z.boolean().optional(),
          down: z.boolean().optional(),
          rate: z.number().min(0).max(1000).optional(),
        })
        .strict()
        .parse(input);
      if (change.down !== undefined) {
        m.down = change.down;
        if (!m.down) {
          m.failures = 0;
          m.until = 0;
        }
      }
      if (change.enabled !== undefined) m.enabled = change.enabled;
      if (change.rate !== undefined) m.rate = change.rate;
      log(
        m.name +
          " · " +
          (m.enabled ? (m.down ? "故障注入" : "允许路由") : "暂停路由"),
      );
      return;
    }
    if (type === "key") {
      const name = label.parse(input.name);
      if (s.keys.length >= 16 || s.keys.some((k) => k.name === name))
        throw Error("名称重复或已达 16 个应用上限");
      s.keys.push({ name, id: crypto.randomUUID(), enabled: true });
      log("已创建虚拟 Key · " + name);
      return;
    }
    if (type === "revoke") {
      const key = s.keys.find((k) => k.id === input.id);
      if (!key || !key.enabled) throw Error("无可用客户端");
      key.enabled = false;
      log("已撤销虚拟 Key · " + key.name);
      return;
    }
    if (type === "policy") {
      s.rules = rules.parse(input);
      log("已更新限流与故障转移策略");
      return;
    }
    if (type !== "request") throw Error("未知网关操作");
    const req = z
      .object({
        key: label,
        prompt: z.string().trim().min(1).max(4000),
        maximum: z.number().int().min(1).max(1024),
        target: z.string().max(42).default(""),
        remote: z.boolean().default(false),
      })
      .strict()
      .parse(input);
    const key = s.keys.find((k) => k.id === req.key);
    const start = performance.now();
    const r: Receipt = {
      at: now,
      ms: 0,
      key: key?.name ?? "未知客户端",
      status: 0,
      model: "—",
      attempts: [],
      input: 0,
      output: 0,
      estimated: true,
      cost: 0,
    };
    function finish(status: number, response: string) {
      r.status = status;
      r.ms = Math.round((performance.now() - start) * 1000) / 1000;
      s.response = response;
      s.records.unshift(r);
      s.records.length = Math.min(250, s.records.length);
      s.count++;
      s.tokens += r.input + r.output;
      s.cost += r.cost;
      log(
        "HTTP " +
          status +
          " · " +
          r.model +
          " · " +
          (r.input + r.output) +
          " tokens · " +
          r.ms +
          " ms",
      );
    }
    if (!key?.enabled) return finish(401, "客户端未授权或 Key 已撤销");
    const { rpm, tpm, qps, threshold, retries, cooldown } = s.rules;
    s.usage = s.usage.filter((u) => u.at > now - 60000);
    const recent = s.usage.filter((u) => u.key === key.id);
    const tokens = units(req.prompt);
    const quota =
      recent.filter((x) => x.at > now - 1000).length >= qps
        ? "QPS"
        : recent.length >= rpm
          ? "RPM"
          : recent.reduce((v, x) => v + x.tokens, 0) + tokens + req.maximum >
              tpm
            ? "TPM"
            : "";
    if (quota) return finish(429, quota + " 超限，已拒绝调用");
    const models = s.models.filter(
      (m) => m.enabled && req.remote === (m.pool !== "local"),
    );
    if (req.remote && !infer) return finish(503, "Agent 未配置推理服务");
    const target = req.target
      ? models.find((m) => m.name === req.target)
      : undefined;
    if (req.target && !target) return finish(404, "指定模型不在可用池");
    const bill = { key: key.id, at: now, tokens: 0 };
    s.usage.push(bill);
    if (!models.length) return finish(503, "当前服务没有启用的模型副本");
    const order = target
      ? [target, ...models.filter((m) => m !== target)]
      : [
          ...models.slice(s.cursor % models.length),
          ...models.slice(0, s.cursor % models.length),
        ];
    if (!target && models.length) s.cursor = (s.cursor + 1) % models.length;
    for (const m of order) {
      if (now < m.until) {
        log(m.name + " 处于熔断期，已跳过");
        continue;
      }
      if (r.attempts.length > retries) break;
      signal.throwIfAborted();
      try {
        if (m.down) throw Error("注入故障");
        const result =
          m.pool !== "local"
            ? await infer!(m.pool, req.prompt, req.maximum)
            : {
                text: Array.from(req.prompt).slice(0, req.maximum).join(""),
                input: undefined,
                output: undefined,
              };
        if (!result.text) throw Error("空响应");
        r.input = result.input ?? tokens;
        r.output = result.output ?? units(result.text);
        r.estimated = result.input === undefined || result.output === undefined;
        r.model = m.name;
        bill.tokens = r.input + r.output;
        r.cost = (bill.tokens * m.rate) / 1000;
        m.failures = 0;
        m.until = 0;
        r.attempts.push(m.name + " 成功");
        emit(result.text);
        finish(200, result.text);
        return;
      } catch {
        signal.throwIfAborted();
        m.failures++;
        if (m.failures >= threshold) m.until = Date.now() + cooldown * 1000;
        r.attempts.push(m.name + " 失败");
        log(m.name + " 失败" + (m.until > Date.now() ? " · 触发熔断" : ""));
      }
    }
    finish(503, "没有可用副本，请检查熔断状态、模型配置和重试预算");
  },
};
