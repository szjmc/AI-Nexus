import { test } from "node:test";
import assert from "node:assert/strict";
import { ops } from "./ops";
test("审批前拦截设备变更，拒绝重复提交，验证本地工具执行", async () => {
  const s = ops.seed(false),
    svc = {
      signal: new AbortController().signal,
      log() {},
      emit() {},
      query: async () => [],
    };
  const call = async (
    type: string,
    input: Record<string, unknown> = { id: 1 },
  ) => ops.apply(s, { type, input }, svc);
  await call("ticket", { subject: "请重启", device: "edge-01" });
  await call("assign", { id: 1, owner: "设备专员" });
  await call("execute");
  assert.equal(s.devices[0].up, false);
  await assert.rejects(call("approve"));
  await call("role", { actor: "主管" });
  await call("approve");
  await assert.rejects(call("approve"));
  await call("close");
  assert.equal(s.devices[0].restarts, 1);
  assert.equal(s.tickets[0].status, "已关闭");
  await call("help", { question: "VPN 登录失败" });
  assert.match(s.answer, /系统时间/);
});
