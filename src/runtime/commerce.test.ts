import { test } from "node:test";
import assert from "node:assert/strict";
import { sqlite } from "../../agent/store";
import { Registry, type Snapshot } from "./core";
import {
  assess,
  commerce,
  exampleCsv,
  forecast,
  profit,
  type CommerceState,
} from "./commerce";

const sku = "TRV-01";
const row = {
  sku: "BOX-1",
  name: "布盒",
  price: 20,
  cost: 25,
  stock: 7,
  sales: [2, 4],
};

function setup(restored?: Snapshot) {
  const registry = new Registry().register("PRJ-04", commerce);
  let state = (restored ??
    registry.initial("PRJ-04")) as Snapshot<CommerceState>;
  return {
    snapshot: () => state,
    item: () => state.data.items[0],
    report: () => assess(state.data, state.data.items[0]),
    async run(type: string, input: Record<string, unknown> = {}) {
      state = (await registry.dispatch(
        state,
        state.version,
        { type, input },
        {
          signal: new AbortController().signal,
          query: async () => [],
          emit() {},
        },
      )) as Snapshot<CommerceState>;
      return state.data;
    },
  };
}

test("unit economics round each fee to cents and switch only the delivery charge", async () => {
  const { item, run, report, snapshot } = setup();
  const p = item().p;
  const fba = profit(p);
  assert.deepEqual(fba.charges, {
    采购: 736,
    头程: 170,
    仓储: 40,
    派送: 460,
    平台: 449,
    广告: 359,
    关税: 90,
  });
  assert.equal(fba.revenue, 2990);
  assert.equal(fba.cost, 2304);
  assert.equal(fba.net, 686);
  assert.equal(fba.margin.toFixed(2), "22.94");
  assert.equal(fba.adCap.toFixed(2), "34.95");
  await run("save", { sku, params: { ...p, mode: "FBM" } });
  assert.equal(report().net, 356);
  assert.deepEqual(report().charges, { ...fba.charges, 派送: 790 });
  assert.match(snapshot().history[0].notes[0], /FBM.*\$3\.56/);
  for (const invalid of [
    { fx: 0 },
    { price: 1.001 },
    { ad: 101 },
    { moq: 0 },
    { fee: NaN },
    { mode: "other" },
  ])
    await assert.rejects(
      run("save", { sku, params: { ...p, ...invalid } }),
      /输入无效/,
    );
  assert.equal(snapshot().version, 1);
});

test("forecast weights the last seven days and applies MOQ only for a shortage", () => {
  const { report, item } = setup();
  const p = item().p;
  const r = report();
  assert.equal(r.mean, 282 / 28);
  assert.equal(r.next30, 303);
  assert.equal(r.projected, -257);
  assert.equal(r.target, 202);
  assert.equal(r.order, 156);
  assert.equal(forecast([999, 1, 1, 1, 1, 1, 1, 1], 18, 1, p).order, 50);
  assert.equal(forecast([1], 18, 2, p).order, 0);
  assert.equal(forecast([0, 0], 0, 0, p).cover, null);
  assert.equal(forecast([1, 4], 0, 0, p).mean, 3);
});

test("quoted CSV and JSON import normalized SKUs with untrusted fields excluded", async () => {
  const { run, item, snapshot } = setup();
  await run("$clear");
  const csv = exampleCsv.replace(
    "\nBAG-08,帆布工具包",
    '\r\nbag-08,"布包,""蓝色"""',
  );
  await run("import", { text: "\ufeff" + csv });
  assert.equal(item().sku, "BAG-08");
  assert.equal(item().name, '布包,"蓝色"');
  assert.deepEqual(item().daily, [6, 6, 8, 5, 9, 7, 9]);
  await run("import", { text: JSON.stringify([row]) });
  assert.equal(item().p.price, row.price);
  assert.deepEqual(item().daily, row.sales);
  const before = structuredClone(snapshot());
  const fresh = { ...row, sku: "new-1" };
  for (const text of [
    JSON.stringify([fresh, { ...row, sku: " box-1 " }]),
    JSON.stringify([fresh, { ...fresh, sku: "NEW-1" }]),
    JSON.stringify([{ ...fresh, risks: [{ hold: false }] }]),
    JSON.stringify([{ ...fresh, stock: -1 }]),
    JSON.stringify(
      Array.from({ length: 201 }, (_, i) => ({ ...row, sku: "n-" + i })),
    ),
    exampleCsv.replace("BAG-08", "another").replace("6|6", "6||6"),
    exampleCsv.replace("BAG-08", "another").replace("帆布工具包", '"未闭合'),
    exampleCsv.replace("BAG-08", "another").replace("sku,name", '"sku,name"'),
  ])
    await assert.rejects(run("import", { text }));
  assert.deepEqual(snapshot(), before);
});

test("data sets cannot approve orders or partially import a failed batch", async () => {
  const { run, snapshot } = setup();
  await run("plan", { sku });
  const before = structuredClone(snapshot());
  const add = { type: "import", input: { text: exampleCsv } };
  await assert.rejects(
    run("$dataset", {
      items: [add, { type: "approve", input: { sku, id: 1 } }],
    }),
    /数据集/,
  );
  await assert.rejects(run("$dataset", { items: [add, add] }), /重复/);
  assert.deepEqual(snapshot(), before);
});

