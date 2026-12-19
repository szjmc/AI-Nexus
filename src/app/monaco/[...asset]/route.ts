import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

export const runtime = "nodejs";

const MONACO_PACKAGE_ROOT = resolve(process.cwd(), "node_modules/monaco-editor/min");
const CONTENT_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export async function GET(
  _request: Request,
  context: { params: Promise<{ asset: string[] }> },
) {
  const { asset } = await context.params;
  if (!asset.length || asset.some((part) => part === "." || part === "..")) {
    return new Response("Not found", { status: 404 });
  }

  const filePath = resolve(MONACO_PACKAGE_ROOT, ...asset);
  if (!filePath.startsWith(`${MONACO_PACKAGE_ROOT}${sep}`)) {
    return new Response("Not found", { status: 404 });
  }

  const contentType = CONTENT_TYPES[extname(filePath).toLowerCase()];
  if (!contentType) return new Response("Unsupported asset type", { status: 415 });

  try {
    const file = await readFile(filePath);
    return new Response(file, {
      headers: {
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        "Content-Type": contentType,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return new Response("Not found", { status: 404 });
    }
    throw error;
  }
}
