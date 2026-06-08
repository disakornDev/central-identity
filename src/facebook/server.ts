import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { fbPosts } from '../db/schema.js';
import { env } from '../shared/env.js';
import { onError, badRequest, forbidden, notFound } from '../shared/errors.js';
import { authMiddleware, type AuthVars } from '../shared/auth.js';
import { requirePermission } from '../shared/permission.js';
import { scopeWhere, isInScope } from '../shared/scope.js';

const app = new Hono<{ Variables: AuthVars }>();

app.use('*', cors({ origin: env.PORTAL_ORIGIN, allowHeaders: ['Content-Type', 'Authorization'] }));
app.onError(onError);

app.get('/health', (c) => c.json({ ok: true, service: 'facebook' }));

// ทุก route ที่เหลือต้องมี token ที่ core ออก (project นี้ไม่มี login ของตัวเอง)
app.use('*', authMiddleware);

// อ่าน posts — ชั้น 1: ต้องมี facebook.post:read | ชั้น 2: scope filter ตามฝ่าย
app.get('/posts', requirePermission('facebook.post:read'), async (c) => {
  const { scope, username } = c.get('auth');
  const where = scopeWhere(scope, username, { departmentId: fbPosts.departmentId, ownerUsername: fbPosts.ownerUsername });
  const rows = where ? await db.select().from(fbPosts).where(where) : await db.select().from(fbPosts);
  return c.json({ scope, count: rows.length, posts: rows });
});

const createBody = z.object({ title: z.string().min(1), body: z.string().default('') });

// สร้าง post — department ผูกกับฝ่ายของ user (จาก scope) เพื่อไม่ให้สร้างข้ามฝ่าย
app.post('/posts', requirePermission('facebook.post:create'), async (c) => {
  const { scope, username } = c.get('auth');
  const input = createBody.parse(await c.req.json());
  const departmentId = scope.orgUnitId;
  if (!departmentId) throw badRequest('user นี้ไม่ผูกกับฝ่ายใด สร้าง post ไม่ได้');
  const [row] = await db
    .insert(fbPosts)
    .values({ title: input.title, body: input.body, departmentId, ownerUsername: username })
    .returning();
  return c.json({ post: row }, 201);
});

// อนุมัติ post — ต้องมี facebook.post:approve + record ต้องอยู่ในขอบเขตของ user
app.post('/posts/:id/approve', requirePermission('facebook.post:approve'), async (c) => {
  const { scope, username } = c.get('auth');
  const id = c.req.param('id');
  const [post] = await db.select().from(fbPosts).where(eq(fbPosts.id, id));
  if (!post) throw notFound('ไม่พบ post');
  if (!isInScope(scope, username, post)) throw forbidden('post นี้อยู่นอกขอบเขตข้อมูลของคุณ');
  const [row] = await db.update(fbPosts).set({ status: 'approved' }).where(eq(fbPosts.id, id)).returning();
  return c.json({ post: row });
});

serve({ fetch: app.fetch, port: env.FACEBOOK_PORT }, (info) => {
  console.log(`[facebook] listening on http://localhost:${info.port}`);
});
