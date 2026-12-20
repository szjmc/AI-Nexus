import { z } from "zod";
import type { Business } from "./core";

const sku = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9][A-Z0-9_-]{0,30}$/);
const name = z.string().trim().min(1).max(80);
const money = z.number().min(0).max(1_000_000).multipleOf(0.01);
const rate = z.number().min(0).max(100).multipleOf(0.01);
const quantity = z.number().int().min(0).max(1_000_000);
const sales = z.array(quantity).min(1).max(365);
const params = z
  .object({
    price: money.positive(),
    cost: money,
    fx: z.number().min(0.01).max(500).multipleOf(0.0001),
    freight: money,
    storage: money,
    fbm: money,
    fba: money,
    ad: rate,
    fee: rate,
    duty: rate,
    mode: z.enum(["FBA", "FBM"]),
    lead: z.number().int().min(1).max(180),
    safety: z.number().int().min(0).max(90),
    moq: quantity.positive(),
  })
  .strict();
export type Economics = z.infer<typeof params>;
const baseline: Economics = {
  price: 29.9,
  cost: 53,
  fx: 7.2,
  freight: 1.7,
  storage: 0.4,
  fbm: 7.9,
  fba: 4.6,
  ad: 12,
  fee: 15,
  duty: 3,
  mode: "FBA",
  lead: 10,
  safety: 3,
  moq: 50,
};
const item = z.object({
  sku,
  name,
  price: money.positive(),
  cost: money,
  stock: quantity,
  sales,
});
const quote = z
  .object({
    supplier: name,
    cost: money.positive(),
    moq: quantity.positive(),
    lead: params.shape.lead,
  })
  .strict();
type Risk = { name: string; note: string; hold: boolean; at: number };
type Product = {
  sku: string;
  name: string;
  stock: number;
  daily: number[];
  p: Economics;
  quotes: z.infer<typeof quote>[];
  source: string;
  risks: Risk[];
};
type Order = {
  id: number;
  sku: string;
  qty: number;
  cny: number;
  supplier: string;
  status: "待审批" | "在途" | "已入库" | "已驳回";
  at: number;
};
export type CommerceState = { items: Product[]; orders: Order[] };
export const exampleCsv =
  "sku,name,price,cost,stock,sales\nBAG-08,帆布工具包,19.95,28,35,6|6|8|5|9|7|9";
function make(x: z.infer<typeof item>): Product {
  return {
    sku: x.sku,
    name: x.name,
    stock: x.stock,
    daily: x.sales,
    p: { ...baseline, price: x.price, cost: x.cost },
    source: "手动核价",
    quotes: [],
    risks: [],
  };
}
function seed(empty: boolean): CommerceState {
  if (empty) return { items: [], orders: [] };
  const bag = make({
    sku: "TRV-01",
    name: "轻量旅行收纳袋",
    price: 29.9,
    cost: 53,
    stock: 46,
    sales: [4, 6, 6, 7, 8, 7, 6, 8, 9, 10, 9, 8, 11, 12],
  });
  bag.quotes = [
    { supplier: "湖畔织造", cost: 47.5, lead: 16, moq: 200 },
    { supplier: "山谷工坊", cost: 51, lead: 7, moq: 60 },
  ];
  const lamp = make({
    sku: "LGT-03",
    name: "AuroraPro 露营灯",
    price: 23.99,
    cost: 78,
    stock: 160,
    sales: [5, 4, 3, 6, 5, 5, 4],
  });
  lamp.p.mode = "FBM";
  return { items: [bag, lamp], orders: [] };
}
function parse<T>(schema: z.ZodType<T>, x: unknown) {
  const result = schema.safeParse(x);
  if (!result.success)
    throw Error(
      "输入无效，请检查字段、范围和小数位 · " +
        result.error.issues
          .map((i) => i.path.join("."))
          .join("、")
          .slice(0, 140),
    );
  return result.data;
}

// Each charge settles in integer US cents; FX is CNY per USD in ten-thousandths.
export function profit(p: Economics) {
  const cent = (v: number) => Math.round(v * 100);
  const revenue = cent(p.price),
    purchase = Math.round((cent(p.cost) * 10000) / Math.round(p.fx * 10000));
  const percent = (rate: number) => Math.round((revenue * cent(rate)) / 10000);
  const charges = {
    采购: purchase,
    头程: cent(p.freight),
    仓储: cent(p.storage),
    派送: cent(p.mode === "FBA" ? p.fba : p.fbm),
    平台: percent(p.fee),
    广告: percent(p.ad),
    关税: percent(p.duty),
  };
  const cost = Object.values(charges).reduce((a, b) => a + b, 0);
  return {
    charges,
    revenue,
    cost,
    net: revenue - cost,
    margin: (100 * (revenue - cost)) / revenue,
    adCap: (100 * (revenue - cost + charges.广告)) / revenue,
  };
}

