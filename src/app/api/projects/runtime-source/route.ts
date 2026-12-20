import { readFile } from "node:fs/promises";
import path from "node:path";
// Only publish the same TS modules sent to the local Worker. Never serve Agent config.
const modules = [
  "core",
  "registry",
  "demo",
  "demo.worker",
  "real",
  "storage",
  "files",
  "sql",
  "search",
  "rag",
  "talent",
  "ops",
  "commerce",
  "tuning",
  "gateway",
];
export async function GET(req: Request) {
  const name = new URL(req.url).searchParams.get("file") ?? "";
  if (!modules.includes(name)) return new Response("未知模块", { status: 404 });
  try {
    const text = await readFile(
      path.join(process.cwd(), "src/runtime", name + ".ts"),
      "utf8",
    );
    return new Response(text, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response("找不到源文件", { status: 404 });
  }
}
