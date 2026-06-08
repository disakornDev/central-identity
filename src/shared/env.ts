import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET ต้องยาวพอ (อย่างน้อย 16 ตัว)'),
  TOKEN_TTL: z.string().default('8h'),
  CORE_PORT: z.coerce.number().default(4000),
  FACEBOOK_PORT: z.coerce.number().default(4001),
  TIKTOK_PORT: z.coerce.number().default(4002),
  PORTAL_PORT: z.coerce.number().default(8080),
  PORTAL_ORIGIN: z.string().url().default('http://localhost:8080'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('[env] ค่า environment ไม่ถูกต้อง:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
