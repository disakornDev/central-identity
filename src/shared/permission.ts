import type { MiddlewareHandler } from 'hono';
import type { AuthVars } from './auth.js';
import { forbidden } from './errors.js';

// ชั้นที่ 1: functional check — user มี permission key นี้ไหม
// ใช้ก่อนเข้า handler: app.get('/posts', requirePermission('facebook.post:read'), handler)
export function requirePermission(key: string): MiddlewareHandler<{ Variables: AuthVars }> {
  return async (c, next) => {
    const { perms } = c.get('auth');
    if (!perms.includes(key)) {
      throw forbidden(`ต้องมีสิทธิ์ "${key}"`);
    }
    await next();
  };
}
