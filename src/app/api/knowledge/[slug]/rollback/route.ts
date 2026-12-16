import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { knowledgeNodes, knowledgeVersions } from "@/db/schema";
import { eq, and } from "drizzle-orm";
import { getCurrentUser, isAdminOrEditor, recordAudit } from "@/lib/auth";

const schema = z.object({ versionNumber: z.number().int().positive() });

export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!isAdminOrEditor(user)) {
      return NextResponse.json({ error: "需要管理员或编辑权限" }, { status: 403 });
    }
    const { slug } = await context.params;
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: "版本号无效" }, { status: 400 });

    const node = (await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.slug, slug)).limit(1))[0];
    if (!node) return NextResponse.json({ error: "知识点不存在" }, { status: 404 });

    const target = (
      await db
        .select()
        .from(knowledgeVersions)
        .where(and(eq(knowledgeVersions.nodeId, node.id), eq(knowledgeVersions.versionNumber, parsed.data.versionNumber)))
        .limit(1)
    )[0];
    if (!target) return NextResponse.json({ error: "目标历史版本不存在" }, { status: 404 });

    const nextVer = node.currentVersion + 1;
    const [updated] = await db
      .update(knowledgeNodes)
      .set({
        title: target.title,
        summary: target.summary || node.summary,
        contentJson: target.contentJson,
        markdownBody: target.markdownBody,
        techVersion: target.techVersion,
        status: target.status,
        currentVersion: nextVer,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeNodes.id, node.id))
      .returning();

    await db.insert(knowledgeVersions).values({
      nodeId: node.id,
      versionNumber: nextVer,
      changeSummary: `回滚至历史版本 v${target.versionNumber}`,
      title: target.title,
      summary: target.summary,
      contentJson: target.contentJson,
      markdownBody: target.markdownBody,
      techVersion: target.techVersion,
      status: target.status,
      editorId: user!.id,
    });

    await recordAudit(user!.id, "knowledge:rollback", "knowledge_node", slug, { to: target.versionNumber, newVersion: nextVer });
    return NextResponse.json({ node: updated });
  } catch (err) {
    console.error("[rollback]", err);
    return NextResponse.json({ error: "回滚失败" }, { status: 500 });
  }
}
