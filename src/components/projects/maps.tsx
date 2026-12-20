import { features } from "@/lib/evidence";
import { traces } from "@/lib/project-examples";
import { useEffect, useState, useRef } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  MarkerType,
  Position,
  Handle,
  type ReactFlowInstance,
  type NodeProps,
  type Node,
  type Edge,
  type OnNodesChange,
} from "@xyflow/react";
import { plan, related, techGroups } from "@/lib/project-studio";
import { schema } from "@/lib/project-schema";
import { Links, Resources, useStudio } from "./context";
import { Preview } from "./preview";
import { Maximize, ArrowRight, ChevronDown, ChevronUp } from "lucide-react";

export function Overview() {
  const { project: p, go } = useStudio(),
    s = p.specJson,
    b = plan(p);
  const [step, pick] = useState(0),
    [branch, exception] = useState(false);
  return (
    <div className="stack">
      {p.code === "PRJ-01" && (
        <>
          <div className="evhero stack">
            <small>知识服务 / 业务全景</small>
            <h1>从一份制度到一条可核验的回答</h1>
            <p>
              管理员划分知识范围，编辑发布文档，读者对照引用核实答案，审计员检查授权与评估记录。
            </p>
            <div className="row">
              
              <button className="action" onClick={() => go("source")}>
                阅读 Python 工程
              </button>
              <button className="action" onClick={() => go("tasks")}>
                继续学习
              </button>
            </div>
          </div>
          <div className="box pad">
            <h2>功能地图 · 选择业务查看实现</h2>
            <div className="evmap">
              {["空间", "文档", "问答", "治理"].map((d) => (
                <div key={d}>
                  <strong>{d}</strong>
                  {features
                    .filter((f) => f.domain === d)
                    .map((f) => (
                      <button
                        className="choice"
                        key={f.id}
                        onClick={() => go("brief", { feature: f.id })}
                      >
                        {f.name} ↗
                      </button>
                    ))}
                </div>
              ))}
            </div>
            <p className="rule">
              学习成果 · 交付一套能验证租户隔离和来源的 FastAPI
              服务，并用标注集检查文档变更。以下为扩展设计目标。
            </p>
          </div>
        </>
      )}
      <div className="box pad">
        <h2>业务流程</h2>
        <p>{s.background}</p>
        <p className="mt-2">
          <strong>现有难点　</strong>
          {b.pain}
        </p>
        <div className="row rule">
          {s.businessFlow.map((name, i) => (
            <div className="row" key={i}>
              {i > 0 && <ArrowRight size={16} />}
              <button
                className="action"
                aria-pressed={step === i && !branch}
                onClick={() => {
                  pick(i);
                  exception(false);
                }}
              >
                {i + 1} · {name}
              </button>
            </div>
          ))}
          <button
            className="action"
            aria-pressed={branch}
            onClick={() => exception(!branch)}
          >
            ↳ 异常分支
          </button>
        </div>
        <div className="rule">
          <small>参与角色　{b.roles.join(" / ")}</small>
          {branch ? (
            <>
              <h3>{s.troubleshooting[0].symptom}</h3>
              <button className="action" onClick={() => go("incidents")}>
                进入故障复现 →
              </button>
            </>
          ) : (
            <>
              <h3 className="mt-2">{s.businessFlow[step]}</h3>
              <div className="row">
                {s.businessFlow[step - 1] ?? "开始"} →{" "}
                <strong className="brand">{s.businessFlow[step]}</strong> →{" "}
                {s.businessFlow[step + 1] ?? "验收"}
              </div>
              <p className="muted mt-2">数据流　{s.dataFlow.join(" · ")}</p>
            </>
          )}
        </div>
      </div>
      <div className="box overflow-hidden">
        <button className="w-full text-left" onClick={() => go("architecture")}>
          <div className="row justify-between p-4">
            <b>系统架构 · {s.archLayers.length} 层</b>
            <span className="brand">探索调用路径 ↗</span>
          </div>
          <Preview p={p} />
        </button>
        <div className="pad">
          {s.archLayers.map((l) => (
            <div className="line" key={l.layer}>
              <b>{l.layer}　</b>
              {l.components.join(" · ")}
            </div>
          ))}
        </div>
      </div>
      <div className="columns">
        <div className="box pad">
          <h2>技术职责</h2>
          {techGroups(p).map(({ name, tools }) => (
            <div className="line" key={name}>
              <b>{name}</b>
              {!tools.length && <small>　项目未单列</small>}
              {tools.map((t) => (
                <div className="row justify-between" key={t}>
                  {t}
                  <Resources term={t} />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="box pad">
          <h2>建设范围</h2>
          {[...s.prdGoals, ...s.prdNonGoals.map((t) => "不包含 · " + t)].map(
            (t) => (
              <div key={t} className="line">
                {t}
              </div>
            ),
          )}
          <p className="rule muted">{p.metricsDisclaimer}</p>
        </div>
      </div>
    </div>
  );
}
export function Requirements() {
  const { project: p, go } = useStudio(),
    s = p.specJson;
  return (
    <div className="stack">
      <div className="box pad">
        <h2>需求分析 · {p.industry}</h2>
        {s.background}
        <p className="rule">
          {plan(p).roles.join(" / ")}　·　{plan(p).pain}
        </p>
      </div>
      <div className="columns">
        {[s.prdGoals, s.prdNonGoals].map((list, i) => (
          <div key={i} className="box pad">
            <h3>{i ? "非项目范围" : "目标与验收范围"}</h3>
            {list.map((t) => (
              <p className="line" key={t}>
                {t}
              </p>
            ))}
          </div>
        ))}
      </div>
      <div className="box pad">
        <h2>技术选型记录</h2>
        {s.techChoices.map((t) => (
          <div className="line" key={t.topic}>
            <div className="row justify-between">
              <b>
                {t.topic} · {t.choice}
              </b>
              <Resources term={t.choice} />
            </div>
            {t.reason}
          </div>
        ))}
        <button
          className="action primary mt-4"
          onClick={() => go("architecture")}
        >
          查看架构 →
        </button>
      </div>
    </div>
  );
}

type MapNode = Node<
  {
    title: string;
    items: string[];
    selectedItem: number;
    collapsed: boolean;
    focused: boolean;
    choose: (n: number) => void;
    toggle: () => void;
    warn: boolean;
  },
  "studio"
>;
function Block({ data: d }: NodeProps<MapNode>) {
  return (
    <div
      className="box w-[252px] overflow-hidden"
      style={{
        borderColor: d.warn
          ? "var(--danger)"
          : d.focused
            ? "var(--success)"
            : "var(--border-strong)",
      }}
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />
      <div className="row justify-between bg-[var(--surface-inset)] p-3">
        <strong>{d.title}</strong>
        <button
          className="nodrag"
          aria-label={d.collapsed ? "展开节点" : "折叠节点"}
          onClick={(e) => {
            e.stopPropagation();
            d.toggle();
          }}
        >
          {d.collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </button>
      </div>
      {!d.collapsed &&
        d.items.map((t, i) => (
          <button
            key={i}
            className="choice nodrag !py-1.5 text-[13px]"
            aria-current={d.selectedItem === i}
            onClick={(e) => {
              e.stopPropagation();
              d.choose(i);
            }}
          >
            {t}
          </button>
        ))}
    </div>
  );
}
const nodeTypes = { studio: Block };
export function Diagram({ er = false }: { er?: boolean }) {
  const ctx = useStudio(),
    { project: p, go, layer, component, table } = ctx,
    s = p.specJson,
    b = plan(p),
    tables = schema(p);
  const [filter, setFilter] = useState(false),
    [tracing, trace] = useState(0),
    [scenario, scenarioSet] = useState("正常"),
    [q, search] = useState("");
  const [closed, close] = useState<number[]>([]),
    [positions, move] = useState<Record<string, { x: number; y: number }>>({});
  const [measured, measure] = useState<Record<string, MapNode["measured"]>>({});
  const flow = useRef<ReactFlowInstance<MapNode, Edge> | null>(null),
    wrap = useRef<HTMLDivElement>(null);
  const index = er ? table : layer;
  const visible = ctx.view === (er ? "database" : "architecture");
  useEffect(() => {
    if (!visible) return;
    const id = requestAnimationFrame(() => {
      const node = flow.current?.getNode(String(index));
      if (!node) return;
      const view = flow.current?.getViewport();
      const box = wrap.current?.querySelector(".graph");
      if (!view || !box) return;
      const x = node.position.x * view.zoom + view.x,
        y = node.position.y * view.zoom + view.y;
      if (
        x < 0 ||
        y < 0 ||
        x + 250 * view.zoom > box.clientWidth ||
        y + 150 * view.zoom > box.clientHeight
      )
        void flow.current?.setCenter(
          node.position.x + 126,
          node.position.y + 125,
          { zoom: 1 },
        );
    });
    return () => cancelAnimationFrame(id);
  }, [index, visible]);
  const flows =
    traces[p.code] ??
    b.paths.map((path, i) => ({
      name: "路径 " + (i + 1),
      api: 0,
      steps: path.map(
        (n, j) => [n, 0, s.dataFlow[j] ?? "输出"] as [number, number, string],
      ),
    }));
  const flowData = flows[tracing];

  const [stepIndex, setStep] = useState(0);
  const stop = Math.floor(flowData.steps.length / 2);
  const visibleSteps =
    scenario === "异常"
      ? flowData.steps.slice(0, stop + 1)
      : scenario === "重试"
        ? [
            ...flowData.steps.slice(0, stop + 1),
            ...flowData.steps.slice(stop - 1),
          ]
        : flowData.steps;
  const currentStep = visibleSteps[stepIndex];
  const selectedStep =
    currentStep?.[0] === layer && currentStep?.[1] === component
      ? stepIndex
      : visibleSteps.findIndex(([l, c]) => l === layer && c === component);
  const activeStep = visibleSteps[selectedStep];
  const atStep = selectedStep >= 0;
  const stepName = (i: number) => {
    const entry = visibleSteps[i];
    return entry ? s.archLayers[entry[0]].components[entry[1]] : undefined;
  };
  const route = visibleSteps
    .map((step) => step[0])
    .filter((n, i, a) => !i || a[i - 1] !== n);
  const model = er
    ? tables.map((t) => ({
        title: t.name,
        items: t.fields.map(
          (f) =>
            (f.pk ? "PK " : f.fk ? "FK " : f.index ? "IDX " : "") +
            f.name +
            " · " +
            f.type,
        ),
      }))
    : s.archLayers.map((l) => ({ title: l.layer, items: l.components }));
  const select = (i: number, c = 0) => {
    if (er) {
      const j = b.links.findIndex((pair) => pair[1] === i);
      go("database", {
        ...related(p, j < 0 ? layer : j),
        table: i,
        component: 0,
      });
    } else
      go("architecture", {
        ...related(p, i),
        component: c,
        api: flowData.steps.some(([l, k]) => l === i && k === c)
          ? flowData.api
          : related(p, i).api,
      });
  };
  const nodes: MapNode[] = model.map((m, i) => ({
    id: String(i),
    type: "studio",
    selected: index === i,
    measured: measured[i],
    position: positions[i] ?? {
      x: 46 + (i % 2) * 335,
      y: 24 + Math.floor(i / 2) * (er ? 480 : 282),
    },
    data: {
      ...m,
      selectedItem: index === i && !er ? component : -1,
      collapsed: closed.includes(i),
      focused: !er && route.includes(i),
      warn: !er && scenario !== "正常" && i === flowData.steps[stop][0],
      choose: (c) => select(i, c),
      toggle: () =>
        close((old) =>
          old.includes(i) ? old.filter((n) => n !== i) : [...old, i],
        ),
    },
  }));
  const edges: Edge[] = er
    ? tables.flatMap((t, i) =>
        t.fields.flatMap((f) => {
          if (!f.fk) return [];
          const target = tables.findIndex(
            (x) => x.name === f.fk?.split(".")[0],
          );
          if (target < 0 || (filter && i !== table && target !== table))
            return [];
          return [
            {
              id: i + f.name,
              source: String(i),
              target: String(target),
              label: f.name,
              style: { stroke: "var(--chart-4)", strokeWidth: 2 },
            },
          ];
        }),
      )
    : route.slice(1).map((n, i) => ({
        id: "path" + i,
        source: String(route[i]),
        target: String(n),
        type: "smoothstep",
        label: String(i + 1),
        animated: true,
        style: {
          stroke: scenario === "正常" ? "var(--success)" : "var(--warning)",
          strokeWidth: 2.5,
        },
      }));
  const onChange: OnNodesChange<MapNode> = (changes) => {
    for (const c of changes)
      if (
        c.type === "dimensions" &&
        c.dimensions &&
        c.dimensions.width &&
        c.dimensions.height
      )
        measure((old) => ({ ...old, [c.id]: c.dimensions }));
      else if (c.type === "position" && c.position)
        move((old) => ({ ...old, [c.id]: c.position! }));
  };
  const focus = (i: number, c = 0) => {
    if (i < 0) return;
    select(i, c);
    const pos = nodes[i].position;
    void flow.current?.setCenter(pos.x + 125, pos.y + 120, {
      zoom: 1,
      duration: 200,
    });
  };
  const matches = model.findIndex((m) =>
    [m.title, ...m.items].join(" ").toLowerCase().includes(q.toLowerCase()),
  );
  const jump = () => {
    if (matches >= 0)
      focus(
        matches,
        Math.max(
          0,
          model[matches].items.findIndex((t) =>
            t.toLowerCase().includes(q.toLowerCase()),
          ),
        ),
      );
  };
  const current = s.archLayers[layer],
    idx = route.indexOf(layer),
    t = tables[table];
  return (
    <div ref={wrap} className="graphwrap stack">
      <div className="row">
        <input
          placeholder={er ? "搜索表或字段" : "搜索层或组件"}
          value={q}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") jump();
          }}
        />
        <button className="action" disabled={matches < 0} onClick={jump}>
          {matches < 0 ? "无匹配" : "定位"}
        </button>
        <button
          className="action"
          onClick={() => {
            move({});
            close([]);
            void flow.current?.setViewport({ x: 0, y: 0, zoom: 1 });
          }}
        >
          自动布局
        </button>
        <button
          className="action"
          onClick={() => close(closed.length ? [] : model.map((_, i) => i))}
        >
          {closed.length ? "展开全部" : "只看分层"}
        </button>
        <button
          className="action"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : wrap.current?.requestFullscreen()
          }
        >
          <Maximize size={15} />
          全屏
        </button>
        {er ? (
          <button
            className="action"
            aria-pressed={filter}
            onClick={() => setFilter(!filter)}
          >
            只看关联线
          </button>
        ) : (
          <>
            <select
              aria-label="业务路径"
              value={tracing}
              onChange={(e) => {
                const i = +e.target.value;
                trace(i);
                setStep(0);
                const [l, c] = flows[i].steps[0];
                go("architecture", {
                  ...related(p, l),
                  component: c,
                  api: flows[i].api,
                });
              }}
            >
              {flows.map((f, i) => (
                <option key={i} value={i}>
                  {f.name}
                </option>
              ))}
            </select>
            {["正常", "异常", "重试"].map((v) => (
              <button
                key={v}
                className="action"
                aria-pressed={scenario === v}
                onClick={() => {
                  scenarioSet(v);
                  const to = v === "正常" ? 0 : stop;
                  setStep(to);
                  const [l, c] = flowData.steps[to];
                  focus(l, c);
                }}
              >
                {v}
              </button>
            ))}
          </>
        )}
      </div>
      <div className="row">
        {(er ? model.map((_, i) => i) : route).map((n, i) => (
          <button className="brand" key={i} onClick={() => focus(n)}>
            {i > 0 && !er ? "→ " : ""}
            {model[n].title}
          </button>
        ))}
        {!er && scenario !== "正常" && (
          <span className="error">
            {scenario === "异常" ? "模拟中断" : "回退一步后重试"}
          </span>
        )}
      </div>
      {!er && (
        <div className="box p-3">
          <small>
            组件追踪 · 点击步骤定位模块与数据变化{" "}
            {p.code === "PRJ-04" && tracing === 0
              ? " · 并行分支按展示次序列出"
              : ""}
          </small>
          <div className="row mt-2">
            {visibleSteps.map(([l, c], i) => (
              <button
                key={i}
                className="action"
                aria-pressed={i === selectedStep}
                onClick={() => {
                  setStep(i);
                  focus(l, c);
                }}
              >
                {i + 1} · {s.archLayers[l].components[c]}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="columns">
        <div className="box graph overflow-hidden">
          <ReactFlow<MapNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onInit={(r) => {
              flow.current = r;
            }}
            onNodesChange={onChange}
            onNodeClick={(_, node) => select(+node.id)}
            nodesConnectable={false}
            deleteKeyCode={null}
            minZoom={0.25}
            maxZoom={1.6}
            defaultEdgeOptions={{
              markerEnd: { type: MarkerType.ArrowClosed },
              labelStyle: { fill: "var(--foreground)" },
              labelBgStyle: { fill: "var(--paper)" },
            }}
          >
            <Background color="var(--chart-grid)" />
            <MiniMap pannable zoomable nodeColor="var(--chart-4)" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
        <aside className="box pad max-h-[65vh] overflow-auto">
          {er ? (
            <>
              <h2>{t.name}</h2>
              <small>{t.relation} · SQLite 教学结构</small>
              <div className="overflow-auto">
                <table className="data">
                  <thead>
                    <tr>
                      <th>字段 / 约束</th>
                      <th>类型</th>
                      <th>NULL</th>
                      <th>默认</th>
                      <th>注释</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.fields.map((f) => (
                      <tr key={f.name}>
                        <td>
                          {f.name} {f.pk ? "PK" : ""}{" "}
                          {f.fk ? "FK → " + f.fk : ""} {f.index ? "IDX" : ""}
                        </td>
                        <td>{f.type}</td>
                        <td>{f.nullable ? "是" : "否"}</td>
                        <td>{f.fallback ?? "—"}</td>
                        <td>{f.comment}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <>
              <small>{current.layer} · 教学调用路径</small>
              <h2>{current.components[component] ?? current.layer}</h2>
              {current.note}
              {[
                ["技术实现", current.components.join(" · ")],
                [
                  "上游",
                  atStep
                    ? (stepName(selectedStep - 1) ?? "业务输入")
                    : idx < 0
                      ? "不在当前路径"
                      : (s.archLayers[route[idx - 1]]?.layer ?? "业务输入"),
                ],
                [
                  "输入 → 输出",
                  atStep
                    ? (visibleSteps[selectedStep - 1]?.[2] ?? "业务请求") +
                      " → " +
                      activeStep[2]
                    : s.dataFlow[
                        Math.min(Math.max(idx, 0), s.dataFlow.length - 1)
                      ],
                ],
                [
                  "下游",
                  atStep
                    ? (stepName(selectedStep + 1) ??
                      (scenario === "异常" ? "模拟中断" : "业务输出"))
                    : idx < 0
                      ? "不在当前路径"
                      : (s.archLayers[route[idx + 1]]?.layer ??
                        (scenario === "异常" ? "中断" : "返回业务结果")),
                ],
                [
                  "异常处理",
                  s.troubleshooting[
                    p.code === "PRJ-01" && layer === 0 && component === 1
                      ? 1
                      : 0
                  ].resolution,
                ],
              ].map(([k, v]) => (
                <div className="line" key={k}>
                  <small>{k}</small>
                  <p>{v}</p>
                </div>
              ))}
              <Resources term={current.components[component] ?? b.knowledge} />
            </>
          )}
          <Links />
        </aside>
      </div>
    </div>
  );
}
