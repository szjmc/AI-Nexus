import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import {
  knowledgeNodes,
  knowledgeDomains,
  knowledgeTopics,
  knowledgeRelations,
  knowledgeSources,
  knowledgeVersions,
  knowledgeChunks,
  masteryRecords,
  bookmarks,
  notes,
  users,
} from "@/db/schema";
import { eq, or, desc, and, sql } from "drizzle-orm";
import { getActiveOrDemoUser, getCurrentUser, isAdminOrEditor, recordAudit } from "@/lib/auth";
import { computeTextEmbedding } from "@/lib/search-utils";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const rows = await db
      .select({
        node: knowledgeNodes,
        domain: knowledgeDomains,
        topic: knowledgeTopics,
      })
      .from(knowledgeNodes)
      .innerJoin(knowledgeDomains, eq(knowledgeNodes.domainId, knowledgeDomains.id))
      .innerJoin(knowledgeTopics, eq(knowledgeNodes.topicId, knowledgeTopics.id))
      .where(eq(knowledgeNodes.slug, slug))
      .limit(1);

    if (!rows[0]) {
      return NextResponse.json({ error: "知识点不存在" }, { status: 404 });
    }
    const { node, domain, topic } = rows[0];
    const authUser = await getCurrentUser();
    if (node.status !== "published" && !isAdminOrEditor(authUser)) {
      return NextResponse.json({ error: "该知识点尚未发布" }, { status: 404 });
    }

    // Increment view count asynchronously (non-blocking)
    await db
      .update(knowledgeNodes)
      .set({ viewCount: sql`${knowledgeNodes.viewCount} + 1` })
      .where(eq(knowledgeNodes.id, node.id));

    const { user: viewUser, isDemoPreview } = await getActiveOrDemoUser(true);

    const [rels, sources, versions, allNodesLite, mastery, bookmark, nodeNotes] = await Promise.all([
      db
        .select()
        .from(knowledgeRelations)
        .where(or(eq(knowledgeRelations.sourceNodeId, node.id), eq(knowledgeRelations.targetNodeId, node.id))),
      db.select().from(knowledgeSources).where(eq(knowledgeSources.nodeId, node.id)),
      db
        .select({
          id: knowledgeVersions.id,
          versionNumber: knowledgeVersions.versionNumber,
          changeSummary: knowledgeVersions.changeSummary,
          title: knowledgeVersions.title,
          summary: knowledgeVersions.summary,
          techVersion: knowledgeVersions.techVersion,
          status: knowledgeVersions.status,
          createdAt: knowledgeVersions.createdAt,
          editorName: users.displayName,
        })
        .from(knowledgeVersions)
        .leftJoin(users, eq(knowledgeVersions.editorId, users.id))
        .where(eq(knowledgeVersions.nodeId, node.id))
        .orderBy(desc(knowledgeVersions.versionNumber)),
      db
        .select({ id: knowledgeNodes.id, slug: knowledgeNodes.slug, title: knowledgeNodes.title, difficulty: knowledgeNodes.difficulty })
        .from(knowledgeNodes),
      viewUser
        ? db
            .select()
            .from(masteryRecords)
            .where(and(eq(masteryRecords.userId, viewUser.id), eq(masteryRecords.nodeId, node.id)))
            .limit(1)
        : Promise.resolve([]),
      viewUser
        ? db
            .select()
            .from(bookmarks)
            .where(and(eq(bookmarks.userId, viewUser.id), eq(bookmarks.targetType, "node"), eq(bookmarks.targetId, node.slug)))
            .limit(1)
        : Promise.resolve([]),
      viewUser
        ? db
            .select()
            .from(notes)
            .where(and(eq(notes.userId, viewUser.id), eq(notes.nodeId, node.id)))
            .orderBy(desc(notes.updatedAt))
        : Promise.resolve([]),
    ]);

    const liteMap = new Map(allNodesLite.map((x) => [x.id, x]));
    const relations = rels
      .map((r) => {
        const isOutgoing = r.sourceNodeId === node.id;
        const other = liteMap.get(isOutgoing ? r.targetNodeId : r.sourceNodeId);
        if (!other) return null;
        return {
          id: r.id,
          direction: isOutgoing ? "outgoing" : "incoming",
          relationType: r.relationType,
          description: r.description,
          node: other,
        };
      })
      .filter(Boolean);

    return NextResponse.json({
      node: { ...node, viewCount: node.viewCount + 1 },
      domain,
      topic,
      relations,
      sources,
      versions,
      mastery: mastery[0] ?? null,
      isBookmarked: bookmark.length > 0,
      notes: nodeNotes,
      isDemoPreview,
    });
  } catch (err) {
    console.error("[GET /api/knowledge/[slug]]", err);
    return NextResponse.json({ error: "加载详情失败" }, { status: 500 });
  }
}

