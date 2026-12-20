import type { Code, Command } from "./core";
export const examples: Record<Code, Command> = {
  "PRJ-01": {
    type: "upload",
    input: {
      libraryId: 1,
      name: "培训规则.md",
      text: "培训材料应在开课前两个工作日发放。",
    },
  },
  "PRJ-02": {
    type: "resume",
    input: {
      alias: "培训学员",
      text: "工作经验：3 年。掌握 Python、SQL 和 Docker。",
    },
  },
  "PRJ-03": {
    type: "ticket",
    input: { subject: "边缘设备巡检", device: "edge-01" },
  },
  "PRJ-04": {
    type: "import",
    input: {
      text: "sku,name,price,cost,stock,sales\nPEN-12,笔袋,12.5,17,32,3|6|8|4|5|6",
    },
  },
  "PRJ-05": {
    type: "dataset",
    input: {
      name: "工单问答",
      ratio: 25,
      text: JSON.stringify([
        { instruction: "怎么创建工单", output: "在工单中心创建。" },
        { instruction: "谁能审批", output: "值班主管。" },
      ]),
    },
  },
  "PRJ-06": { type: "model", input: { name: "local-extra", rate: 2 } },
};
