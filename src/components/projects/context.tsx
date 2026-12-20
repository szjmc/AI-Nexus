import { createContext, useContext } from "react";

import { examples } from "@/lib/project-examples";
import Link from "next/link";
import {
  knowledge,
  plan,
  technology,
  type Detail,
  type Task,
  type Section,
} from "@/lib/project-studio";
export type Selection = {
  feature: string;
  layer: number;
  api: number;
  table: number;
  code: number;
  component: number;
};
type Workspace = Detail &
  Selection & {
    scope: string;
    go: (view: Section, selection?: Partial<Selection>) => void;
    save: (task: Task) => Promise<boolean>;
    view: Section;
  };
export const Studio = createContext<Workspace | null>(null);
export function useStudio() {
  const ctx = useContext(Studio);
  if (!ctx) throw Error("Missing studio");
  return ctx;
}
export function Links() {
  const { project: p, view, go } = useStudio();

  const dest: Partial<Record<Section, string>> = {
    architecture: "浏览架构",
    database: "SQLite 实验",
    api: "Mock 调试",
    code: "打开业务 SQL",
  };
  return (
    <div className="row rule">
      {Object.entries(dest)
        .filter(([key]) => key !== view)
        .map(([key, name]) => (
          <button
            key={key}
            className="action"
            onClick={() =>
              go(key as Section, key === "code" ? { code: 1 } : {})
            }
          >
            {name} ↗
          </button>
        ))}
      {view !== "code" && examples[p.code] && (
        <button className="action" onClick={() => go("code", { code: 4 })}>
          运行核心逻辑 ↗
        </button>
      )}
      <Resources term={plan(p).knowledge} />
    </div>
  );
}
export function Resources({ term }: { term: string }) {
  return (
    <span className="row text-sm">
      <Link className="brand" href={knowledge(term)}>
        知识库 ↗
      </Link>
      <Link className="brand" href={technology(term)}>
        技术选型 ↗
      </Link>
    </span>
  );
}
