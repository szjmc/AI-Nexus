import { readFile } from "node:fs/promises";
import path from "node:path";

export async function GET() {
  const source = await readFile(
    path.join(
      process.cwd(),
      "node_modules/sql.js/dist/worker.sql-wasm-inline.js",
    ),
  );
  return new Response(new Uint8Array(source), {
    headers: {
      "Content-Type": "text/javascript",
      "Cache-Control": "public,max-age=3600",
    },
  });
}
