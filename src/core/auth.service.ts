import bcrypt from 'bcryptjs';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users, orgUnits, roles, rolePermissions, permissions, userRoleAssignments } from '../db/schema.js';
import { signToken, type Scope, type ScopeLevel, type TokenClaims } from '../shared/auth.js';
import { unauthorized } from '../shared/errors.js';

// registry ของ project ที่อยู่ใน portal — ในของจริงเก็บใน DB/config
// module prefix ต้องตรงกับ namespace ของ permission ('facebook.*', 'tiktok.*')
const MODULES: Record<string, { name: string; url: string }> = {
  facebook: { name: 'Facebook', url: 'http://localhost:4001' },
  tiktok: { name: 'TikTok', url: 'http://localhost:4002' },
};

const RANK: Record<ScopeLevel, number> = { SELF: 1, UNIT: 2, ALL: 3 };

export interface LoginResult {
  token: string;
  claims: TokenClaims;
}

export async function login(username: string, password: string): Promise<LoginResult> {
  const [user] = await db
    .select()
    .from(users)
    .where(and(eq(users.username, username), eq(users.isActive, true)));

  // ตอบ error เดียวกันทั้ง user ไม่มี/password ผิด — ไม่บอกว่าตัวไหนผิด
  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    throw unauthorized('username หรือ password ไม่ถูกต้อง');
  }

  // assignments ของ user (role + scope ของแต่ละ assignment)
  const assignments = await db
    .select({
      roleId: userRoleAssignments.roleId,
      roleName: roles.name,
      scopeLevel: userRoleAssignments.scopeLevel,
      orgUnitId: userRoleAssignments.orgUnitId,
    })
    .from(userRoleAssignments)
    .innerJoin(roles, eq(roles.id, userRoleAssignments.roleId))
    .where(eq(userRoleAssignments.userId, user.id));

  const roleIds = [...new Set(assignments.map((a) => a.roleId))];
  const roleNames = [...new Set(assignments.map((a) => a.roleName))];

  // permission ทั้งหมดจาก role ที่ user ได้รับ (union)
  const permRows = roleIds.length
    ? await db
        .select({ key: permissions.key })
        .from(rolePermissions)
        .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
        .where(inArray(rolePermissions.roleId, roleIds))
    : [];
  const perms = [...new Set(permRows.map((p) => p.key))];

  const scope = await resolveScope(assignments, user.orgUnitId);

  const claims: TokenClaims = {
    sub: user.id,
    username: user.username,
    name: user.name,
    roles: roleNames,
    perms,
    scope,
  };

  return { token: await signToken(claims), claims };
}

// effective scope = แกนที่กว้างที่สุดในบรรดา assignment (prototype simplification)
// ของจริงอาจคิดแยกราย module/resource
async function resolveScope(
  assignments: { scopeLevel: ScopeLevel; orgUnitId: string | null }[],
  userOrgUnitId: string | null,
): Promise<Scope> {
  if (assignments.length === 0) {
    return { level: 'SELF', orgUnitId: userOrgUnitId, orgUnitName: null };
  }

  const widest = assignments.reduce((a, b) => (RANK[b.scopeLevel] > RANK[a.scopeLevel] ? b : a));
  const level = widest.scopeLevel;
  const orgUnitId = level === 'UNIT' ? widest.orgUnitId ?? userOrgUnitId : null;

  let orgUnitName: string | null = null;
  if (orgUnitId) {
    const [unit] = await db.select({ name: orgUnits.name }).from(orgUnits).where(eq(orgUnits.id, orgUnitId));
    orgUnitName = unit?.name ?? null;
  }

  return { level, orgUnitId, orgUnitName };
}

// apps ที่ user เข้าได้ = derive จาก permission ที่มี (ไม่ map menu→role ตรงๆ)
export function appsForClaims(claims: TokenClaims): { key: string; name: string; url: string }[] {
  const modules = new Set(claims.perms.map((p) => p.split('.')[0]));
  return [...modules]
    .filter((m): m is keyof typeof MODULES => m in MODULES)
    .map((m) => ({ key: m, name: MODULES[m]!.name, url: MODULES[m]!.url }));
}
