import { z } from "zod";
import type { Business } from "./core";
import { buildIndex, retrieve, extractAnswer } from "./search";

export const skills = {
  "device.read": { label: "设备巡检", write: false },
  "device.restart": { label: "恢复服务", write: true },
  "knowledge.search": { label: "查询手册", write: false },
};
type Tool = keyof typeof skills;
type Status = "待分派" | "处理中" | "待审批" | "已解决" | "已关闭";
type Ticket = {
  id: number;
  subject: string;
  device: string;
  team: string;
  owner: string;
  skill: Tool;
  status: Status;
  due: number;
  end?: number;
  result?: string;
  trace: string[];
};
export type OpsState = {
  tickets: Ticket[];
  seq: number;
  actor: "值班员" | "主管";
  devices: { id: string; up: boolean; restarts: number }[];
  tools: { name: string; skill: Tool }[];
  answer: string;
  manual: { title: string; text: string }[];
};
const tool = z.enum(["device.read", "device.restart", "knowledge.search"]);
const text = z.string().trim().min(1).max(240);
function intent(subject: string): Tool {
  if (/重启|恢复服务|restart/i.test(subject)) return "device.restart";
  return /巡检|排查|状态|掉线|离线|告警/.test(subject)
    ? "device.read"
    : "knowledge.search";
}
function search(s: OpsState, q: string) {
  const refs = s.manual.map((m) => buildIndex(m.text, m.title));
  const answer = extractAnswer(retrieve(refs, q));
  return answer.answer + " " + answer.sources.map((h) => h.key).join(" · ");
}
export const ops: Business<OpsState> = {
  seed(empty) {
    return {
      tickets: [],
      seq: 0,
      actor: "值班员",
      answer: "",
      devices: [
        { id: "edge-01", up: false, restarts: 0 },
        { id: "cache-02", up: true, restarts: 0 },
      ],
      tools: (Object.keys(skills) as Tool[]).map((skill) => ({
        name: skill,
        skill,
      })),
      manual: empty
        ? []
        : [
            {
              title: "SOP-09",
              text: "设备离线时先确认电源和网络，记录巡检结果。恢复服务需要主管审批。",
            },
            {
              title: "SOP-14",
              text: "VPN 登录失败时，请核对系统时间和账号状态，再联系服务台申请重置。",
            },
          ],
    };
  },
  apply(s, { type, input = {} }, { log }) {
    if (type === "role") {
      s.actor = z.enum(["值班员", "主管"]).parse(input.actor);
      log("教学操作人 · " + s.actor);
      return;
    }
    if (type === "manual") {
      s.manual.push({
        title: text.parse(input.title),
        text: text.max(2000).parse(input.text),
      });
      log("新增处理手册");
      return;
    }
    if (type === "help") {
      s.answer = search(s, text.parse(input.question));
      log("已搜索 " + s.manual.length + " 篇处理手册");
      return;
    }
    if (type === "register") {
      const name = z
        .string()
        .regex(/^[a-z][a-z0-9._-]{2,40}$/)
        .parse(input.name);
      const skill = tool.parse(input.skill);
      if (s.tools.some((t) => t.name === name)) throw Error("工具名称重复");
      s.tools = s.tools.filter((t) => t.skill !== skill);
      s.tools.push({ name, skill });
      log("本地工具已绑定 · " + name);
      return;
    }
    if (type === "ticket") {
      const { subject, device } = z
        .object({ subject: text, device: text })
        .parse(input);
      if (!s.devices.some((d) => d.id === device)) throw Error("设备不存在");
      const skill = intent(subject);
      const team = skill === "knowledge.search" ? "服务台" : "设备运维";
      const ticket: Ticket = {
        id: ++s.seq,
        subject,
        device,
        team,
        owner: "",
        skill,
        status: "待分派",
        due: Date.now() + (skills[skill].write ? 30 : 120) * 60000,
        trace: [
          "调度员收到任务 · " + team,
          "意图识别 · " + skills[skill].label,
        ],
      };
      s.tickets.unshift(ticket);
      ticket.trace.forEach(log);
      return;
    }
    const t = s.tickets.find((x) => x.id === input.id);
    if (!t) throw Error("请选择工单");
    function step(line: string) {
      const event = s.actor + " · " + line;
      t!.trace.push(event);
      log(event);
    }
    if (type === "assign" && t.status === "待分派") {
      t.owner = z.enum(["一线支持", "设备专员"]).parse(input.owner);
      t.status = "处理中";
      step("分派给" + t.owner);
      return;
    }
    if (type === "close" && t.status === "已解决") {
      t.status = "已关闭";
      step("验收关闭");
      return;
    }
    if (type === "reject" && t.status === "待审批" && s.actor === "主管") {
      t.status = "处理中";
      step("拒绝变更，设备保持原状");
      return;
    }
    const authorized =
      type === "approve" && s.actor === "主管" && t.status === "待审批";
    if (!authorized && (type !== "execute" || t.status !== "处理中"))
      throw Error("角色无权限或工单状态不允许该操作");
    if (!authorized && s.actor !== "值班员") throw Error("请由值班员发起任务");
    const binding = s.tools.find((x) => x.skill === t.skill);
    if (!binding) throw Error("未绑定工具");
    step("规划 · 核验目标 → " + skills[t.skill].label + " → 复查");
    step("工具选择 · " + binding.name);
    if (skills[t.skill].write && !authorized) {
      t.status = "待审批";
      step("拦截写操作，等待主管授权");
      return;
    }
    const d = s.devices.find((x) => x.id === t.device)!;
    switch (t.skill) {
      case "device.read":
        t.result =
          d.id +
          " · " +
          (d.up ? "在线" : "离线") +
          " · 已重启 " +
          d.restarts +
          " 次";
        break;
      case "device.restart":
        d.restarts++;
        d.up = true;
        t.result = d.id + " 已恢复 · 第 " + d.restarts + " 次重启";
        break;
      case "knowledge.search":
        t.result = search(s, t.subject);
        break;
    }
    step("执行器返回 · " + t.result);
    if (!t.result || (t.skill === "device.restart" && !d.up))
      throw Error("执行结果校验失败");
    if (t.skill === "knowledge.search" && t.result.startsWith("没有可用证据")) {
      step("校验未通过，补充知识后重新执行");
      return;
    }
    t.end = Date.now();
    t.status = "已解决";
    step("复核通过，等待验收");
  },
};
