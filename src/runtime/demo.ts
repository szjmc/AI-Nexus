import { enqueue, finish, vault, type Pending, type Stored } from "./storage";
import {
  checkSize,
  validateCommand,
  type Adapter,
  type Code,
  type Command,
  type RequestOptions,
  type Snapshot,
} from "./core";

export type Work = { code: Code; prev?: Snapshot; command?: Command };
export type Reply = { chunk: string } | { value: Snapshot } | { error: string };
export class Demo implements Adapter {
  private worker?: Worker;
  private active = false;
  constructor(
    private owner: string,
    private create = () =>
      new Worker(new URL("./demo.worker.ts", import.meta.url), {
        type: "module",
      }),
  ) {}
  private key(code: Code) {
    return "demo:1:" + this.owner + ":" + code;
  }
  async health(signal: AbortSignal) {
    await vault("version");
    signal.throwIfAborted();
    return {
      name: "Demo · 浏览器",
      capabilities: [
        "IndexedDB",
        "Web Worker",
        "SQLite WASM",
        "BM25",
        "本地向量",
        "抽取式回答",
      ],
    };
  }
  stop() {
    this.worker?.terminate();
    this.worker = undefined;
  }
  private compute(
    job: Work,
    { signal, onChunk }: RequestOptions,
  ): Promise<Snapshot> {
    signal.throwIfAborted();
    if (this.active) throw Error("本地执行器正忙");
    const w = (this.worker ??= this.create());
    this.active = true;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", cancel);
        this.active = false;
      };
      const fail = (error: Error) => {
        this.stop();
        cleanup();
        reject(error);
      };
      const cancel = () => fail(new DOMException("已取消", "AbortError"));
      signal.addEventListener("abort", cancel, { once: true });
      const timer = setTimeout(
        () => fail(Error("本地任务超过 60 秒，已终止")),
        60000,
      );
      w.onmessage = ({ data }: MessageEvent<Reply>) => {
        if ("chunk" in data) {
          onChunk(data.chunk);
          return;
        }
        cleanup();
        if ("error" in data) reject(Error(data.error));
        else resolve(data.value);
      };
      w.onerror = (e) =>
        fail(Error(e.message || "运行资源加载失败，请联网加载项目后重试"));
      w.postMessage(job);
    });
  }
  async pending(code: Code) {
    return (await vault<Stored>(this.key(code)))?.pending;
  }
  async discard(code: Code, id: string) {
    await finish(this.key(code), id);
  }
  async read(code: Code, signal: AbortSignal) {
    const key = this.key(code),
      stored = await vault<Stored>(key);
    const value = await this.compute(
      { code, prev: stored?.snapshot },
      { signal, onChunk: () => {} },
    );
    if (!stored?.snapshot)
      await vault<Stored>(key, (old) => old ?? { snapshot: value });
    return value;
  }
  async execute(
    code: Code,
    version: number,
    command: Command,
    opts: RequestOptions,
  ) {
    validateCommand(command);
    const task = { id: crypto.randomUUID(), at: Date.now(), version, command };
    await enqueue(this.key(code), task);
    return this.resume(code, task, opts);
  }
  async resume(code: Code, task: Pending, opts: RequestOptions) {
    const key = this.key(code);
    try {
      const prev = (await vault<Stored>(key))?.snapshot;
      if ((prev?.version ?? 0) !== task.version) throw Error("原数据已变更");
      const next = await this.compute(
        { code, prev, command: task.command },
        opts,
      );
      opts.signal.throwIfAborted();
      checkSize(next);
      await finish(key, task.id, next);
      return next;
    } catch (e) {
      await finish(key, task.id).catch(() => {});
      throw e;
    }
  }
}
