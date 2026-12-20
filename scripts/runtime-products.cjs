// Requires Playwright Core and a local preview with the built-in project catalogue.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const base = "http://127.0.0.1:3100/projects/";
async function test() {
  const b = await chromium.launch({
    channel: process.env.NEXUS_BROWSER || "msedge",
  });
  const p = await b.newPage({ viewport: { width: 1520, height: 980 } });
  p.setDefaultTimeout(20000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message.slice(0, 200)));
  const btn = (t) => p.getByRole("button", { name: t, exact: true }).first();
  const click = (t) => btn(t).click();
  const panel = p.locator(".rtWorkspace");
  const wait = (t) =>
    panel
      .getByText(t, { exact: false })
      .filter({ visible: true })
      .first()
      .waitFor();
  const shot = async (n) => {
    await p.evaluate(() => document.fonts.ready.then(() => true));
    if (process.env.NEXUS_TEST_SCREENSHOTS === "1")
      await p.screenshot({
        path: "docs/runtime/screens/" + n + ".png",
        animations: "disabled",
      });
  };
  const go = async (slug) => {
    await p.goto(base + slug + "?view=product");
    await panel.waitFor();
    assert.equal(await p.locator(".spaces button").count(), 7);
  };
  try {
    await go("cross-border-ecommerce-ai");
    await wait("$6.86");
    const price = p.getByLabel("售价（美元）", { exact: true });
    const original = await price.inputValue();
    await price.fill("1");
    await wait(/−\$/);
    await price.fill(original);
    await wait("$6.86");
    await shot("commerce");
    await click("库存与补货");
    await click("提交补货审批 · 156 件");
    await click("批准补货");
    await click("确认入库");
    await wait("已入库");
    await p.reload();
    await click("库存与补货");
    await wait("已入库");
    console.log("PRJ-04 pricing, approval, receipt, reload passed");
    await go("vertical-llm-finetuning-platform");
    await click("训练配置");
    await click("QLoRA");
    await click("创建教学模拟任务");
    await wait("待演练");
    for (let i = 0; i < 3; i++) await click("演练下一轮");
    await wait("演练完成");
    await shot("training");
    await click("评估与对比");
    await click("运行检索基线");
    await wait("样本明细");
    await p.reload();
    await click("评估与对比");
    await wait("样本明细");
    console.log("PRJ-05 QLoRA simulator, baseline evaluation, reload passed");
    await go("enterprise-inference-gateway");
    await click("模型与路由");
    await click("注入故障");
    await wait("已注入故障");
    await click("发送请求");
    const send = () =>
      panel
        .locator("article")
        .getByRole("button", { name: "发送请求", exact: true })
        .click();
    await send();
    await wait("local-a 失败 → local-b 成功");
    await wait("HTTP 200");
    await shot("gateway");
    await click("限流与熔断");
    await p.getByLabel("每分钟请求 RPM").fill("1");
    await click("保存策略");
    await wait("已更新限流");
    await click("发送请求");
    await send();
    await wait("HTTP 429");
    await click("访问密钥");
    await click("撤销密钥");
    await wait("已撤销");
    await click("用于调试");
    await send();
    await wait("HTTP 401");
    await p.reload();
    await wait("HTTP 401");
    await click("请求分析");
    await wait("累计 3 次请求");
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => localStorage.setItem("ai-nexus-theme", "dark"));
    await p.reload();
    await panel.waitFor();
    await wait("HTTP 401");
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    );
    await shot("gateway-mobile");
    console.log("PRJ-06 failover, RPM, revoke, reload, narrow viewport passed");
    assert.deepEqual(errors, []);
  } catch (err) {
    console.error((await p.locator("body").innerText()).slice(-900), errors);
    throw err;
  } finally {
    await b.close();
  }
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