const patchNodeSchema = z.object({
  title: z.string().min(2).max(120).optional(),
  enTitle: z.string().max(120).optional(),
  summary: z.string().min(5).max(800).optional(),
  difficulty: z.enum(["beginner", "intermediate", "advanced", "expert"]).optional(),
  estimatedMinutes: z.number().int().min(5).max(300).optional(),
  status: z.enum(["draft", "review", "published", "archived"]).optional(),
  isOutdated: z.boolean().optional(),
  techVersion: z.string().max(60).optional(),
  isCore: z.boolean().optional(),
  tags: z.array(z.string()).optional(),
  markdownBody: z.string().optional(),
  contentJson: z.record(z.string(), z.unknown()).optional(),
  changeSummary: z.string().max(200).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!isAdminOrEditor(user)) {
      return NextResponse.json({ error: "需要管理员或编辑权限" }, { status: 403 });
    }
    const { slug } = await context.params;
    const existing = (await db.select().from(knowledgeNodes).where(eq(knowledgeNodes.slug, slug)).limit(1))[0];
    if (!existing) return NextResponse.json({ error: "知识点不存在" }, { status: 404 });

    const body = await req.json();
    const parsed = patchNodeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    }
    const d = parsed.data;
    const nextVersion = existing.currentVersion + 1;

    const mergedContent = d.contentJson ? (d.contentJson as unknown as typeof existing.contentJson) : existing.contentJson;
    const [updated] = await db
      .update(knowledgeNodes)
      .set({
        title: d.title ?? existing.title,
        enTitle: d.enTitle ?? existing.enTitle,
        summary: d.summary ?? existing.summary,
        difficulty: d.difficulty ?? existing.difficulty,
        estimatedMinutes: d.estimatedMinutes ?? existing.estimatedMinutes,
        status: d.status ?? existing.status,
        isOutdated: d.isOutdated ?? existing.isOutdated,
        techVersion: d.techVersion ?? existing.techVersion,
        isCore: d.isCore ?? existing.isCore,
        tags: d.tags ?? existing.tags,
        markdownBody: d.markdownBody ?? existing.markdownBody,
        contentJson: mergedContent,
        currentVersion: nextVersion,
        updatedAt: new Date(),
      })
      .where(eq(knowledgeNodes.id, existing.id))
      .returning();

    await db.insert(knowledgeVersions).values({
      nodeId: updated.id,
      versionNumber: nextVersion,
      changeSummary: d.changeSummary || `更新知识点内容 (v${nextVersion})`,
      title: updated.title,
      summary: updated.summary,
      contentJson: updated.contentJson,
      markdownBody: updated.markdownBody,
      techVersion: updated.techVersion,
      status: updated.status,
      editorId: user!.id,
    });

    // Incremental re-index RAG chunks
    await db.delete(knowledgeChunks).where(eq(knowledgeChunks.nodeId, updated.id));
    await db.insert(knowledgeChunks).values({
      nodeId: updated.id,
      chunkIndex: 0,
      sectionTitle: "更新后索引",
      content: `${updated.title} (${updated.enTitle})。${updated.summary} ${updated.contentJson?.basics?.what || ""} ${updated.markdownBody.slice(0, 600)}`,
      tokenCount: Math.ceil(updated.summary.length * 1.1),
      keywords: updated.tags,
      embeddingJson: computeTextEmbedding(`${updated.title} ${updated.enTitle} ${updated.summary}`, 48, "nexus-kb-v1"),
    });

    await recordAudit(user!.id, "knowledge:update", "knowledge_node", slug, { version: nextVersion, status: updated.status });
    return NextResponse.json({ node: updated });
  } catch (err) {
    console.error("[PATCH /api/knowledge/[slug]]", err);
    return NextResponse.json({ error: "更新失败" }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const user = await getCurrentUser();
    if (!user || user.roleCode !== "admin") {
      return NextResponse.json({ error: "仅管理员可删除知识点" }, { status: 403 });
    }
    const { slug } = await context.params;
    const deleted = await db.delete(knowledgeNodes).where(eq(knowledgeNodes.slug, slug)).returning({ id: knowledgeNodes.id, title: knowledgeNodes.title });
    if (!deleted[0]) return NextResponse.json({ error: "知识点不存在" }, { status: 404 });
    await recordAudit(user.id, "knowledge:delete", "knowledge_node", slug, { title: deleted[0].title });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[DELETE /api/knowledge/[slug]]", err);
    return NextResponse.json({ error: "删除失败" }, { status: 500 });
  }
}
