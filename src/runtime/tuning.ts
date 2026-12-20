import { z } from "zod";
import type { Business } from "./core";
export const demoData = [
  { instruction: "怎么重置密码", output: "在账户设置中选择重置密码。" },
  { instruction: "如何修改邮箱", output: "在账户设置中验证新邮箱。" },
  { instruction: "如何修改手机号码", output: "在账户设置中验证新手机号。" },
  { instruction: "密码忘了怎么办", output: "在登录页选择忘记密码。" },
  { instruction: "联系人工客服", output: "在帮助中心提交工单。" },
  { instruction: "在哪里查看工单", output: "在帮助中心打开我的工单。" },
  { instruction: "如何查看订单", output: "在订单中心选择全部订单。" },
  { instruction: "如何取消订单", output: "在订单中心打开订单详情。" },
  { instruction: "  怎么重置密码  ", output: "在账户设置中选择重置密码。" },
  { instruction: "缺少标注", output: "" },
]
  .map((row) => JSON.stringify(row))
  .join("\n");
const id = z.number().int().positive();
const label = z.string().trim().min(1).max(72);
const batchSource = z.string().trim().min(1).max(1000000);
const dataset = z
  .object({ name: label, text: batchSource, ratio: id.min(5).max(50) })
  .strict();
const config = z
  .object({
    dataset: id,
    base: label,
    method: z.enum(["LoRA", "QLoRA"]),
    rank: id.max(256),
    alpha: id.max(1024),
    epochs: id.max(30),
    batch: id.max(256),
    lr: z.number().positive().max(0.01),
  })
  .strict();
export type TrainConfig = z.infer<typeof config>;
type Row = { prompt: string; answer: string; rejected?: string };
type Dataset = {
  id: number;
  name: string;
  ratio: number;
  kind: "SFT" | "DPO";
  train: Row[];
  validation: Row[];
  total: number;
  duplicates: number;
  invalid: number;
  errors: string[];
};
type Job = {
  id: number;
  config: TrainConfig;
  mode: "demo" | "remote";
  remoteId?: string;
  done: number;
  logs: string[];
  status: "待演练" | "演练中" | "已停止" | "演练完成" | "远端已受理";
};
type Report = {
  id: number;
  dataset: number;
  name: string;
  method: "外部预测" | "检索基线";
  created: number;
  predictions: string[];
  exact: number;
  f1: number;
};
export type TuningState = {
  seq: number;
  sets: Dataset[];
  jobs: Job[];
  reports: Report[];
};