test("reviews are tied to the title and cannot override negative margins", async () => {
  const { run, item, report } = setup();
  await assert.rejects(run("plan", { sku: "LGT-03" }), /风险/);
  await run("review", { sku: "LGT-03", hold: false, note: "授权已核实" });
  await assert.rejects(run("plan", { sku: "LGT-03" }), /正利润/);
  const edit = (name: string) =>
    run("edit", { sku, name, stock: item().stock, sales: item().daily });
  await edit("brightFOX 联名");
  assert.deepEqual(report().risk, ["BrightFox", "联名"]);
  await assert.rejects(
    run("review", { sku, hold: "false", note: "授权已核实" }),
  );
  await assert.rejects(run("review", { sku, hold: false, note: " " }));
  await run("review", { sku, hold: false, note: "授权已核实" });
  assert.equal(report().blocked, false);
  await run("plan", { sku });
  await edit("新产品");
  assert.equal(report().blocked, true);
  await assert.rejects(run("approve", { sku, id: 1 }), /重建/);
  assert.equal(item().risks[1].name, "brightFOX 联名");
});

test("a revised quote recalculates replenishment and invalidates stale approval", async () => {
  const { run, item, report } = setup();
  const quote = { supplier: "工坊", cost: 42.25, moq: 200, lead: 7 };
  await run("quote", { sku, quote: { ...quote, cost: 41 } });
  await run("quote", { sku, quote });
  assert.equal(
    item().quotes.filter((q) => q.supplier === quote.supplier).length,
    1,
  );
  assert.equal(item().p.cost, 53);
  await run("adopt", { sku, supplier: quote.supplier });
  assert.equal(item().p.lead, 7);
  assert.equal(report().order, 200);
  assert.equal(report().net, 835);
  const order = (await run("plan", { sku })).orders[0];
  assert.equal(order.cny, 8450);
  assert.equal(order.supplier, quote.supplier);
  await run("save", { sku, params: { ...item().p, cost: 40 } });
  assert.equal(item().source, "手动核价");
  await assert.rejects(run("approve", { sku, id: order.id }), /重建/);
  assert.equal(
    (await run("reject", { sku, id: order.id })).orders[0].status,
    "已驳回",
  );
  await assert.rejects(run("receive", { sku, id: order.id }), /在途/);
  assert.equal((await run("plan", { sku })).orders[0].cny, 8000);
});

test("approval and receipt stay scoped to one SKU and survive SQLite reload", async (t) => {
  const store = sqlite(":memory:");
  t.after(() => store.close());
  const initial = setup();
  const order = (await initial.run("plan", { sku, qty: 999, cny: 1 }))
    .orders[0];
  assert.equal(order.qty, 156);
  assert.equal(order.cny, 8268);
  assert.equal(initial.report().incoming, 0);
  assert.equal(initial.report().pending, true);
  const input = { sku, id: order.id };
  await assert.rejects(initial.run("receive", input), /在途/);
  await assert.rejects(initial.run("plan", { sku }), /待审批/);
  await assert.rejects(
    initial.run("approve", { ...input, sku: "LGT-03" }),
    /待审批/,
  );
  assert.ok(await store.commit("ops", initial.snapshot()));
  await initial.run("approve", input);
  assert.ok(await store.commit("ops", initial.snapshot()));
  assert.equal(await store.commit("ops", initial.snapshot()), false);
  assert.equal(await store.read("other", "PRJ-04"), undefined);
  const loaded = await store.read("ops", "PRJ-04");
  assert.ok(loaded);
  const { report, run, item, snapshot } = setup(loaded);
  assert.equal(report().incoming, 156);
  assert.equal(report().pending, false);
  assert.equal(report().order, 0);
  assert.equal(item().stock, 46);
  await assert.rejects(run("approve", input), /待审批/);
  await assert.rejects(run("plan", { sku }), /库存充足/);
  await run("receive", input);
  await assert.rejects(run("receive", input), /在途/);
  assert.equal(item().stock, 202);
  assert.equal(report().incoming, 0);
  assert.ok(await store.commit("ops", snapshot()));
  const saved = await store.read("ops", "PRJ-04");
  assert.deepEqual(saved?.data, snapshot().data);
  assert.deepEqual(
    saved?.history.map((e) => e.type),
    ["receive", "approve", "plan"],
  );
});

test("changed inventory cannot make an approved minimum order impossible to receive", async () => {
  const { run, item } = setup();
  await run("save", { sku, params: { ...item().p, moq: 1_000_000 } });
  const edit = (stock: number) =>
    run("edit", { sku, name: item().name, stock, sales: [1] });
  await edit(0);
  await run("plan", { sku });
  await edit(1);
  await assert.rejects(run("approve", { sku, id: 1 }), /库存/);
  await edit(0);
  await run("approve", { sku, id: 1 });
  await assert.rejects(edit(1), /库存/);
  await run("receive", { sku, id: 1 });
  assert.equal(item().stock, 1_000_000);
});
