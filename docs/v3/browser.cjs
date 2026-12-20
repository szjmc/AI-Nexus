const { chromium } = require("playwright-core"),
  assert = require("assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "msedge" });
  const p = await b.newPage({
    viewport: { width: 1536, height: 960 },
    deviceScaleFactor: 0.8,
  });
  try {
    p.setDefaultTimeout(7000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const base = "http://127.0.0.1:3100/projects/";
    const click = (t) =>
      p.getByText(t, { exact: true }).filter({ visible: true }).first().click();
    const shot = async (n) => {
      await p.waitForTimeout(460);
      console.log(
        n,
        await p.evaluate(() => [
          innerWidth,
          document.documentElement.scrollWidth,
          ...[
            ...document.querySelectorAll(".panel:not([hidden]),.evgrid,.head"),
          ].map((x) => x.scrollWidth - x.clientWidth),
        ]),
      );
      await p.screenshot({ path: "docs/v3/" + n + ".png" });
    };
    for (const x of (
      await (await p.request.get("http://127.0.0.1:3100/api/projects")).json()
    ).projects
      .slice()
      .reverse()) {
      await p.goto(base + x.slug);
      await p.locator(".spaces").waitFor();
      assert.ok((await p.locator(".rail").count()) <= 1);
      console.log(x.code, await p.locator(".head strong").innerText());
    }
    await shot("home");
    await click("进入产品体验 →");
    const run = async (txt) => {
      await click("执行模拟");
      await p
        .locator(".ev pre[role=status]")
        .filter({ hasText: txt })
        .waitFor();
    };
    const role = async (i) => p.getByLabel("体验角色").selectOption(String(i));
    await run("30天");
    await shot("product");
    await role(5);
    await run("60天");
    await click("上传并解析");
    await run("403");
    await role(2);
    await run('"job": 4');
    await click("解析任务");
    await p.getByLabel("任务编号").fill("4");
    await run("ready");
    await click("智能问答");
    await role(3);
    await p.getByLabel("问题", { exact: true }).fill("住宿");
    await run("500");
    await click("引用溯源");
    await p.getByLabel("消息编号").fill("3");
    await run("500");
    await click("智能问答");
    await click("业务需求 ↗");
    await shot("brief");
    await click("架构 ↗");
    await shot("design");
    await click("时序");
    await shot("sequence");
    await click("表结构 ↗");
    await shot("tables");
    await click("接口 ↗");
    await p.getByLabel("执行环境").selectOption("1");
    await click("Authorization");
    await p.getByPlaceholder("Bearer 密钥，仅发往本机").fill(process.env.KEY_1);
    await click("参数");
    await click("发送到本机");
    await p.locator("pre[role=status]").filter({ hasText: "30天" }).waitFor();
    await shot("api");
    await click("源码 ↗");
    await p.locator(".monaco-editor:visible").first().waitFor();
    await shot("source");
    await click("测试 ↗");
    await click("运行本地测试");
    await shot("verify");
    await p.locator('.rail a[href="?view=fault"]').click();
    for (let i = 0; i < 13; i++) {
      await p.locator(".ev aside .choice").nth(i).click();
      await click("注入故障");
      await click("提示一");
      await click("查看根因");
      await p.locator(".ev .box .action").last().click();
      await p.getByText(/回归通过/).waitFor();
    }
    await shot("fault");
    await p.locator('.rail a[href="?view=deploy"]').click();
    await click("模拟启动");
    await shot("deploy");
    await p.evaluate(() => localStorage.setItem("ai-nexus-theme", "dark"));
    await p.goto(base + "enterprise-knowledge-rag?view=design&feature=upload");
    await p.locator(".evstage").waitFor();
    await shot("dark");
    await p.setViewportSize({ width: 390, height: 844 });
    await shot("mobile");
    assert.deepEqual(errors, []);
    console.log("PASS");
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