function clean(s: string) {
  return s
    .normalize("NFC")
    .trim()
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ");
}
function lines(text: string): unknown[] {
  let rows: unknown[];
  if (text.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw Error("无法解析 JSON 数组");
    }
    if (!Array.isArray(parsed)) throw Error("请选择 JSON 数组或 JSONL");
    rows = parsed;
  } else
    rows = text.split(/\r?\n/).map((l) => {
      try {
        return JSON.parse(l);
      } catch {
        return null;
      }
    });
  if (rows.length > 5000) throw Error("请分批导入，每个数据集最多五千行");
  return rows;
}
const body = z.string().transform(clean).pipe(z.string().min(1).max(12000));
const alpaca = z.object({
  instruction: body,
  input: z.string().max(8000).optional(),
  output: body,
});
const dpo = z.object({ prompt: body, chosen: body, rejected: body });
const share = z.object({
  conversations: z.tuple([
    z.object({ from: z.literal("human"), value: body }),
    z.object({ from: z.literal("gpt"), value: body }),
  ]),
});
function sample(value: unknown): Row | undefined {
  const a = alpaca.safeParse(value);
  if (a.success)
    return {
      prompt: [a.data.instruction, clean(a.data.input ?? "")]
        .filter(Boolean)
        .join("\n"),
      answer: a.data.output,
    };
  const b = dpo.safeParse(value);
  if (b.success && b.data.chosen !== b.data.rejected)
    return {
      prompt: b.data.prompt,
      answer: b.data.chosen,
      rejected: b.data.rejected,
    };
  const c = share.safeParse(value);
  if (c.success)
    return {
      prompt: c.data.conversations[0].value,
      answer: c.data.conversations[1].value,
    };
}
// Stable split independent of upload order, with a deterministic tie-break.
function order(text: string) {
  let key = 0;
  for (let i = 0; i < text.length; i++)
    key = (Math.imul(key, 31) + text.charCodeAt(i)) >>> 0;
  return key;
}
export function prepare(
  { text, name, ratio }: z.infer<typeof dataset>,
  id: number,
): Dataset {
  const seen = new Map<string, Row>(),
    errors: string[] = [];
  let duplicates = 0,
    invalid = 0;
  const raw = lines(text);
  for (const [i, item] of raw.entries()) {
    const row = sample(item);
    if (!row) {
      invalid++;
      if (errors.length < 12)
        errors.push("第 " + (i + 1) + " 条内容为空、格式错误或字段无效");
      continue;
    }
    const previous = seen.get(row.prompt);
    if (previous) {
      if (previous.answer !== row.answer || previous.rejected !== row.rejected)
        throw Error("同一问题存在不同标注，请复核第 " + (i + 1) + " 条");
      duplicates++;
    } else seen.set(row.prompt, row);
  }
  if (seen.size < 2) throw Error("清洗后至少需要两条不同问题且标注完整的样本");
  const all = Array.from(seen.values()).sort(
    (a, b) =>
      order(a.prompt) - order(b.prompt) || (a.prompt > b.prompt ? 1 : -1),
  );
  if (all.some((r) => !!r.rejected !== !!all[0].rejected))
    throw Error("偏好数据与普通问答请分别导入");
  const count = Math.min(
    all.length - 1,
    Math.max(1, Math.round((all.length * ratio) / 100)),
  );
  return {
    id,
    name,
    ratio,
    kind: all[0].rejected ? "DPO" : "SFT",
    train: all.slice(count),
    validation: all.slice(0, count),
    total: raw.length,
    duplicates,
    invalid,
    errors,
  };
}
function parse<T>(schema: z.ZodType<T>, input: unknown) {
  const result = schema.safeParse(input);
  if (!result.success)
    throw Error(
      "输入不合法，请检查 " +
        result.error.issues.map((e) => e.path.join(".")).join("、"),
    );
  return result.data;
}
function version(s: TuningState, id: number) {
  const d = s.sets.find((v) => v.id === id);
  if (!d) throw Error("找不到数据集版本");
  return d;
}
export function score(expected: string, actual: string) {
  const a = Array.from(clean(expected)),
    b = Array.from(clean(actual));
  const counts = new Map<string, number>();
  for (const c of a) counts.set(c, (counts.get(c) ?? 0) + 1);
  let hit = 0;
  for (const c of b) {
    const left = counts.get(c) ?? 0;
    if (left) {
      hit++;
      counts.set(c, left - 1);
    }
  }
  return (2 * hit) / (a.length + b.length || 1);
}
function baseline(d: Dataset, signal: AbortSignal) {
  const work =
    d.train.reduce((n, v) => n + v.prompt.length, 0) * d.validation.length +
    d.validation.reduce((n, v) => n + v.prompt.length, 0) * d.train.length;
  if (work > 8000000) throw Error("检索基线比较量过大，请减小数据集或导入预测");
  return d.validation.map((row) => {
    signal.throwIfAborted();
    let best = -1,
      prediction = "";
    for (const candidate of d.train) {
      const similarity = score(candidate.prompt, row.prompt);
      if (similarity > best) {
        prediction = candidate.answer;
        best = similarity;
      }
    }
    return prediction;
  });
}
function seed(empty: boolean): TuningState {
  return {
    seq: empty ? 0 : 1,
    sets: empty
      ? []
      : [prepare({ name: "客服问答", text: demoData, ratio: 25 }, 1)],
    jobs: [],
    reports: [],
  };
}
export const tuning: Business<TuningState> = {
  seed,
  async apply(s, { type, input = {} }, { signal, train, log }) {
    signal.throwIfAborted();
    switch (type) {
      case "dataset": {
        const d = prepare(parse(dataset, input), ++s.seq);
        s.sets.unshift(d);
        log(
          "校验 " +
            d.total +
            " 条，剔除 " +
            d.invalid +
            " 条无效样本与 " +
            d.duplicates +
            " 条重复样本",
        );
        log(
          d.kind +
            " · 训练 " +
            d.train.length +
            " 条，验证 " +
            d.validation.length +
            " 条",
        );
        return;
      }
      case "simulate":
      case "submit": {
        const v = parse(config, input);
        const d = version(s, v.dataset);
        const real = type === "submit";
        const job: Job = {
          id: ++s.seq,
          config: v,
          mode: real ? "remote" : "demo",
          status: real ? "远端已受理" : "待演练",
          done: 0,
          logs: [],
        };
        if (real) {
          if (!train) throw Error("尚未接入自有训练服务");
          job.remoteId = await train({
            objective: d.kind,
            config: v,
            train: d.train,
            validation: d.validation,
          });
          signal.throwIfAborted();
          if (!job.remoteId) throw Error("远端没有返回任务编号");
          job.logs.push("服务已受理。训练状态与产物需在自托管服务核对。");
        } else
          job.logs.push(
            "教学模拟 · 验证参数通过，每轮 " +
              Math.ceil(d.train.length / v.batch) +
              " 个批次",
          );
        s.jobs.unshift(job);
        log(job.logs[0]);
        return;
      }
      case "step":
      case "stop": {
        const v = parse(z.object({ id }).strict(), input);
        const j = s.jobs.find((row) => row.id === v.id);
        if (
          !j ||
          j.mode !== "demo" ||
          j.status === "已停止" ||
          j.status === "演练完成"
        )
          throw Error("该任务不可执行此操作");
        if (type === "stop") {
          j.status = "已停止";
          j.logs.push("教学模拟 · 已手动停止");
        } else {
          const d = version(s, j.config.dataset);
          j.done++;
          j.status = j.done === j.config.epochs ? "演练完成" : "演练中";
          j.logs.push(
            "教学模拟 · " +
              j.done +
              " / " +
              j.config.epochs +
              " 轮 · 累计 " +
              j.done * d.train.length +
              " 条次，" +
              j.done * Math.ceil(d.train.length / j.config.batch) +
              " 个批次",
          );
        }
        log(j.logs.at(-1)!);
        return;
      }
      case "baseline":
      case "evaluate": {
        const v = parse(
          z
            .object({ dataset: id, name: label, text: batchSource.optional() })
            .strict(),
          input,
        );
        const d = version(s, v.dataset);
        if (s.reports.some((r) => r.name === v.name && r.dataset === d.id))
          throw Error("同一数据集已评估此名称，请指定新的模型版本");
        const predictions =
          type === "baseline"
            ? baseline(d, signal)
            : lines(v.text ?? "").map(
                (r) =>
                  parse(z.object({ prediction: body }).strict(), r).prediction,
              );
        if (predictions.length !== d.validation.length)
          throw Error("请按验证集顺序逐条给出预测，条数必须一致");
        let exact = 0,
          f1 = 0;
        for (const [i, p] of predictions.entries()) {
          const answer = d.validation[i].answer;
          if (clean(p) === answer) exact++;
          f1 += score(answer, p);
        }
        const report: Report = {
          id: ++s.seq,
          dataset: d.id,
          name: v.name,
          method: type === "baseline" ? "检索基线" : "外部预测",
          created: Date.now(),
          predictions,
          exact: exact / predictions.length,
          f1: f1 / predictions.length,
        };
        s.reports.unshift(report);
        log(
          report.method +
            " · " +
            predictions.length +
            " 条验证样本，完全一致 " +
            exact +
            " 条",
        );
        return;
      }
      default:
        throw Error("未知微调任务");
    }
  },
};
