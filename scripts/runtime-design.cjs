// Guest Demo only. Run against a local preview using the same NODE_PATH
// as runtime-browser.cjs. Set NEXUS_TEST_SCREENSHOTS=1 to refresh the guide.
const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const { writeFile } = require("node:fs/promises");
const { join } = require("node:path");

const projects = [
  ["enterprise-knowledge-rag", "rag", "upload", "documents"],
  ["ai-talent-management", "talent", "resume", "people"],
  ["smart-ops-digital-employee", "ops", "ticket", "tickets"],
  ["cross-border-ecommerce-ai", "commerce", "import", "items"],
  ["vertical-llm-finetuning-platform", "tuning", "dataset", "sets"],
  ["enterprise-inference-gateway", "gateway", "model", "models"],
];
const images = new Map();

async function testProject(page, index, [slug, source, command, entity]) {
  const code = "PRJ-0" + (index + 1);
  const panel = page.locator(".panel:visible");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const section = (name) =>
    page
      .locator('.rail a[aria-current="page"]')
      .filter({ hasText: name })
      .waitFor();
  const collectionSize = async () => {
    const row = panel
      .locator("tbody tr")
      .filter({ has: page.getByText(entity, { exact: true }) });
    return Number(await row.locator("td").last().innerText());
  };
  const capture = async (name) => {
    if (index !== 0 || process.env.NEXUS_TEST_SCREENSHOTS !== "1") return;
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.mouse.move(0, 0);
    images.set(name, await page.screenshot({ animations: "disabled" }));
  };

  await page.goto("http://127.0.0.1:3100/projects/" + slug);
  await page
    .locator(".envButton")
    .filter({ hasText: /Demo.*就绪/ })
    .waitFor();
  await click("业务设计");
  await section("实操流程");
  const steps = panel.locator(".rtFlow button");
  assert.equal(await steps.count(), 4);
  for (const step of await steps.all()) {
    await step.click();
    assert.equal(await step.getAttribute("aria-pressed"), "true");
    const title = await step.locator("strong").innerText();
    await panel.getByRole("heading", { name: title, exact: true }).waitFor();
    await panel.getByText("异常处理", { exact: true }).waitFor();
    await panel.getByText("数据关系", { exact: true }).waitFor();
    await panel
      .locator("aside")
      .getByText(/还没有这个环节的操作/)
      .waitFor();
  }

  await click("技术设计");
  await section("运行架构");
  assert.deepEqual(await panel.locator(".rtChain strong").allTextContents(), [
    "Demo.execute",
    "Worker",
    "Registry.dispatch",
    source + ".apply",
    "IndexedDB 事务",
  ]);
  const before = await collectionSize();
  await click("调试命令 →");
  await section("命令调试");
  const input = page.getByLabel("command · JSON");
  const receipt = panel.locator("aside pre");
  await input.fill("{");
  await click("执行当前命令");
  await panel
    .getByRole("alert")
    .filter({ hasText: /不是有效的 JSON/ })
    .waitFor();
  await click("载入 " + command + " 示例");
  assert.equal(JSON.parse(await input.inputValue()).type, command);
  page.once("dialog", (dialog) => dialog.accept());
  await click("执行当前命令");
  const submitted = JSON.parse(await receipt.innerText());
  assert.equal(submitted.code, code);
  assert.equal(submitted.version, 1);
  assert.equal(submitted.event.type, command);
  assert.ok(submitted.event.notes.length > 0);

  await click("查询操作次数");
  assert.equal(JSON.parse(await input.inputValue()).type, "$history");
  await click("执行当前命令");
  const report = JSON.parse(
    await receipt.filter({ hasText: "$history" }).innerText(),
  );
  assert.equal(report.code, code);
  assert.equal(report.version, 2);
  assert.equal(report.event.type, "$history");
  assert.deepEqual(report.rows, [{ type: command, runs: 1 }]);
  await capture("debug");

  // Reopen the saved workflow to verify the UI reflects the committed event.
  await click("业务设计");
  await page.reload();
  await section("实操流程");
  await steps.first().filter({ hasText: "1 条记录" }).waitFor();
  await panel
    .locator("aside strong")
    .filter({ hasText: command + " ·" })
    .waitFor();
  await panel
    .locator("aside")
    .getByText(submitted.event.notes[0], { exact: true })
    .waitFor();
  await capture("workflow");
  await click("技术设计");
  await panel.getByText("数据模型 · v2", { exact: true }).waitFor();
  assert.equal(await collectionSize(), before + 1);
  await capture("architecture");
  console.log(
    "PASS",
    code,
    command,
    "· 4 steps, module chain, command, SQL count and persisted",
    entity,
  );
}

async function main() {
  const browser = await chromium.launch({
    channel: process.env.NEXUS_BROWSER || "chrome",
  });
  const errors = [];
  try {
    const page = await browser.newPage({
      viewport: { width: 1520, height: 980 },
      locale: "zh-CN",
    });
    page.setDefaultTimeout(20000);
    page.on("pageerror", (error) => errors.push(error.message));
    for (const [index, project] of projects.entries()) {
      await testProject(page, index, project);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
  for (const [name, screenshot] of images) {
    await writeFile(
      join(__dirname, "../docs/runtime/screens", name + ".png"),
      screenshot,
    );
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
