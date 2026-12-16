import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { users, roles } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { verifyPassword } from "@/lib/crypto";
import { createSession, recordAudit } from "@/lib/auth";

const loginSchema = z.object({
  identifier: z.string().min(1, "请输入邮箱或用户名"),
  password: z.string().min(1, "请输入密码"),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "参数错误" }, { status: 400 });
    }
    const idf = parsed.data.identifier.trim().toLowerCase();

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        displayName: users.displayName,
        passwordHash: users.passwordHash,
        avatarColor: users.avatarColor,
        bio: users.bio,
        targetRole: users.targetRole,
        dailyGoalMinutes: users.dailyGoalMinutes,
        isActive: users.isActive,
        roleCode: roles.code,
        roleName: roles.name,
      })
      .from(users)
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(or(eq(users.email, idf), eq(users.username, parsed.data.identifier.trim())))
      .limit(1);

    const user = rows[0];
    if (!user || !user.isActive || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return NextResponse.json({ error: "账号或密码错误" }, { status: 401 });
    }

    await createSession(user.id);
    await recordAudit(user.id, "auth:login", "user", user.id, { email: user.email });

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
        avatarColor: user.avatarColor,
        bio: user.bio,
        targetRole: user.targetRole,
        dailyGoalMinutes: user.dailyGoalMinutes,
        roleCode: user.roleCode,
        roleName: user.roleName,
      },
    });
  } catch (err) {
    console.error("[auth/login]", err);
    return NextResponse.json({ error: "登录失败" }, { status: 500 });
  }
}
