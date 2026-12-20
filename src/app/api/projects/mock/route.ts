import { contracts } from "@/lib/project-fixtures";
import { NextResponse } from "next/server";
import { db } from "@/db";
import { projects } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { Spec } from "@/lib/project-studio";

async function reply(req: Request) {
  const respond = (data: unknown, status = 200) =>
    NextResponse.json(
      { mock: true, data },
      { status, headers: { "X-Project-Mode": "mock" } },
    );
  try {
    const url = new URL(req.url);
    const [p] = await db
      .select()
      .from(projects)
      .where(eq(projects.slug, url.searchParams.get("slug") ?? ""))
      .limit(1);
    if (!p) return respond("未知项目", 404);
    const path = url.searchParams.get("path") ?? "";
    const s = p.specJson as unknown as Spec;
    const api = s.apis.find(
      (a) =>
        a.path.split("/").length === path.split("/").length &&
        a.path
          .split("/")
          .every((part, i) =>
            part.startsWith("{")
              ? !!path.split("/")[i]
              : part === path.split("/")[i],
          ),
    );
    if (!api) return respond("路径不匹配，请检查路径参数", 404);
    if (api.method !== req.method) return respond("请求方法不匹配", 405);
    const payload = req.method === "GET" ? null : await req.json();
    if (
      req.method !== "GET" &&
      (payload === null ||
        typeof payload !== "object" ||
        Array.isArray(payload))
    )
      return respond("请求体须为 JSON 对象", 422);
    const contract = contracts[api.path];
    const missing = Object.keys(contract?.[0] ?? {}).filter(
      (k) => !Object.hasOwn(payload ?? {}, k),
    );
    if (missing.length) return respond({ error: "缺少示例字段", missing }, 422);
    return respond({
      operation: api.desc,
      path,
      query: Object.fromEntries(url.searchParams.entries()),
      body: payload,
      authorizationPresent: req.headers.has("authorization"),
      example: contract?.[1] ?? { project: p.code, step: s.businessFlow[0] },
      notice: "固定教学响应，不随输入重新计算，未执行业务或鉴权",
    });
  } catch {
    return respond("请求解析或数据读取失败", 400);
  }
}
export { reply as GET, reply as POST };
