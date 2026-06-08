import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { db } from '../db/client.js';
import { ttVideos } from '../db/schema.js';
import { env } from '../shared/env.js';
import { onError, badRequest } from '../shared/errors.js';
import { authMiddleware, type AuthVars } from '../shared/auth.js';
import { requirePermission } from '../shared/permission.js';
import { scopeWhere } from '../shared/scope.js';

const app = new Hono<{ Variables: AuthVars }>();

app.use('*', cors({ origin: env.PORTAL_ORIGIN, allowHeaders: ['Content-Type', 'Authorization'] }));
app.onError(onError);

app.get('/health', (c) => c.json({ ok: true, service: 'tiktok' }));

app.use('*', authMiddleware);

app.get('/videos', requirePermission('tiktok.video:read'), async (c) => {
  const { scope, username } = c.get('auth');
  const where = scopeWhere(scope, username, { departmentId: ttVideos.departmentId, ownerUsername: ttVideos.ownerUsername });
  const rows = where ? await db.select().from(ttVideos).where(where) : await db.select().from(ttVideos);
  return c.json({ scope, count: rows.length, videos: rows });
});

const createBody = z.object({ title: z.string().min(1) });

app.post('/videos', requirePermission('tiktok.video:create'), async (c) => {
  const { scope, username } = c.get('auth');
  const input = createBody.parse(await c.req.json());
  const departmentId = scope.orgUnitId;
  if (!departmentId) throw badRequest('user นี้ไม่ผูกกับฝ่ายใด สร้าง video ไม่ได้');
  const [row] = await db
    .insert(ttVideos)
    .values({ title: input.title, departmentId, ownerUsername: username })
    .returning();
  return c.json({ video: row }, 201);
});

serve({ fetch: app.fetch, port: env.TIKTOK_PORT }, (info) => {
  console.log(`[tiktok] listening on http://localhost:${info.port}`);
});
