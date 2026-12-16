import { cookies } from "next/headers";
import { db } from "@/db";
import { sessions, users, roles, auditLogs } from "@/db/schema";
import { eq, and, gt } from "drizzle-orm";
import { generateToken, sha256 } from "./crypto";
import type { AuthUser } from "./types";

export const SESSION_COOKIE_NAME = "ai_nexus_session";
const SESSION_TTL_DAYS = 14;

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!rawToken) return null;

    const tokenHash = sha256(rawToken);
    const now = new Date();

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        username: users.username,
        displayName: users.displayName,
        avatarColor: users.avatarColor,
        bio: users.bio,
        targetRole: users.targetRole,
        dailyGoalMinutes: users.dailyGoalMinutes,
        roleCode: roles.code,
        roleName: roles.name,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .innerJoin(roles, eq(users.roleId, roles.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now), eq(users.isActive, true)))
      .limit(1);

    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function createSession(userId: number): Promise<string> {
  const rawToken = generateToken(32);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return rawToken;
}

export async function destroySession(): Promise<void> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (rawToken) {
      await db.delete(sessions).where(eq(sessions.tokenHash, sha256(rawToken)));
    }
    cookieStore.delete(SESSION_COOKIE_NAME);
  } catch {
    // ignore cleanup failures
  }
}

export function isAdminOrEditor(user: AuthUser | null): boolean {
  return Boolean(user && (user.roleCode === "admin" || user.roleCode === "editor"));
}

export async function recordAudit(
  userId: number | null,
  action: string,
  resourceType: string,
  resourceId: string | number = "",
  detailJson: Record<string, unknown> = {}
) {
  try {
    await db.insert(auditLogs).values({
      userId,
      action,
      resourceType,
      resourceId: String(resourceId),
      detailJson,
    });
  } catch {
    // non-fatal audit failure
  }
}

/**
 * Returns the logged-in user, or falls back to the seeded demo account only when
 * explicitly requested for read-only public dashboard preview.
 */
export async function getActiveOrDemoUser(allowDemoFallback = false): Promise<{ user: AuthUser | null; isDemoPreview: boolean }> {
  const current = await getCurrentUser();
  if (current) return { user: current, isDemoPreview: false };
  if (!allowDemoFallback) return { user: null, isDemoPreview: false };

  const demoRows = await db
    .select({
      id: users.id,
      email: users.email,
      username: users.username,
      displayName: users.displayName,
      avatarColor: users.avatarColor,
      bio: users.bio,
      targetRole: users.targetRole,
      dailyGoalMinutes: users.dailyGoalMinutes,
      roleCode: roles.code,
      roleName: roles.name,
    })
    .from(users)
    .innerJoin(roles, eq(users.roleId, roles.id))
    .where(eq(users.email, "demo@ainexus.dev"))
    .limit(1);

  return { user: demoRows[0] ?? null, isDemoPreview: Boolean(demoRows[0]) };
}