export function forecast(
  daily: number[],
  stock: number,
  incoming: number,
  p: Economics,
) {
  const recent = daily.slice(-7);
  const weight = (recent.length * (recent.length + 1)) / 2;
  const total = recent.reduce((sum, x, i) => sum + x * (i + 1), 0);
  const mean = total / weight;
  const target = Math.ceil((total * (p.lead + p.safety + 7)) / weight);
  const next30 = Math.ceil((total * 30) / weight);
  const deficit = Math.max(0, target - incoming - stock);
  return {
    mean,
    next30,
    cover: mean ? stock / mean : null,
    target,
    order: deficit ? Math.max(p.moq, deficit) : 0,
    projected: stock + incoming - next30,
  };
}
export function screen(title: string) {
  return ["AuroraPro", "BrightFox", "仿款", "联名", "同款"].filter((t) =>
    title.toLowerCase().includes(t.toLowerCase()),
  );
}
export function assess(s: CommerceState, x: Product) {
  const incoming = s.orders
    .filter((o) => o.sku === x.sku && o.status === "在途")
    .reduce((sum, o) => sum + o.qty, 0);
  const risk = screen(x.name);
  const review = x.risks[0];
  const blocked = review
    ? review.name !== x.name || review.hold
    : !!risk.length;
  return {
    incoming,
    pending: s.orders.some((o) => o.sku === x.sku && o.status === "待审批"),
    blocked,
    risk,
    ...profit(x.p),
    ...forecast(x.daily, x.stock, incoming, x.p),
  };
}
function checkCapacity(stock: number, incoming: number, order = 0) {
  if (stock + incoming + order > 1_000_000)
    throw Error("预计库存超过一百万件，请拆分商品批次");
}
function csvRows(raw: string) {
  const lines: string[][] = [];
  let record: string[] = [],
    value = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (quoted) {
      if (c !== '"') value += c;
      else if (raw[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (c === "," || c === "\n") {
      record.push(value.trim());
      if (c === "\n") {
        if (record.some((t) => t)) lines.push(record);
        record = [];
      }
      if (record.length > 6 || lines.length > 201)
        throw Error("每批限 200 个商品和 6 个字段");
      value = "";
      closed = false;
    } else if (c === '"' && !value && !closed) quoted = true;
    else if (closed || c === '"') throw Error("CSV 引号格式错误");
    else value += c;
  }
  if (quoted) throw Error("CSV 引号未闭合");
  return lines;
}
const decimal = (t: string) =>
  /^\d+(?:\.\d+)?$/.test(t.trim()) ? Number(t) : NaN;
export function parseSales(raw: string) {
  return raw
    .split(/[|,，]/)
    .flatMap((part) => part.trim().split(/\s+/).map(decimal));
}
function products(text: string) {
  const data = text.trim();
  if (data.startsWith("[")) {
    try {
      return parse(z.array(item.strict()).min(1).max(200), JSON.parse(data));
    } catch (e) {
      if (e instanceof SyntaxError) throw Error("JSON 格式有误");
      throw e;
    }
  }
  const [header, ...rows] = csvRows(data.replace(/\r\n?/g, "\n") + "\n");
  if (
    header?.length !== 6 ||
    header.join(",") !== "sku,name,price,cost,stock,sales" ||
    !rows.length
  )
    throw Error("请使用示例 CSV 表头并提供商品行");
  return rows.map(([id, title, price, cost, stock, daily, ...extra], i) => {
    if (!daily || extra.length) throw Error("第 " + (i + 2) + " 行列数不对");
    return parse(item, {
      sku: id,
      name: title,
      price: decimal(price),
      cost: decimal(cost),
      stock: decimal(stock),
      sales: parseSales(daily),
    });
  });
}
export const commerce: Business<CommerceState> = {
  seed,
  apply(s, { type, input = {} }, { log }) {
    if (type === "import") {
      const batch = products(parse(z.string().max(500000), input.text));
      const reserved = new Set(s.items.map((i) => i.sku));
      if (batch.length + s.items.length > 500)
        throw Error("每个项目最多 500 个商品");
      for (const row of batch) {
        if (reserved.has(row.sku)) throw Error("商品编号重复，整批未导入");
        reserved.add(row.sku);
      }
      s.items.unshift(...batch.map(make));
      log("格式检查与去重通过 · 导入 " + batch.length + " 件商品");
      return;
    }
    const code = parse(sku, input.sku);
    const x = s.items.find((row) => row.sku === code);
    if (!x) throw Error("商品不存在");
    const order = s.orders.find((o) => o.sku === code && o.id === input.id);
    switch (type) {
      case "save": {
        const p = parse(params, input.params);
        if (p.cost !== x.p.cost || p.moq !== x.p.moq || p.lead !== x.p.lead)
          x.source = "手动核价";
        x.p = p;
        const calc = profit(p);
        log(
          code +
            " · " +
            p.mode +
            " 单件利润 $" +
            (calc.net / 100).toFixed(2) +
            " · 利润率 " +
            calc.margin.toFixed(2) +
            "%",
        );
        return;
      }
      case "edit": {
        const title = parse(name, input.name);
        const count = parse(quantity, input.stock);
        const records = parse(sales, input.sales);
        checkCapacity(count, assess(s, x).incoming);
        if (title !== x.name)
          x.risks = [
            {
              name: title,
              note: "商品改名，需重新核查授权范围",
              hold: true,
              at: Date.now(),
            },
            ...x.risks,
          ].slice(0, 50);
        x.name = title;
        x.stock = count;
        x.daily = records;
        log(code + " · 更新库存与 " + records.length + " 天销量");
        return;
      }
      case "quote": {
        const q = parse(quote, input.quote);
        x.quotes = [
          q,
          ...x.quotes.filter((v) => v.supplier !== q.supplier),
        ].slice(0, 50);
        log(code + " · 供应商核价 ¥" + q.cost.toFixed(2));
        return;
      }
      case "adopt": {
        const q = x.quotes.find((v) => v.supplier === input.supplier);
        if (!q) throw Error("无对应报价");
        x.p = { ...x.p, cost: q.cost, lead: q.lead, moq: q.moq };
        x.source = q.supplier;
        log(code + " · 应用报价，重新计算毛利与补货量");
        return;
      }
      case "review": {
        const note = parse(z.string().trim().min(2).max(300), input.note),
          hold = parse(z.boolean(), input.hold);
        x.risks = [
          { name: x.name, note, hold, at: Date.now() },
          ...x.risks,
        ].slice(0, 50);
        log(code + " · 运营复核" + (hold ? "暂缓" : "放行"));
        return;
      }
      case "plan": {
        const summary = assess(s, x);
        if (summary.blocked) throw Error("侵权风险待复核，已拦截");
        if (summary.net <= 0) throw Error("当前商品无正利润，先调整成本或售价");
        if (!summary.order) throw Error("库存充足，无需补货");
        checkCapacity(x.stock, summary.incoming, summary.order);
        if (summary.pending) throw Error("已有待审批补货单");
        if (s.orders.length >= 1000)
          throw Error("补货单已满，请先导出实验数据");
        const qty = summary.order,
          cny = (Math.round(x.p.cost * 100) * qty) / 100;
        s.orders.unshift({
          id: s.orders.length + 1,
          sku: code,
          qty,
          cny,
          supplier: x.source,
          status: "待审批",
          at: Date.now(),
        });
        log(code + " · 按近期销量与交期建议 " + qty + " 件，人工确认前不入库");
        return;
      }
      case "approve":
      case "reject": {
        if (!order || order.status !== "待审批")
          throw Error("单据不是待审批状态");
        if (type === "approve") {
          const summary = assess(s, x);
          checkCapacity(x.stock, summary.incoming, order.qty);
          if (
            summary.blocked ||
            summary.net <= 0 ||
            order.qty !== summary.order ||
            order.supplier !== x.source ||
            order.cny !== (Math.round(x.p.cost * 100) * order.qty) / 100
          )
            throw Error("风险、核价或补货量发生变化，请驳回并重建");
        }
        order.status = type === "approve" ? "在途" : "已驳回";
        log(code + " · 补货单" + order.status);
        return;
      }
      case "receive": {
        if (!order || order.status !== "在途")
          throw Error("只允许在途单据入库一次");
        x.stock = parse(quantity, x.stock + order.qty);
        order.status = "已入库";
        log(code + " · 入库 " + order.qty + " 件");
        return;
      }
      default:
        throw Error("未识别的选品操作");
    }
  },
};
