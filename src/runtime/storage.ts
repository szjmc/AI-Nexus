import type { Snapshot, Command } from "./core";
export type Pending = {
  id: string;
  at: number;
  version: number;
  command: Command;
};
export type Stored = { snapshot?: Snapshot; pending?: Pending };
let database: Promise<IDBDatabase> | undefined;
function open() {
  return (database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open("nexus-runtime", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("vault");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(Error("IndexedDB 不可用，请允许站点存储"));
    request.onblocked = () => reject(Error("请关闭其他旧项目窗口后重试"));
  }));
}
export async function vault<T>(
  key: string,
  change?: (value: T | undefined) => T,
): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["vault"], change ? "readwrite" : "readonly");
    const store = tx.objectStore("vault");
    const req = store.get(key);
    let result: T | undefined;
    req.onsuccess = () => {
      try {
        result = req.result;
        if (change) {
          result = change(result);
          store.put(result, key);
        }
      } catch (e) {
        tx.abort();
        reject(e);
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () =>
      reject(
        Error(
          tx.error?.name === "QuotaExceededError"
            ? "存储配额不足，请导出数据后清理。"
            : "本地事务已取消，未保存",
        ),
      );
  });
}
export async function enqueue(key: string, task: Pending) {
  await vault<Stored>(key, (old) => {
    if ((old?.snapshot?.version ?? 0) !== task.version)
      throw Error("数据已变动，请重新加载");
    if (old?.pending) throw Error("存在未完成任务，请重新加载后处理");
    return { ...old, pending: task };
  });
}
export async function finish(key: string, id: string, snapshot?: Snapshot) {
  await vault<Stored>(key, (old) => {
    if (!old?.pending || old.pending.id !== id)
      throw Error("任务已在其他窗口终止");
    return { snapshot: snapshot ?? old.snapshot };
  });
}
