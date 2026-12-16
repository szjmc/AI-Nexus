import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditLogs, users, roles, knowledgeNodes, knowledgeChunks } from "@/db/schema";
import { desc, eq, sql } from "drizzle-orm";
import { getCurrentUser, isAdminOrEditor } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!isAdminOrEditor(user)) {
      return NextResponse.json({ error: "需要管理员或编辑权限" }, { status: 403 });
    }

    const [logs, userList, nodeStats, chunkCount] = await Promise.all([
      db
        .select({ log: auditLogs, actorName: users.displayName, actorEmail: users.email })
        .from(auditLogs)
        .leftJoin(users, eq(auditLogs.userId, users.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(50),
      db
        .select({ id: users.id, email: users.email, username: users.username, displayName: users.displayName, roleCode: roles.code, roleName: roles.name, createdAt: users.createdAt })
        .from(users)
        .innerJoin(roles, eq(users.roleId, roles.id))
        .orderBy(desc(users.createdAt))
        .limit(50),
      db
        .select({ status: knowledgeNodes.status, count: sql<number>`count(*)::int` })
        .from(knowledgeNodes)
        .groupBy(knowledgeNodes.status),
      db.select({ count: sql<number>`count(*)::int` }).from(knowledgeChunks),
    ]);

    return NextResponse.json({
      logs: logs.map((x) => ({ ...x.log, actorName: x.actorName, actorEmail: x.actorEmail })),
      users: userList,
      nodeStats,
      chunkCount: chunkCount[0]?.count ?? 0,
    });
  } catch (err) {
    console.error("[GET /api/admin/audit]", err);
    return NextResponse.json({ error: "加载审计日志失败" }, { status: 500 });
  }
}
