// From the repo root with an isolated, seeded preview on 127.0.0.1:3100:
// npm install --prefix .tmp-check --no-save playwright-core@1.66.1
// $env:NODE_PATH=(Resolve-Path .tmp-check/node_modules).Path
// $env:NEXUS_TEST_REGISTRATION='1'  # Creates two disposable learner accounts
// node scripts/runtime-browser.cjs
// Optional: NEXUS_TEST_SCREENSHOTS=1 replaces docs/runtime/screens/*.png on success.
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");

const site = "http://127.0.0.1:3100";
const runtime = "http://127.0.0.1:8110";
const settings = site + "/projects/runtime";
const rag = "enterprise-knowledge-rag";
const talent = "ai-talent-management";
const ops = "smart-ops-digital-employee";
const commerce = "cross-border-ecommerce-ai";
const tuning = "vertical-llm-finetuning-platform";
const gateway = "enterprise-inference-gateway";
const screenshots = new Map();

async function shot(page, name) {
  if (process.env.NEXUS_TEST_SCREENSHOTS !== "1" || screenshots.has(name))
    return;
  await page.evaluate(() => document.fonts.ready.then(() => true));
  screenshots.set(name, await page.screenshot({ animations: "disabled" }));
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const click = (page, name) => button(page, name).click();
const panel = (page) => page.locator(".panel:visible");
const ready = (page, mode = "Demo") =>
  page
    .locator(".envButton")
    .filter({ hasText: new RegExp(mode + ".*就绪") })
    .waitFor();

async function openProject(page, slug) {
  await page.goto(site + "/projects/" + slug + "?view=product");
  await ready(page);
  await page.locator(".rtWorkspace").waitFor();
  assert.equal(await page.locator(".spaces button").count(), 7);
  assert.ok((await page.locator(".rail").count()) <= 1);
}

async function knowledge(page) {
  await openProject(page, rag);
  await click(page, "发送问题");
  await page.locator(".ragTurn .ragText").filter({ hasText: "30天" }).waitFor();
  await shot(page, "knowledge");

  await page.context().setOffline(true);
  try {
    await page.waitForFunction(() => !navigator.onLine);
    await click(page, "文档管理");
    await page.getByLabel("上传文件", { exact: true }).setInputFiles({
      name: "补贴.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("员工冬季供暖补贴为每月572元。"),
    });
    await click(page, "上传并索引");
    await panel(page)
      .locator("strong")
      .filter({ hasText: "补贴.txt" })
      .first()
      .waitFor();
    await click(page, "智能问答");
    await page.locator(".ragApp textarea").first().fill("供暖补贴");
    await click(page, "发送问题");
    await page
      .locator(".ragTurn .ragText")
      .filter({ hasText: "572元" })
      .waitFor();
  } finally {
    await page.context().setOffline(false);
  }
  await page.reload();
  await page
    .locator(".ragTurn .ragText")
    .filter({ hasText: "572元" })
    .waitFor();
  await click(page, "RAG 评估");
  await click(page, "运行评估");
  await page
    .locator(".ragMetrics")
    .getByText(/Recall@K/)
    .waitFor();
  await shot(page, "evaluation");
  await click(page, "测试与运维");
  await click(page, "执行只读查询");
  await panel(page)
    .locator("tbody tr")
    .filter({ hasText: "evaluate" })
    .waitFor();
  await panel(page).getByText("P95", { exact: true }).waitFor();
  await shot(page, "monitor");
  await page.getByLabel("运行记录 SQL").fill("SELECT not_a_field FROM records");
  await click(page, "执行只读查询");
  await panel(page).getByText("本次会话未完成的操作").waitFor();
  await panel(page)
    .getByText(/未识别的查询字段/)
    .first()
    .waitFor();
  await click(page, "重新检查服务");
  await ready(page);
  assert.equal(await panel(page).getByText("本次会话未完成的操作").count(), 0);
  console.log(
    "PASS PRJ-01 · offline TXT indexing, answer, reload, evaluation and SQL history",
  );
}

async function recruiting(page) {
  await click(page, "解析并匹配岗位");
  await panel(page)
    .getByText(/岗位匹配度/)
    .waitFor();
  await panel(page)
    .getByText(/经验 36 个月/)
    .waitFor();
  await shot(page, "talent");
  await click(page, "智能问数");
  await click(page, "执行 SQLite 查询");
  await panel(page)
    .locator("pre")
    .filter({ hasText: /SELECT/i })
    .waitFor();
  await panel(page).locator("tbody tr").first().waitFor();
  await shot(page, "analytics");
  await page.getByLabel("人才管理角色").selectOption("面试官");
  await panel(page)
    .getByText(/仅录入本部门/)
    .waitFor();
  assert.equal(await button(page, "智能问数").count(), 0);
}

async function ticket(page) {
  await click(page, "创建工单");
  await click(page, "分派工单");
  await click(page, "执行任务");
  await panel(page)
    .getByText(/写操作已拦截/)
    .waitFor();
  assert.equal(await button(page, "批准并执行").count(), 0);
  await page.getByLabel("当前操作人").selectOption("主管");
  await click(page, "批准并执行");
  await click(page, "验收关闭");
  await panel(page)
    .locator("article b")
    .filter({ hasText: "已关闭" })
    .waitFor();
  await panel(page).locator("pre").filter({ hasText: "第 1 次重启" }).waitFor();
  await shot(page, "ops");
}

async function progress(page) {
  await click(page, "学习与面试");
  await page.getByLabel(/关联实操证据/).selectOption({ index: 1 });
  const notes = page.getByLabel("学习笔记与任务复盘");
  const proof = await notes.inputValue();
  assert.match(proof, /实操.*PRJ-03.*Demo.*close/);
  await click(page, "自评完成任务");
  await button(page, "重新学习").waitFor();
  await page.reload();
  await page.getByLabel(/关联实操证据/).waitFor();
  await panel(page)
    .locator("button.choice")
    .filter({ hasText: "已完成" })
    .click();
  assert.equal(await notes.inputValue(), proof);
  await shot(page, "progress");
  await page.goto(site + "/projects");
  await page
    .locator('.ps .project[href="/projects/' + ops + '"]')
    .getByText(/· 1\/\d+/)
    .waitFor();

  await openProject(page, ops);
  await page.getByLabel("工单列表").waitFor();
  for (const [action, count] of [
    ["清空当前项目", 0],
    ["恢复教学数据", 2],
  ]) {
    await ready(page);
    await click(page, "数据与记录");
    page.once("dialog", (dialog) => dialog.accept());
    await click(page, action);
    await ready(page);
    assert.equal(await page.getByLabel("工单列表").count(), 0);
    await click(page, "运维知识库");
    await panel(page)
      .getByText("运维知识库 · " + count + " 篇")
      .waitFor();
    await click(page, "工单中心");
  }
  await click(page, "工程实现");
  await panel(page)
    .locator(".monaco-editor .view-line")
    .filter({ hasText: /import/ })
    .first()
    .waitFor();
  await shot(page, "source");
  console.log(
    "PASS PRJ-02/03 · resume matching, SQLite, permissions, approval, notes, progress, reset and source",
  );
}

async function register(page) {
  const username = "qa_" + randomUUID();
  const response = await page.request.post(site + "/api/auth/register", {
    maxRedirects: 0,
    data: {
      username,
      email: username + "@example.invalid",
      password: randomUUID(),
      displayName: "本地测试",
    },
  });
  assert.equal(response.status(), 200, "Preview account registration failed");
  await page.goto(settings);
  await page.getByLabel("环境名称").waitFor();
}

async function checkSecret(page, token) {
  const state = await page.context().storageState({ indexedDB: true });
  const session = await page.evaluate(() => JSON.stringify(sessionStorage));
  assert.ok(
    !JSON.stringify(state).includes(token) && !session.includes(token),
    "Agent token persisted in browser storage",
  );
}

async function profiles(page) {
  await page.goto(settings);
  await button(page, "登录后管理真实环境").waitFor();
  await register(page);
  const name = page.getByLabel("环境名称");
  const api = page.getByLabel("API Endpoint");
  const key = page.getByLabel("短期访问令牌");
  await name.fill("sandbox-a");
  for (const url of [
    "http://192.168.1.10",
    "https://127.0.0.1",
    "http://127.0.0.1:8000",
    "https://user:pwd@api.example.org",
    "https://example.org/path",
  ]) {
    await api.fill(url);
    await click(page, "保存环境");
    await page
      .getByRole("alert")
      .filter({ hasText: /仅允许 https/ })
      .waitFor();
    assert.equal(await key.count(), 0);
  }
  await api.fill(runtime);
  await click(page, "保存环境");
  await click(page, "设为默认");
  await page.getByText(/已设为默认/).waitFor();
  const secret = randomUUID();
  await key.fill(secret);
  await checkSecret(page, secret);
  await page.reload();
  await key.waitFor();
  assert.equal(await key.inputValue(), "");
  assert.equal(await name.inputValue(), "sandbox-a");
  await name.fill("sandbox-b");
  await click(page, "保存环境");
  await button(page, "★ sandbox-b").waitFor();
  const tab = await page.context().newPage();
  await tab.goto(settings);
  await tab.getByLabel("短期访问令牌").waitFor();
  await click(tab, "＋ 新建环境");
  await tab.getByLabel("环境名称").fill("concurrent");
  await click(tab, "保存环境");
  await button(tab, "concurrent").waitFor();
  await tab.close();
  await name.fill("first-tab");
  await click(page, "保存环境");
  await button(page, "★ first-tab").waitFor();
  await page.reload();
  await button(page, "concurrent").waitFor();
  await key.waitFor();
  assert.equal(await name.inputValue(), "first-tab");
  page.once("dialog", (dialog) => dialog.accept());
  await click(page, "删除配置");
  await key.waitFor({ state: "hidden" });
  await page.reload();
  await button(page, "concurrent").waitFor();
  assert.equal(await button(page, "★ first-tab").count(), 0);
  assert.equal(await button(page, "first-tab").count(), 0);
  await register(page);
  await name.fill("本地测试");
  await click(page, "保存环境");
  await click(page, "设为默认");
  await page.getByText(/已设为默认/).waitFor();
  assert.equal(await button(page, "concurrent").count(), 0);
  console.log(
    "PASS profiles · guest gate, URL validation, default, rename, concurrent edits, delete and user isolation",
  );
}

async function connect(page, token, verify = false) {
  await page.locator(".envButton").click();
  await page.getByLabel("短期访问令牌").fill(token);
  if (verify) {
    await click(page, "测试连接");
    await page.getByText(/健康检查通过/).waitFor();
    await shot(page, "connection");
  }
  await click(page, "连接并切换");
  await ready(page, "Real");
}

// Use the site's links to exercise the shared in-memory Real session.
async function switchProject(page, slug) {
  await page.locator('.head a[href="/projects"]').click();
  await page.locator('.project[href="/projects/' + slug + '"]').click();
  await ready(page, "Real");
  await click(page.locator(".spaces"), "产品体验");
  await page.locator(".rtWorkspace").waitFor();
}

async function crossProject(page, token) {
  await switchProject(page, commerce);
  await click(page, "批量导入");
  await page
    .getByLabel("商品数据")
    .fill(
      "sku,name,price,cost,stock,sales\nQA-04,棉布收纳包,24,32,71,4|5|7|3|5|8|6",
    );
  await click(page, "校验并导入");
  const product = panel(page).locator("tbody tr").filter({ hasText: "QA-04" });
  await product.getByText("71", { exact: true }).waitFor();

  await switchProject(page, tuning);
  await click(page, "训练配置");
  await page.getByLabel("训练轮数").fill("1");
  await click(page, "创建教学模拟任务");
  await click(page, "演练下一轮");
  const trained = panel(page)
    .locator("article .tag")
    .filter({ hasText: "演练完成" });
  await trained.waitFor();
  await click(page, "评估与对比");
  await page.getByLabel("模型版本名称").fill("QA-05");
  await click(page, "运行检索基线");
  const metrics = panel(page).locator("tbody tr").filter({ hasText: "QA-05" });
  await metrics.getByText("检索基线", { exact: true }).waitFor();
  assert.match(await metrics.innerText(), /\d+\.\d%\s+\d+\.\d%/);

  await switchProject(page, gateway);
  await click(page, "模型与路由");
  await button(page, "注入故障").first().click();
  await button(page, "恢复副本").waitFor();
  await click(page, "发送请求");
  await page.getByLabel("路由首选").selectOption("local-a");
  await page.getByLabel("请求内容").fill("QA-06 路由回显");
  await click(panel(page).locator("form"), "发送请求");
  const output = panel(page)
    .locator("article pre")
    .filter({ hasText: "QA-06 路由回显" });
  await output.waitFor();
  await panel(page).getByText("最近响应 · HTTP 200").waitFor();
  await panel(page).getByText("local-a 失败 → local-b 成功").waitFor();

  // Full reload forgets credentials, but reconnecting must restore Agent data.
  await page.reload();
  await ready(page);
  assert.equal(await output.count(), 0);
  await connect(page, token);
  await output.waitFor();
  await click(page, "请求分析");
  await panel(page)
    .getByText(/累计 1 次请求/)
    .waitFor();
  await switchProject(page, commerce);
  await click(page, "商品池");
  await product.getByText("71", { exact: true }).waitFor();
  await switchProject(page, tuning);
  await click(page, "任务与日志");
  await trained.waitFor();
  await click(page, "评估与对比");
  await metrics.getByText("检索基线", { exact: true }).waitFor();
  await checkSecret(page, token);
  console.log(
    "PASS Real · PRJ-04/05/06 CSV import, simulated training, baseline, local failover and persistence after reconnect",
  );
}

async function online(page, token) {
  await openProject(page, rag);
  assert.equal(await page.locator(".ragTurn").count(), 0);
  await connect(page, token, true);
  const response = page.waitForResponse(
    (r) =>
      r.url() === runtime + "/v1/projects/PRJ-01" &&
      r.request().method() === "POST",
  );
  await click(page, "发送问题");
  assert.equal((await response).status(), 200);
  const answer = page.locator(".ragTurn .ragText").filter({ hasText: "30天" });
  await answer.waitFor();
  await shot(page, "real");
  await checkSecret(page, token);
  await page.locator(".envButton").click();
  await page.locator("dialog[open] button.choice").click();
  await ready(page);
  assert.equal(await page.locator(".ragTurn").count(), 0);
  await connect(page, token);
  await answer.waitFor();
  await openProject(page, talent);
  await connect(page, token);
  await recruiting(page);
  await openProject(page, ops);
  await connect(page, token);
  await ticket(page);
  console.log(
    "PASS Real · PRJ-01/02/03 on temporary Agent, Demo isolation, reconnect and token checks",
  );
  await crossProject(page, token);
  const another = await page.context().newPage();
  await another.goto(settings);
  await another.getByLabel("短期访问令牌").waitFor();
  await another
    .locator("header button")
    .filter({ hasText: "本地测试" })
    .first()
    .click();
  await click(another, "退出登录");
  await button(another, "登录后管理真实环境").waitFor();
  await ready(page);
  assert.equal(await page.getByText("QA-05", { exact: true }).count(), 0);
  await another.close();
  console.log(
    "PASS two tabs · sign out removes Real session and previous account results",
  );
}

async function withAgent(page) {
  const dir = await mkdtemp(join(tmpdir(), "nexus-smoke-"));
  const token = randomUUID();
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^RUNTIME_/i.test(k)),
  );
  const agent = spawn(process.execPath, ["--import", "tsx", "agent/start.ts"], {
    windowsHide: true,
    stdio: ["ignore", "pipe", "inherit"],
    env: {
      ...env,
      RUNTIME_TOKEN: token,
      RUNTIME_ORIGIN: site,
      RUNTIME_DB: join(dir, "test.sqlite"),
    },
  });
  const closed = new Promise((resolve) => agent.once("close", resolve));
  try {
    // Only proceed once our own child has bound port 8110.
    const [output] = await Promise.race([
      once(agent.stdout, "data", { signal: AbortSignal.timeout(15000) }),
      closed.then(() => {
        throw Error("Could not start the test Agent on 127.0.0.1:8110");
      }),
      once(agent, "error").then(([error]) => {
        throw error;
      }),
    ]);
    assert.match(output.toString(), /AI Nexus Agent · 127\.0\.0\.1:8110/);
    await online(page, token);
  } finally {
    agent.kill();
    await closed;
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function main() {
  if (process.env.NEXUS_TEST_REGISTRATION !== "1") {
    throw Error(
      "Set NEXUS_TEST_REGISTRATION=1 only on a disposable local preview database at " +
        site,
    );
  }
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({ channel: "msedge" });
  try {
    const context = await browser.newContext({
      viewport: { width: 1520, height: 980 },
      locale: "zh-CN",
    });
    context.setDefaultTimeout(15000);
    const errors = [];
    context.on("weberror", (event) => errors.push(event.error().message));
    await context.route(
      (url) => ![site, runtime].includes(url.origin),
      (route) => route.abort(),
    );
    const page = await context.newPage();
    await knowledge(page);
    await openProject(page, talent);
    await recruiting(page);
    await openProject(page, ops);
    await ticket(page);
    await progress(page);
    await profiles(page);
    await withAgent(page);
    assert.deepEqual(errors, [], "Unexpected browser errors");
  } finally {
    await browser.close();
  }
  for (const [name, image] of screenshots) {
    await writeFile(join("docs", "runtime", "screens", name + ".png"), image);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
