"use client";
import { useState } from "react";
import {
  demoData,
  score,
  type TuningState,
  type TrainConfig,
} from "@/runtime/tuning";
import { useRuntime } from "./context";
import { Workbench, ImportText, Grid } from "./shared";
type Dataset = TuningState["sets"][number];
const tabs = ["数据集", "训练配置", "任务与日志", "评估与对比"];
const pct = (n: number) => (n * 100).toFixed(1) + "%";
function download(d: Dataset, part: "train" | "validation") {
  const text = d[part]
    .map(({ prompt, answer, rejected }) =>
      JSON.stringify(
        rejected
          ? { prompt, chosen: answer, rejected }
          : { instruction: prompt, output: answer },
      ),
    )
    .join("\n");
  const url = URL.createObjectURL(
    new Blob([text], { type: "application/x-ndjson" }),
  );
  const a = document.createElement("a");
  a.download = "dataset-" + d.id + "-" + part + ".jsonl";
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function TuningProduct() {
  const { snapshot } = useRuntime<TuningState>();
  return <Lab key={snapshot.history.find((e) => e.type.startsWith("$"))?.id} />;
}
function Lab() {
  const { data: s, run, busy } = useRuntime<TuningState>();
  const [tab, pick] = useState(tabs[0]),
    [version, choose] = useState(0);
  const d = s.sets.find((item) => item.id === version) ?? s.sets[0];
  const [text, body] = useState(d ? "" : demoData),
    [name, label] = useState("客服问答"),
    [ratio, split] = useState("25");
  const [expanded, toggle] = useState(!d);
  const saved = d && (
    <div className="box pad stack">
      <div>
        <small>
          数据集 #{d.id} · {d.kind}
        </small>
        <h3>{d.name}</h3>
      </div>
      <div className="bar">
        <i
          style={{
            width: pct(d.train.length / (d.train.length + d.validation.length)),
          }}
        />
      </div>
      <p>
        训练 {d.train.length} 条　验证 {d.validation.length} 条
      </p>
      <small>
        原始 {d.total} 条，去重 {d.duplicates} 条，剔除无效样本 {d.invalid}{" "}
        条。验证集目标占比 {d.ratio}%，两侧各保留至少一条。
      </small>
      {d.errors.length > 0 && (
        <details>
          <summary>格式校验 · 前 12 项</summary>
          {d.errors.map((v) => (
            <p key={v}>{v}</p>
          ))}
        </details>
      )}
    </div>
  );
  return (
    <Workbench tabs={tabs} tab={tab} onSelect={pick} aside={saved}>
      <div className="rtHeader">
        <h2>{tab}</h2>
        {d && (
          <select
            aria-label="数据集版本"
            value={d.id}
            onChange={(e) => choose(+e.target.value)}
          >
            {s.sets.map((v) => (
              <option key={v.id} value={v.id}>
                #{v.id} · {v.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {tab === "数据集" && (
        <>
          <div className="box pad stack">
            <div className="rtHeader">
              <h3>导入与清洗</h3>
              <button className="action" onClick={() => toggle(!expanded)}>
                {expanded ? "收起" : "＋ 导入数据集"}
              </button>
            </div>
            {expanded && (
              <>
                <ImportText
                  label="选择 JSON 或 JSONL 文件"
                  accept=".json,.jsonl"
                  onText={(content, file) => {
                    body(content);
                    label(file.slice(0, 72));
                  }}
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="field">
                    数据集名称
                    <input
                      value={name}
                      maxLength={72}
                      onChange={(e) => label(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    验证集占比（5–50%）
                    <input
                      type="number"
                      value={ratio}
                      min={5}
                      max={50}
                      onChange={(e) => split(e.target.value)}
                    />
                  </label>
                </div>
                <label className="field">
                  数据预览与编辑
                  <textarea
                    rows={6}
                    value={text}
                    onChange={(e) => body(e.target.value)}
                    placeholder='{"instruction":"问题","output":"回答"}'
                  />
                </label>
                <small>
                  支持 Alpaca、单轮 ShareGPT 或 DPO（prompt / chosen /
                  rejected）。请使用脱敏样本，每次至少两条不同问题。相同问题标注冲突会中止导入。
                </small>
                <div className="row">
                  <button
                    className="action primary"
                    disabled={busy || !text.trim()}
                    onClick={async () => {
                      if (await run("dataset", { name, ratio: +ratio, text })) {
                        choose(0);
                        toggle(false);
                        body("");
                      }
                    }}
                  >
                    校验并创建版本
                  </button>
                  <button
                    className="brand"
                    onClick={() => {
                      body(demoData);
                      label("客服问答");
                    }}
                  >
                    载入教学样本
                  </button>
                </div>
              </>
            )}
          </div>
          {d && (
            <div className="box pad stack">
              <div className="rtHeader">
                <h3>验证样本</h3>
                <button
                  className="action primary"
                  onClick={() => pick("训练配置")}
                >
                  配置训练 →
                </button>
              </div>
              <p>
                清理空白字符并按问题去重，再按问题的稳定顺序划分。训练与验证样本不会重叠。
              </p>
              <div className="max-h-72 overflow-auto">
                {d.validation.slice(0, 30).map((row, i) => (
                  <div className="line" key={i}>
                    <b>
                      {i + 1}　{row.prompt}
                    </b>
                    <p>{row.answer}</p>
                    {row.rejected && <small>对照回答 · {row.rejected}</small>}
                  </div>
                ))}
              </div>
              <div className="row">
                <small>最多预览 30 条</small>
                <button className="action" onClick={() => download(d, "train")}>
                  导出训练集
                </button>
                <button
                  className="action"
                  onClick={() => download(d, "validation")}
                >
                  导出验证集
                </button>
              </div>
            </div>
          )}
        </>
      )}
      {!d && tab !== "数据集" && (
        <button className="action" onClick={() => pick("数据集")}>
          请先导入数据集
        </button>
      )}
      {d && tab === "训练配置" && (
        <Config key={d.id} d={d} next={() => pick("任务与日志")} />
      )}
      {d && tab === "任务与日志" && (
        <Jobs key={d.id} d={d} next={() => pick("评估与对比")} />
      )}
      {d && tab === "评估与对比" && <Evaluate key={d.id} d={d} />}
    </Workbench>
  );
}

function Config({ d, next }: { d: Dataset; next: () => void }) {
  const { health, run, busy } = useRuntime<TuningState>();
  const [config, set] = useState<TrainConfig>({
    dataset: d.id,
    base: "Qwen2.5-7B-Instruct",
    method: "LoRA",
    rank: 8,
    alpha: 16,
    epochs: 3,
    batch: 4,
    lr: 0.0002,
  });
  const fields = [
    ["rank", "秩 Rank", 256],
    ["alpha", "缩放系数 Alpha", 1024],
    ["batch", "批大小", 256],
    ["epochs", "训练轮数", 30],
    ["lr", "学习率", 0.01],
  ] as const;
  async function submit(real: boolean) {
    if (
      real &&
      !confirm(
        "将训练集、验证集和参数交给已配置的自托管训练服务。可能产生计算费用，确认提交？",
      )
    )
      return;
    if (await run(real ? "submit" : "simulate", { ...config })) next();
  }
  return (
    <div className="box pad stack">
      <h3>{d.kind} · 适配器参数</h3>
      <label className="field">
        基座模型标识
        <input
          maxLength={72}
          value={config.base}
          onChange={(e) => set({ ...config, base: e.target.value })}
        />
      </label>
      <div className="row">
        {(["LoRA", "QLoRA"] as const).map((method) => (
          <button
            key={method}
            className="action"
            aria-pressed={config.method === method}
            onClick={() => set({ ...config, method })}
          >
            {method}
          </button>
        ))}
      </div>
      <p>
        {config.method === "LoRA"
          ? "冻结基座，仅训练低秩适配器。"
          : "量化基座后训练低秩适配器。具体量化配置由自托管训练服务决定。"}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key, title, max]) => (
          <label className="field" key={key}>
            {title}
            <input
              type="number"
              min={key === "lr" ? 0 : 1}
              max={max}
              step={key === "lr" ? "any" : 1}
              value={config[key] || ""}
              onChange={(e) => set({ ...config, [key]: +e.target.value })}
            />
          </label>
        ))}
      </div>
      {config.batch > 0 && config.epochs > 0 && config.rank > 0 && (
        <small>
          按单卡、不丢弃尾批估算，计划处理{" "}
          {Math.ceil(d.train.length / config.batch) * config.epochs} 批。Alpha /
          Rank = {(config.alpha / config.rank).toFixed(2)}。
        </small>
      )}
      <div className="row">
        <button
          className="action primary"
          disabled={busy}
          onClick={() => submit(false)}
        >
          创建教学模拟任务
        </button>
        {health.capabilities.includes("train") && (
          <button
            className="action"
            disabled={busy}
            onClick={() => submit(true)}
          >
            提交真实训练
          </button>
        )}
      </div>
      <small>
        教学模拟只计算批次和状态，无 GPU
        作业、损失值或权重文件。真实提交需在运行环境连接已启用训练服务的 Agent。
      </small>
    </div>
  );
}

function Jobs({ d, next }: { d: Dataset; next: () => void }) {
  const { data: s, run, busy } = useRuntime<TuningState>();
  const jobs = s.jobs.filter((j) => j.config.dataset === d.id);
  const [id, pick] = useState(0),
    j = jobs.find((j) => j.id === id) ?? jobs[0];
  if (!j) return <p>本版本尚无任务，请在训练配置中创建。</p>;
  return (
    <div className="box pad stack">
      <select
        aria-label="训练任务"
        value={j.id}
        onChange={(e) => pick(+e.target.value)}
      >
        {jobs.map((v) => (
          <option key={v.id} value={v.id}>
            #{v.id} · {v.config.method} · {v.status}
          </option>
        ))}
      </select>
      <div className="rtHeader">
        <h3>{j.config.base}</h3>
        <span className="tag">{j.status}</span>
      </div>
      {j.mode === "demo" ? (
        <>
          <p>教学模拟 · 仅推演数据批次</p>
          <div className="bar">
            <i style={{ width: pct(j.done / j.config.epochs) }} />
          </div>
          {["待演练", "演练中"].includes(j.status) && (
            <div className="row">
              <button
                className="action primary"
                disabled={busy}
                onClick={() => run("step", { id: j.id })}
              >
                演练下一轮
              </button>
              <button
                className="action"
                disabled={busy}
                onClick={() => run("stop", { id: j.id })}
              >
                停止演练
              </button>
            </div>
          )}
        </>
      ) : (
        <p>服务回执 · {j.remoteId}</p>
      )}
      <pre className="terminal">{j.logs.join("\n")}</pre>
      <details>
        <summary>任务参数快照</summary>
        <pre className="terminal">{JSON.stringify(j.config, null, 2)}</pre>
      </details>
      <button className="brand" onClick={next}>
        导入预测并对比模型 →
      </button>
    </div>
  );
}

function Evaluate({ d }: { d: Dataset }) {
  const { data: s, busy, run } = useRuntime<TuningState>();
  const versions = s.reports.filter((r) => r.dataset === d.id);
  const [name, label] = useState(""),
    [text, body] = useState(""),
    [id, pick] = useState(0);
  const report = versions.find((r) => r.id === id) ?? versions[0];
  async function evaluate(baseline: boolean) {
    const title = name.trim() || (baseline ? "字符检索基线" : "");
    if (
      await run(baseline ? "baseline" : "evaluate", {
        dataset: d.id,
        name: title,
        ...(baseline ? {} : { text }),
      })
    ) {
      pick(0);
      label("");
      body("");
    }
  }
  return (
    <>
      <div className="box pad stack">
        <h3>登记模型版本与预测</h3>
        <p>
          按验证集顺序提供 {d.validation.length} 条预测，每行一个 JSON
          对象。也可直接跑训练集最近邻检索，得到无需 GPU 的比较基线。
        </p>
        <label className="field">
          模型版本名称
          <input
            value={name}
            onChange={(e) => label(e.target.value)}
            placeholder="如 adapter-v2"
            maxLength={72}
          />
        </label>
        <ImportText
          label="导入模型预测"
          accept=".jsonl,.json"
          onText={(v) => body(v)}
        />
        <label className="field">
          预测内容
          <textarea
            rows={4}
            value={text}
            onChange={(e) => body(e.target.value)}
            placeholder='{"prediction":"模型的回答"}'
          />
        </label>
        <div className="row">
          <button
            className="action primary"
            disabled={busy || !text.trim() || !name.trim()}
            onClick={() => evaluate(false)}
          >
            评估预测
          </button>
          <button
            className="action"
            disabled={busy}
            onClick={() => evaluate(true)}
          >
            运行检索基线
          </button>
        </div>
        <small>
          检索基线使用训练集中与问题字符 F1
          最高的样本回答。样本顺序决定并列时的选择。
        </small>
      </div>
      {report && (
        <div className="box pad stack">
          <h3>同一验证集的模型对比</h3>
          <Grid
            columns={["模型版本", "预测来源", "完全匹配", "字符 F1"]}
            rows={versions.map((r) => [
              <button className="brand" key={r.id} onClick={() => pick(r.id)}>
                {r.name}
              </button>,
              r.method,
              pct(r.exact),
              pct(r.f1),
            ])}
          />
          <small>
            完全匹配按清洗后全文逐条比较。字符 F1 = 2 × 相同字符数 ÷
            两个答案字符总数，重复字符按较少一方计数，再按样本取平均。两项均衡量文本重合，不能证明事实正确。
          </small>
          <h3>{report.name} · 样本明细</h3>
          {d.validation.slice(0, 30).map((r, i) => (
            <div key={i} className="line">
              <b>{r.prompt}</b>
              <p>参考　{r.answer}</p>
              <p>预测　{report.predictions[i]}</p>
              <small>
                字符 F1　{pct(score(r.answer, report.predictions[i]))}
              </small>
            </div>
          ))}
          <small>最多展示前 30 条。</small>
        </div>
      )}
    </>
  );
}
