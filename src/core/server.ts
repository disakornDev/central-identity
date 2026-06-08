import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { env } from '../shared/env.js';
import { onError } from '../shared/errors.js';
import { authMiddleware, type AuthVars } from '../shared/auth.js';
import { login, appsForClaims } from './auth.service.js';

const app = new Hono<{ Variables: AuthVars }>();

app.use('*', cors({ origin: env.PORTAL_ORIGIN, allowHeaders: ['Content-Type', 'Authorization'] }));
app.onError(onError);

app.get('/health', (c) => c.json({ ok: true, service: 'core' }));

const loginBody = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

// login ครั้งเดียวที่นี่ → ได้ token ใช้ได้ทุก project
app.post('/auth/login', async (c) => {
  const { username, password } = loginBody.parse(await c.req.json());
  const { token, claims } = await login(username, password);
  return c.json({ token, user: { username: claims.username, name: claims.name }, scope: claims.scope });
});

// claim ปัจจุบัน (portal เอาไปโชว์ว่า token มีอะไรบ้าง)
app.get('/me', authMiddleware, (c) => c.json(c.get('auth')));

// apps ที่ user เข้าได้ — derive จาก permission
app.get('/apps', authMiddleware, (c) => c.json({ apps: appsForClaims(c.get('auth')) }));

serve({ fetch: app.fetch, port: env.CORE_PORT }, (info) => {
  console.log(`[core] auth + RBAC listening on http://localhost:${info.port}`);
});
