import { and, eq, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Scope } from './auth.js';

interface ScopeColumns {
  departmentId: PgColumn;
  ownerUsername: PgColumn;
}

// ชั้นที่ 2: data scope — แปลง scope ของ user เป็นเงื่อนไข WHERE อัตโนมัติ
// เรียกก่อน query ทุกครั้ง: db.select().from(t).where(scopeWhere(scope, username, cols))
//   ALL  → ไม่ filter (undefined)
//   UNIT → department = ฝ่ายของ user (orgUnitId ใน assignment)
//   SELF → owner = user เท่านั้น
// คืน undefined = ไม่มีเงื่อนไข (เห็นทั้งหมด); ใช้คู่กับ where() ของ drizzle ได้เลย
export function scopeWhere(scope: Scope, username: string, cols: ScopeColumns): SQL | undefined {
  switch (scope.level) {
    case 'ALL':
      return undefined;
    case 'UNIT':
      // ถ้าไม่มี orgUnitId กำกับ ถือว่าไม่เห็นอะไรเลย (ปลอดภัยไว้ก่อน)
      if (!scope.orgUnitId) return eq(cols.departmentId, '__none__');
      return eq(cols.departmentId, scope.orgUnitId);
    case 'SELF':
      return eq(cols.ownerUsername, username);
  }
}

// ตรวจว่า record ที่กำลังจะแก้/อนุมัติ อยู่ในขอบเขตของ user ไหม (สำหรับ write/approve)
export function isInScope(
  scope: Scope,
  username: string,
  record: { departmentId: string; ownerUsername: string },
): boolean {
  if (scope.level === 'ALL') return true;
  if (scope.level === 'UNIT') return !!scope.orgUnitId && record.departmentId === scope.orgUnitId;
  return record.ownerUsername === username;
}

export { and };
