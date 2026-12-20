"use client";
import { useState } from "react";
import {
  assess,
  profit,
  exampleCsv,
  parseSales,
  type CommerceState,
  type Economics,
} from "@/runtime/commerce";
import { useRuntime } from "./context";
import { Workbench, Grid, ImportText } from "./shared";

const tabs = [
  "利润测算",
  "商品池",
  "批量导入",
  "供应商核价",
  "合规复核",
  "库存与补货",
  "运营分析",
];
type Product = CommerceState["items"][number];
const usd = (cents: number) =>
  (cents < 0 ? "−$" : "$") + (Math.abs(cents) / 100).toFixed(2);
const pct = (n: number) => n.toFixed(2) + "%";
const settings: [
  Exclude<keyof Economics, "mode">,
  string,
  number,
  number,
  number,
][] = [
  ["price", "售价（美元）", 0.01, 1e6, 0.01],
  ["cost", "采购单价（人民币）", 0, 1e6, 0.01],
  ["fx", "汇率（人民币 / 美元）", 0.01, 500, 0.0001],
  ["ad", "广告费率（%）", 0, 100, 0.01],
  ["fee", "平台佣金（%）", 0, 100, 0.01],
  ["duty", "关税率（%）", 0, 100, 0.01],
  ["freight", "头程运费（美元）", 0, 1e6, 0.01],
  ["storage", "仓储分摊（美元）", 0, 1e6, 0.01],
  ["fba", "FBA 配送（美元）", 0, 1e6, 0.01],
  ["fbm", "FBM 自发货（美元）", 0, 1e6, 0.01],
  ["lead", "采购交期（天）", 1, 180, 1],
  ["safety", "安全库存（天）", 0, 90, 1],
  ["moq", "最低起订量（件）", 1, 1e6, 1],
];
export function CommerceProduct() {
  const { data, snapshot } = useRuntime<CommerceState>();
  const [tab, pick] = useState(tabs[0]),
    [id, select] = useState("");
  const item = data.items.find((x) => x.sku === id) ?? data.items[0];
  const current = item ? tab : "批量导入";
  const rows = data.items.map((x) => ({ x, report: assess(data, x) }));
  const [query, find] = useState(""),
    [filter, change] = useState("全部"),
    [min, threshold] = useState("");
  const matches = rows.filter(
    ({ x, report: r }) =>
      [x.sku, x.name, x.source]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (!min || r.margin >= Number(min)) &&
      (filter === "全部" ||
        (filter === "待复核"
          ? r.blocked
          : filter === "亏损"
            ? r.net < 0
            : r.order > 0)),
  );
  const open = (sku: string, label: string) => {
    select(sku);
    pick(label);
  };
  const stats = item ? assess(data, item) : null;
  const aggregate = rows.reduce(
    (a, { x, report: r }) => {
      const units = x.daily.slice(-7).reduce((sum, v) => sum + v, 0);
      return {
        units: a.units + units,
        value: a.value + r.revenue * units,
        net: a.net + r.net * units,
        ads: a.ads + r.charges.广告 * units,
      };
    },
    { units: 0, value: 0, net: 0, ads: 0 },
  );
  return (
    <Workbench
      tabs={item ? tabs : ["批量导入"]}
      tab={current}
      onSelect={pick}
      aside={
        <div className="box pad stack">
          <h3>采购决策</h3>
          <small>
            初始数据为合成样本，导入后按实际输入计算。无外部实时行情或商标数据库。
          </small>
          {item && stats && (
            <>
              <b>{item.name}</b>
              <p>
                已保存利润率　{pct(stats.margin)}
                <br />
                可用 {item.stock} 件 · 在途 {stats.incoming} 件<br />
                建议补货 {stats.order} 件
              </p>
              <span
                className={
                  stats.blocked || stats.net <= 0 ? "error" : "success"
                }
              >
                {stats.blocked
                  ? "暂缓采购 · 需要复核"
                  : stats.net <= 0
                    ? "利润不足 · 暂不采购"
                    : stats.pending
                      ? "已有补货单待审批"
                      : stats.order
                        ? "可提交人工审批"
                        : "库存覆盖计划周期"}
              </span>
              <button
                className="action"
                onClick={() => pick(stats.blocked ? "合规复核" : "库存与补货")}
              >
                {stats.blocked ? "进入合规复核" : "查看补货依据"}
              </button>
            </>
          )}
        </div>
      }
    >
      <div className="rtHeader">
        <h2>{current}</h2>
        {item && current !== "批量导入" && (
          <select
            value={item.sku}
            aria-label="当前商品"
            onChange={(e) => select(e.target.value)}
          >
            {data.items.map((x) => (
              <option key={x.sku} value={x.sku}>
                {x.sku} · {x.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {current === "批量导入" && (
        <Batch
          onDone={() => {
            select("");
            find("");
            threshold("");
            change("全部");
            pick("商品池");
          }}
        />
      )}
      {current === "商品池" && (
        <div className="box pad stack">
          <div className="row">
            <input
              aria-label="商品筛选"
              placeholder="搜索 SKU、名称、供应商"
              value={query}
              onChange={(e) => find(e.target.value)}
            />
            <select
              value={filter}
              aria-label="决策筛选"
              onChange={(e) => change(e.target.value)}
            >
              {["全部", "待复核", "亏损", "需补货"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
            <input
              className="w-36"
              type="number"
              aria-label="最低利润率"
              placeholder="最低利润率 %"
              value={min}
              onChange={(e) => threshold(e.target.value)}
            />
          </div>
          <Grid
            columns={["选择商品", "单件利润", "利润率", "库存", "合规"]}
            rows={matches.map(({ x, report: r }) => [
              <button
                key={x.sku}
                className="brand"
                onClick={() => select(x.sku)}
              >
                {x.sku} · {x.name}
              </button>,
              usd(r.net),
              pct(r.margin),
              x.stock,
              r.blocked ? "需复核" : "未拦截",
            ])}
          />
        </div>
      )}
      {current === "运营分析" && (
        <div className="box pad stack">
          <h3>最近 7 天 · 按当前成本与价格回算</h3>
          <small>
            样本不足七天的商品只统计可用天数。利润为情景估算，未计退款、固定费用或税务调整。
          </small>
          <div className="evmap">
            {[
              ["销量", aggregate.units + " 件"],
              ["销售额", usd(aggregate.value)],
              ["广告费", usd(aggregate.ads)],
              ["贡献利润", usd(aggregate.net)],
            ].map(([title, value]) => (
              <div key={title}>
                <small>{title}</small>
                <h2>{value}</h2>
              </div>
            ))}
          </div>
          <Grid
            columns={["SKU", "近 7 天销量", "贡献利润", "下月需求预测"]}
            rows={rows.map(({ x, report: r }) => {
              const n = x.daily.slice(-7).reduce((a, b) => a + b, 0);
              return [
                <button
                  key={x.sku}
                  className="brand"
                  onClick={() => open(x.sku, "利润测算")}
                >
                  {x.sku}
                </button>,
                n,
                usd(n * r.net),
                r.next30,
              ];
            })}
          />
        </div>
      )}
      {item && current !== "批量导入" && current !== "运营分析" && (
        <Detail
          key={snapshot.version + ":" + item.sku}
          x={item}
          tab={current}
        />
      )}
    </Workbench>
  );
}
function Batch({ onDone }: { onDone: () => void }) {
  const { busy, run } = useRuntime<CommerceState>();
  const [text, set] = useState(exampleCsv);
  return (
    <div className="box pad stack">
      <ImportText
        label="导入 CSV 或 JSON 数组"
        accept=".csv,.json"
        onText={set}
      />
      <label className="field">
        商品数据
        <textarea rows={7} value={text} onChange={(e) => set(e.target.value)} />
      </label>
      <p>
        字段依次为
        SKU、名称、售价（美元）、采购价（人民币）、现有库存、每日销量。按旧到新填写，CSV
        销量用 | 分隔，JSON 用数字数组。每批最多 200
        件，重复编号会阻止整批写入。
      </p>
      <small>新商品采用教学费率和交期，请在利润测算中核对后保存。</small>
      <div className="row">
        <button
          className="action primary"
          disabled={busy || !text.trim()}
          onClick={async () => {
            if (await run("import", { text })) onDone();
          }}
        >
          校验并导入
        </button>
        <button className="action" onClick={() => set(exampleCsv)}>
          填入 CSV 样例
        </button>
        <button
          className="action"
          onClick={() =>
            set(
              JSON.stringify(
                [
                  {
                    sku: "BOX-21",
                    name: "抽屉收纳盒",
                    price: 22,
                    cost: 26,
                    stock: 41,
                    sales: [6, 7, 9],
                  },
                ],
                null,
                2,
              ),
            )
          }
        >
          填入 JSON 样例
        </button>
      </div>
    </div>
  );
}
function Detail({ x, tab }: { x: Product; tab: string }) {
  const { data, run, busy } = useRuntime<CommerceState>();
  const { sku } = x,
    r = assess(data, x);
  const [p, set] = useState(x.p),
    [name, label] = useState(x.name),
    [stock, count] = useState(String(x.stock)),
    [daily, sales] = useState(x.daily.join(" "));
  const [supplier, supply] = useState(""),
    [cost, price] = useState(String(p.cost)),
    [lead, days] = useState(String(p.lead)),
    [moq, volume] = useState(String(p.moq));
  const [note, write] = useState(""),
    [hold, block] = useState(true);
  const estimate = settings.every(
    ([field, , lo, hi]) => p[field] >= lo && p[field] <= hi,
  )
    ? profit(p)
    : null;
  if (tab === "利润测算")
    return (
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run("save", { sku, params: p });
        }}
      >
        <div className="evhero stack">
          <div className="rtHeader">
            <h3>单件贡献利润 · 实时试算</h3>
            <div className="row">
              {(["FBA", "FBM"] as const).map((mode) => (
                <button
                  type="button"
                  className="action"
                  key={mode}
                  aria-pressed={p.mode === mode}
                  onClick={() => set({ ...p, mode })}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
          <div aria-live="polite">
            {estimate ? (
              <>
                <h1 className={estimate.net >= 0 ? "success" : "error"}>
                  {usd(estimate.net)}　{pct(estimate.margin)}
                </h1>
                <p>
                  单件成本 {usd(estimate.cost)}　·　
                  {estimate.adCap < 0
                    ? "即使停投仍亏损"
                    : "保本广告费率 " + pct(estimate.adCap)}
                </p>
                <small>
                  同参数下，{p.mode === "FBA" ? "FBM" : "FBA"} 利润为{" "}
                  {usd(
                    profit({ ...p, mode: p.mode === "FBA" ? "FBM" : "FBA" })
                      .net,
                  )}
                </small>
              </>
            ) : (
              <p className="error">请补全有效参数以计算利润。</p>
            )}
          </div>
        </div>
        <div className="box pad stack">
          <div className="rtHeader">
            <b>{x.source}</b>
            <button
              disabled={busy || !estimate}
              className="action primary"
              type="submit"
            >
              保存测算参数
            </button>
          </div>
          <div className="evmap">
            {settings.map(([field, title, min, max, step]) => (
              <label key={field} className="field">
                {title}
                <input
                  type="number"
                  required
                  min={min}
                  max={max}
                  step={step}
                  value={Number.isFinite(p[field]) ? p[field] : ""}
                  onChange={(e) =>
                    set({ ...p, [field]: e.target.valueAsNumber })
                  }
                />
              </label>
            ))}
          </div>
          <small>
            草稿仅供预览。保存后才用于选品、采购和运营分析。每项成本按美分四舍五入，配送取所选模式，佣金、广告与关税均按售价计提。
          </small>
          {estimate && (
            <>
              <Grid
                columns={["成本项", "单件（美元）"]}
                rows={Object.entries(estimate.charges).map(([k, v]) => [
                  k,
                  usd(v),
                ])}
              />
              <b>
                {usd(estimate.revenue)} − {usd(estimate.cost)} ={" "}
                {usd(estimate.net)}
              </b>
            </>
          )}
        </div>
      </form>
    );
  if (tab === "商品池")
    return (
      <form
        className="box pad stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run("edit", {
            sku,
            name,
            stock: Number(stock),
            sales: parseSales(daily),
          });
        }}
      >
        <h3>维护 {sku}</h3>
        <div className="evmap">
          <label className="field">
            商品名称
            <input
              value={name}
              required
              onChange={(e) => label(e.target.value)}
            />
          </label>
          <label className="field">
            可用库存
            <input
              type="number"
              min={0}
              value={stock}
              required
              onChange={(e) => count(e.target.value)}
            />
          </label>
        </div>
        <label className="field">
          每日销量，旧到新，空格分隔
          <textarea
            rows={3}
            value={daily}
            required
            onChange={(e) => sales(e.target.value)}
          />
        </label>
        <small>修改名称后需要重新进行合规复核。</small>
        <button className="action primary" disabled={busy}>
          更新商品
        </button>
      </form>
    );
  if (tab === "供应商核价")
    return (
      <div className="box pad stack">
        <h3>当前采购来源 · {x.source}</h3>
        <Grid
          columns={["供应商", "单价 ¥", "交期", "起订量", "操作"]}
          rows={x.quotes.map((q) => [
            q.supplier,
            q.cost,
            q.lead + " 天",
            q.moq,
            <button
              key={q.supplier}
              disabled={busy}
              className="action"
              onClick={() => run("adopt", { sku, supplier: q.supplier })}
            >
              采用报价
            </button>,
          ])}
        />
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run("quote", {
              sku,
              quote: {
                supplier,
                cost: Number(cost),
                moq: Number(moq),
                lead: Number(lead),
              },
            });
          }}
        >
          <div className="evmap">
            <label className="field">
              供应商名称
              <input
                required
                value={supplier}
                onChange={(e) => supply(e.target.value)}
              />
            </label>
            <label className="field">
              人民币单价
              <input
                type="number"
                min=".01"
                step=".01"
                required
                value={cost}
                onChange={(e) => price(e.target.value)}
              />
            </label>
            <label className="field">
              交期（天）
              <input
                type="number"
                min={1}
                max={180}
                required
                value={lead}
                onChange={(e) => days(e.target.value)}
              />
            </label>
            <label className="field">
              起订量
              <input
                type="number"
                min={1}
                required
                value={moq}
                onChange={(e) => volume(e.target.value)}
              />
            </label>
          </div>
          <button className="action primary" disabled={busy}>
            登记或更新报价
          </button>
          <small>同一供应商保留最近报价，采用后同步到当前测算参数。</small>
        </form>
      </div>
    );
  if (tab === "合规复核")
    return (
      <div className="box pad stack">
        <h3>
          {r.risk.length ? "词表匹配 · " + r.risk.join(" / ") : "无词表匹配"}
        </h3>
        <small>
          仅用合成商标和标题词做教学筛查。请另行核实授权、商标、外观专利与目标市场。
        </small>
        <label className="field">
          知识产权风险与证据
          <textarea
            rows={4}
            value={note}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <select
          aria-label="复核决定"
          value={hold ? "hold" : "pass"}
          onChange={(e) => block(e.target.value === "hold")}
        >
          <option value="hold">暂缓采购</option>
          <option value="pass">人工放行</option>
        </select>
        <button
          className="action primary"
          disabled={busy || note.trim().length < 2}
          onClick={() => run("review", { sku, note, hold })}
        >
          保存复核记录
        </button>
        {x.risks.map((v, i) => (
          <article className="rule" key={i}>
            <small>
              {new Date(v.at).toLocaleString()} · {v.name} ·{" "}
              {v.hold ? "暂缓" : "放行"}
            </small>
            <p>{v.note}</p>
          </article>
        ))}
      </div>
    );
  return (
    <div className="box pad stack">
      <div className="rtHeader">
        <h3>预计 30 天需求 {r.next30} 件</h3>
        <span>
          当前库存可用 {r.cover === null ? "—" : r.cover.toFixed(1) + " 天"}
        </span>
      </div>
      <div className="flex items-end gap-2" aria-label="最近七日销量">
        {x.daily.slice(-7).map((n, i, all) => (
          <div className="grow text-center" key={i}>
            <small>{n}</small>
            <div
              style={{
                height: Math.round((76 * n) / Math.max(1, ...all)) + 2,
                background: "var(--accent)",
                borderRadius: 4,
              }}
            />
          </div>
        ))}
      </div>
      <p>
        最近七天按旧到新以 1 到样本数为权重，日均 {r.mean.toFixed(2)}{" "}
        件。假设在途全部按期抵达，30 天后{r.projected >= 0 ? "剩余" : "缺货"}{" "}
        {Math.abs(r.projected)} 件。
      </p>
      <p>
        目标库存按已保存的交期 {x.p.lead} 天、安全库存 {x.p.safety} 天和复盘周期
        7 天计算，共 {r.target} 件。扣除库存 {x.stock} 与在途 {r.incoming}{" "}
        件，有缺口时至少采购 {x.p.moq} 件。
      </p>
      <button
        className="action primary"
        disabled={busy || !r.order || r.blocked || r.net <= 0 || r.pending}
        onClick={() => run("plan", { sku })}
      >
        {r.pending ? "已有补货单待审批" : "提交补货审批 · " + r.order + " 件"}
      </button>
      <small>审批与入库只更新本项目数据，不会向供应商发单。</small>
      {data.orders
        .filter((o) => o.sku === sku)
        .map((o) => (
          <article key={o.id} className="rule stack">
            <b>
              单号 {o.id} · {o.status} · ¥{o.cny.toFixed(2)}
            </b>
            <p>
              {o.supplier} · {o.qty} 件 · {new Date(o.at).toLocaleString()}
            </p>
            <div className="row">
              {o.status === "待审批" && (
                <>
                  <button
                    className="action"
                    disabled={busy}
                    onClick={() => run("approve", { sku, id: o.id })}
                  >
                    批准补货
                  </button>
                  <button
                    className="action"
                    disabled={busy}
                    onClick={() => run("reject", { sku, id: o.id })}
                  >
                    驳回
                  </button>
                </>
              )}
              {o.status === "在途" && (
                <button
                  className="action"
                  disabled={busy}
                  onClick={() => run("receive", { sku, id: o.id })}
                >
                  确认入库
                </button>
              )}
            </div>
          </article>
        ))}
    </div>
  );
}
