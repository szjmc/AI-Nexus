import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users, roles } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { hashPassword } from "@/lib/crypto";
import { createSession, recordAudit } from "@/lib/auth";

const registerSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址").max(120),
  username: z.string().min(2, "用户名至少 2 位").max(40).regex(/^[a-zA-Z0-9_\u4e00-\u9fa5-]+$/, "用户名仅支持字母、数字、中文、下划线与连字符"),
  displayName: z.string().min(1).max(60).optional(),
  password: z.string().min(6, "密码至少 6 位").max(100),
  targetRole: z.string().max(60).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数校验失败" }, { status: 400 });
    }
    const { email, username, password, displayName, targetRole } = parsed.data;
    const normalizedEmail = email.toLowerCase().trim();

    const exists = await db
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.email, normalizedEmail), eq(users.username, username.trim())))
      .limit(1);

    if (exists.length > 0) {
      return NextResponse.json({ error: "该邮箱或用户名已被注册" }, { status: 409 });
    }

    const learnerRole = await db.select().from(roles).where(eq(roles.code, "learner")).limit(1);
    if (!learnerRole[0]) {
      return NextResponse.json({ error: "系统角色未初始化" }, { status: 500 });
    }

    const [created] = await db
      .insert(users)
      .values({
        email: normalizedEmail,
        username: username.trim(),
        displayName: displayName?.trim() || username.trim(),
        passwordHash: hashPassword(password),
        roleId: learnerRole[0].id,
        targetRole: targetRole || "AI 应用开发工程师",
        avatarColor: "#2563eb",
      })
      .returning({
        id: users.id,
        email: users.email,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        bio: users.bio,
        targetRole: users.targetRole,
        dailyGoalMinutes: users.dailyGoalMinutes,
      });

    await createSession(created.id);
    await recordAudit(created.id, "auth:register", "user", created.id, { email: normalizedEmail });

    return NextResponse.json({
      user: { ...created, roleCode: "learner", roleName: learnerRole[0].name },
    });
  } catch (err) {
    console.error("[auth/register]", err);
    return NextResponse.json({ error: "注册失败，请稍后重试" }, { status: 500 });
  }
}
