import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { codeExecutionRecords } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    const records = user
      ? await db.select().from(codeExecutionRecords).where(eq(codeExecutionRecords.userId, user.id)).orderBy(desc(codeExecutionRecords.createdAt)).limit(20)
      : [];
    return NextResponse.json({ records });
  } catch (err) {
    console.error("[GET /api/code/executions]", err);
    return NextResponse.json({ error: "加载执行记录失败" }, { status: 500 });
  }
}

const logSchema = z.object({
  templateId: z.number().int().positive().optional(),
  language: z.enum(["python", "sql", "json", "yaml"]),
  code: z.string().max(40000),
  stdout: z.string().max(20000).default(""),
  stderr: z.string().max(20000).default(""),
  status: z.enum(["success", "error", "blocked"]).default("success"),
  engine: z.string().max(60).default("pyodide_wasm"),
  passedTests: z.number().int().min(0).default(0),
  totalTests: z.number().int().min(0).default(0),
  durationMs: z.number().int().min(0).default(0),
});

/**
 * Only logs results produced by the isolated client-side sandbox (Pyodide WASM / parser).
 * User code is NEVER executed on the Next.js server process.
 */
export async function POST(req: Request) {
  try {
    const parsed = logSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "参数无效" }, { status: 400 });
    const user = await getCurrentUser();
    const [created] = await db
      .insert(codeExecutionRecords)
      .values({
        userId: user?.id ?? null,
        templateId: parsed.data.templateId ?? null,
        language: parsed.data.language,
        code: parsed.data.code,
        stdout: parsed.data.stdout,
        stderr: parsed.data.stderr,
        status: parsed.data.status,
        engine: parsed.data.engine,
        passedTests: parsed.data.passedTests,
        totalTests: parsed.data.totalTests,
        durationMs: parsed.data.durationMs,
      })
      .returning();
    return NextResponse.json({ record: created }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/code/executions]", err);
    return NextResponse.json({ error: "记录保存失败" }, { status: 500 });
  }
}
