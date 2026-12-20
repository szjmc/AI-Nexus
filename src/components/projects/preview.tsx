import { traces } from "@/lib/project-examples";
import type { Project } from "@/lib/project-studio";
import { ArrowRight } from "lucide-react";
export function Preview({ p, peek = false }: { p: Project; peek?: boolean }) {
  const flow = traces[p.code]?.[0];
  const order = [
    ...new Set([
      ...(flow?.steps.map((step) => step[0]) ?? []),
      ...p.specJson.archLayers.map((_, i) => i),
    ]),
  ];
  return (
    <div className="relative">
      <div className="preview relative">
        {order.map((i) => {
          const l = p.specJson.archLayers[i];
          return (
            <div
              key={l.layer}
              className="mini"
              style={
                {
                  "--tone": "var(--chart-" + ((i % 6) + 1) + ")",
                } as React.CSSProperties
              }
            >
              <strong>{l.layer.split(" (")[0]}</strong>
              <span>{l.components[0]}</span>
            </div>
          );
        })}
      </div>
      {flow && (
        <div className="row border-y px-4 py-2 text-[13px]">
          <b className="brand">{flow.name}</b>
          {flow.steps
            .filter((step, i) => i === 0 || step[0] !== flow.steps[i - 1][0])
            .map(([l, c], i) => (
              <span className="inline-flex items-center gap-1" key={i}>
                {i > 0 && <ArrowRight size={13} />}
                {p.specJson.archLayers[l].components[c]}
              </span>
            ))}
        </div>
      )}
      {peek && (
        <div className="peek">
          <strong>业务流程</strong>
          <div className="row mt-2">
            {p.specJson.businessFlow.map((step, i) => (
              <span className="row" key={i}>
                {i > 0 && <ArrowRight size={14} />}
                {step}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
export function Bar({ pct }: { pct: number }) {
  return (
    <div
      className="bar"
      role="progressbar"
      aria-label="任务进度"
      aria-valuenow={pct}
    >
      <i style={{ width: pct + "%" }} />
    </div>
  );
}
