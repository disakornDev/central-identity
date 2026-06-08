import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { ZodError } from 'zod';

// error ที่ "ตั้งใจ" ส่งให้ client — มี code + message ที่ปลอดภัย
export class AppError extends Error {
  constructor(
    public readonly status: 400 | 401 | 403 | 404 | 409,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const unauthorized = (msg = 'ต้อง login ก่อน') => new AppError(401, 'UNAUTHORIZED', msg);
export const forbidden = (msg = 'ไม่มีสิทธิ์เข้าถึง') => new AppError(403, 'FORBIDDEN', msg);
export const badRequest = (msg = 'ข้อมูลไม่ถูกต้อง') => new AppError(400, 'BAD_REQUEST', msg);
export const notFound = (msg = 'ไม่พบข้อมูล') => new AppError(404, 'NOT_FOUND', msg);

// error handler กลาง: map error เป็น response ที่ปลอดภัย
// - AppError / ZodError → ตอบ detail ที่ตั้งใจ
// - error อื่น → log ฝั่ง server, ตอบ 500 generic (ไม่ leak stack/SQL)
export function onError(err: Error, c: Context): Response {
  if (err instanceof AppError) {
    return c.json({ error: { code: err.code, message: err.message } }, err.status);
  }
  if (err instanceof ZodError) {
    return c.json(
      { error: { code: 'VALIDATION', message: 'ข้อมูลไม่ผ่าน validation', fields: err.flatten().fieldErrors } },
      400,
    );
  }
  if (err instanceof HTTPException) {
    return c.json({ error: { code: 'HTTP', message: err.message } }, err.status);
  }
  console.error('[unhandled]', err);
  return c.json({ error: { code: 'INTERNAL', message: 'เกิดข้อผิดพลาดภายในระบบ' } }, 500);
}
