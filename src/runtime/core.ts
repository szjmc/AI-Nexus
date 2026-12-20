export const codes = [
  "PRJ-01",
  "PRJ-02",
  "PRJ-03",
  "PRJ-04",
  "PRJ-05",
  "PRJ-06",
] as const;
export type Code = (typeof codes)[number];
export function projectCode(value: string): Code {
  if (!codes.includes(value as Code)) throw Error("未知实战项目");
  return value as Code;
}
export interface Command {
  type: string;
  input?: Record<string, unknown>;
}
export type Entry = {
  id: string;
  at: number;
  type: string;
  ms: number;
  notes: string[];
};
export interface Snapshot<S = unknown> {
  version: number;
  code: Code;
  data: S;
  history: Entry[];
  rows?: SqlRow[];
}
export type RequestOptions = {
  signal: AbortSignal;
  onChunk: (text: string) => void;
};
export interface Health {
  name: string;
  capabilities: string[];
  write?: boolean;
}
export const readOnlyMessage =
  "当前令牌只允许查看和导出数据。要执行操作，请改用有写权限的令牌或切回 Demo。";
export interface Adapter {
  health(signal: AbortSignal): Promise<Health>;
  read(code: Code, signal: AbortSignal): Promise<Snapshot>;
  execute(
    code: Code,
    version: number,
    command: Command,
    options: RequestOptions,
  ): Promise<Snapshot>;
}
export type SqlRow = Record<string, string | number | null>;
export type Scores = { scores: Map<number, number>; ms: number };
export type VectorSearch = (
  vectors: number[][],
  queries: number[][],
  top: number,
  signal: AbortSignal,
) => Promise<Scores[]>;
export type Services = {
  vectors?: VectorSearch;
  signal: AbortSignal;
  emit: (text: string) => void;
  log: (message: string) => void;
  query: (
    rows: SqlRow[],
    sql: string,
    params: (string | number)[],
  ) => Promise<SqlRow[]>;
  upstreams?: string[];
  infer?: (
    route: string,
    prompt: string,
    maximum: number,
  ) => Promise<{ text: string; input?: number; output?: number }>;
  generate?: (
    prompt: string,
    onChunk?: (text: string) => void,
  ) => Promise<string>;
  train?: (payload: Record<string, unknown>) => Promise<string>;
};
export type Business<S> = {
  seed: (empty: boolean) => S;
  apply: (
    data: S,
    command: Command,
    services: Services,
  ) => Promise<void> | void;
};
export const limit = 12 * 1024 * 1024;
export function checkSize(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value)).length;
  if (bytes > limit) throw Error("项目数据超出 12 MiB 限额，请精简后重试");
  return bytes;
}
export function validateCommand(value: unknown): asserts value is Command {
  if (
    !value ||
    typeof value !== "object" ||
    !("type" in value) ||
    typeof value.type !== "string" ||
    !/^[$a-z][a-zA-Z0-9._-]{0,48}$/.test(value.type)
  )
    throw Error("无效的业务操作");
  if (
    "input" in value &&
    value.input !== undefined &&
    (!value.input ||
      typeof value.input !== "object" ||
      Array.isArray(value.input))
  )
    throw Error("参数必须是对象");
  checkSize(value);
}
export class Registry {
  private modules = new Map<Code, Business<unknown>>();
  register<S>(code: Code, module: Business<S>) {
    if (this.modules.has(code)) throw Error("项目重复注册");
    this.modules.set(code, module as Business<unknown>);
    return this;
  }
  private get(code: Code) {
    const m = this.modules.get(code);
    if (!m) throw Error("未注册运行模块 · " + code);
    return m;
  }
  initial(code: Code): Snapshot {
    return { code, version: 0, history: [], data: this.get(code).seed(false) };
  }
  async dispatch(
    prev: Snapshot,
    version: number,
    command: Command,
    options: Omit<Services, "log">,
  ): Promise<Snapshot> {
    validateCommand(command);
    if (prev.version !== version)
      throw Error("项目已在其他窗口更新，请重新加载");
    options.signal.throwIfAborted();
    const business = this.get(prev.code),
      start = performance.now(),
      notes: string[] = [];
    const log = (message: string) => {
      if (notes.length < 30) notes.push(message.slice(0, 300));
    };
    const reset = command.type === "$reset" || command.type === "$clear";
    const data = reset
      ? business.seed(command.type === "$clear")
      : structuredClone(prev.data);
    let rows: SqlRow[] | undefined;
    if (command.type === "$dataset") {
      const batch = command.input?.items;
      if (!Array.isArray(batch) || !batch.length || batch.length > 25)
        throw Error("单个数据集需包含 1 至 25 项操作");
      const allowed: Record<Code, string[]> = {
        "PRJ-01": ["upload", "golden", "library"],
        "PRJ-02": ["job", "resume"],
        "PRJ-03": ["manual", "ticket"],
        "PRJ-04": ["import"],
        "PRJ-05": ["dataset"],
        "PRJ-06": ["model"],
      };
      for (const item of batch) {
        validateCommand(item);
        if (
          !allowed[prev.code].includes(item.type) ||
          item.input?.id !== undefined
        )
          throw Error("请使用当前项目的数据集模板，只导入新增记录");
        options.signal.throwIfAborted();
        await business.apply(data, item, {
          query: options.query,
          signal: options.signal,
          emit: () => {},
          log,
        });
        checkSize(data);
      }
      log("导入完成 · " + batch.length + " 项");
    } else if (command.type === "$history") {
      const sql = command.input?.sql;
      if (typeof sql !== "string") throw Error("请输入查询语句");
      rows = await options.query(
        prev.history.map(({ id, at, type, ms }) => ({ id, at, type, ms })),
        sql,
        [],
      );
      log("执行 SQLite 只读查询，返回 " + rows.length + " 行");
    } else if (reset)
      log(command.type === "$clear" ? "业务记录已清空" : "已恢复教学数据");
    else await business.apply(data, command, { ...options, log });
    options.signal.throwIfAborted();
    const entry = {
      id: crypto.randomUUID(),
      type: command.type,
      at: Date.now(),
      ms: Math.round((performance.now() - start) * 100) / 100,
      notes,
    };
    const next = {
      code: prev.code,
      data,
      rows,
      version: version + 1,
      history: [entry, ...(reset ? [] : prev.history)].slice(0, 100),
    };
    checkSize(next);
    return next;
  }
}
export function errorText(e: unknown) {
  if (e instanceof Error && e.name === "ZodError")
    return "输入参数不符合要求，请核对必填项、类型和数值范围";
  return e instanceof Error
    ? e.name === "AbortError"
      ? "已取消"
      : e.message
    : "操作未完成，请检查运行环境";
}
export class Manager {
  private controller?: AbortController;
  constructor(
    readonly adapter: Adapter,
    readonly code: Code,
  ) {}
  cancel() {
    this.controller?.abort();
  }
  async perform(
    command?: Command,
    version = 0,
    onChunk: (text: string) => void = () => {},
  ) {
    if (this.controller) throw Error("请等待当前任务完成");
    this.controller = new AbortController();
    const signal = this.controller.signal;
    try {
      const value = command
        ? await this.adapter.execute(this.code, version, command, {
            signal,
            onChunk,
          })
        : await this.adapter.read(this.code, signal);
      signal.throwIfAborted();
      if (
        value.code !== this.code ||
        !Number.isSafeInteger(value.version) ||
        !Array.isArray(value.history) ||
        !value.data
      )
        throw Error("响应不属于当前项目或协议不匹配");
      return value;
    } finally {
      this.controller = undefined;
    }
  }
}
