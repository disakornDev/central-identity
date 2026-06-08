import bcrypt from 'bcryptjs';
import { db } from './client.js';
import {
  orgUnits,
  users,
  permissions,
  roles,
  rolePermissions,
  userRoleAssignments,
  fbPosts,
  ttVideos,
} from './schema.js';

async function seed(): Promise<void> {
  // ล้างของเดิม (ลำดับตาม foreign key)
  await db.delete(fbPosts);
  await db.delete(ttVideos);
  await db.delete(userRoleAssignments);
  await db.delete(rolePermissions);
  await db.delete(users);
  await db.delete(roles);
  await db.delete(permissions);
  await db.delete(orgUnits);

  // org units (tree ตื้น: HQ → Sales, Marketing)
  const [hq] = await db.insert(orgUnits).values({ name: 'HQ', type: 'branch' }).returning();
  const [sales] = await db.insert(orgUnits).values({ name: 'Sales', type: 'department', parentId: hq!.id }).returning();
  const [mkt] = await db.insert(orgUnits).values({ name: 'Marketing', type: 'department', parentId: hq!.id }).returning();

  const hash = bcrypt.hashSync('password123', 10);
  const [admin] = await db
    .insert(users)
    .values({ username: 'admin', name: 'Adisorn (Admin)', passwordHash: hash, orgUnitId: hq!.id })
    .returning();
  const [mgr] = await db
    .insert(users)
    .values({ username: 'manager_sales', name: 'Somsak (Sales Manager)', passwordHash: hash, orgUnitId: sales!.id })
    .returning();
  const [editor] = await db
    .insert(users)
    .values({ username: 'editor_mkt', name: 'Nadia (Marketing Editor)', passwordHash: hash, orgUnitId: mkt!.id })
    .returning();

  // permissions (namespace ต่อ project) — dev define ตรงนี้
  const permRows = await db
    .insert(permissions)
    .values([
      { key: 'facebook.post:read', module: 'facebook', resource: 'post', action: 'read' },
      { key: 'facebook.post:create', module: 'facebook', resource: 'post', action: 'create' },
      { key: 'facebook.post:approve', module: 'facebook', resource: 'post', action: 'approve' },
      { key: 'tiktok.video:read', module: 'tiktok', resource: 'video', action: 'read' },
      { key: 'tiktok.video:create', module: 'tiktok', resource: 'video', action: 'create' },
    ])
    .returning();
  const perm = Object.fromEntries(permRows.map((p) => [p.key, p.id]));

  // roles (project-scoped, ไม่ผูกฝ่าย) — admin จัดการ
  const roleRows = await db
    .insert(roles)
    .values([
      { name: 'facebook.Admin', module: 'facebook' },
      { name: 'facebook.Manager', module: 'facebook' },
      { name: 'tiktok.Admin', module: 'tiktok' },
      { name: 'tiktok.Editor', module: 'tiktok' },
    ])
    .returning();
  const role = Object.fromEntries(roleRows.map((r) => [r.name, r.id]));

  await db.insert(rolePermissions).values([
    { roleId: role['facebook.Admin']!, permissionId: perm['facebook.post:read']! },
    { roleId: role['facebook.Admin']!, permissionId: perm['facebook.post:create']! },
    { roleId: role['facebook.Admin']!, permissionId: perm['facebook.post:approve']! },
    { roleId: role['facebook.Manager']!, permissionId: perm['facebook.post:read']! },
    { roleId: role['facebook.Manager']!, permissionId: perm['facebook.post:create']! },
    { roleId: role['tiktok.Admin']!, permissionId: perm['tiktok.video:read']! },
    { roleId: role['tiktok.Admin']!, permissionId: perm['tiktok.video:create']! },
    { roleId: role['tiktok.Editor']!, permissionId: perm['tiktok.video:read']! },
    { roleId: role['tiktok.Editor']!, permissionId: perm['tiktok.video:create']! },
  ]);

  // assignments: scope ผูกตรงนี้ (ไม่ใช่ที่ role)
  await db.insert(userRoleAssignments).values([
    { userId: admin!.id, roleId: role['facebook.Admin']!, scopeLevel: 'ALL', orgUnitId: null },
    { userId: admin!.id, roleId: role['tiktok.Admin']!, scopeLevel: 'ALL', orgUnitId: null },
    { userId: mgr!.id, roleId: role['facebook.Manager']!, scopeLevel: 'UNIT', orgUnitId: sales!.id },
    { userId: editor!.id, roleId: role['tiktok.Editor']!, scopeLevel: 'UNIT', orgUnitId: mkt!.id },
  ]);

  // demo data ติด department เพื่อให้เห็น scope filter ทำงาน
  await db.insert(fbPosts).values([
    { title: 'Sales Q2 launch', departmentId: sales!.id, ownerUsername: 'manager_sales', status: 'draft' },
    { title: 'Sales promo', departmentId: sales!.id, ownerUsername: 'manager_sales', status: 'approved' },
    { title: 'MKT campaign', departmentId: mkt!.id, ownerUsername: 'editor_mkt', status: 'draft' },
    { title: 'Brand refresh', departmentId: mkt!.id, ownerUsername: 'admin', status: 'draft' },
  ]);
  await db.insert(ttVideos).values([
    { title: 'Sales reel', departmentId: sales!.id, ownerUsername: 'manager_sales', views: 1200 },
    { title: 'MKT trend video', departmentId: mkt!.id, ownerUsername: 'editor_mkt', views: 5400 },
    { title: 'Launch teaser', departmentId: mkt!.id, ownerUsername: 'admin', views: 800 },
  ]);

  console.log('Seed done. demo users (password = "password123"):');
  console.log('  admin          → both apps, scope ALL, อนุมัติได้');
  console.log('  manager_sales  → facebook only, scope UNIT (Sales), อนุมัติไม่ได้');
  console.log('  editor_mkt     → tiktok only, scope UNIT (Marketing)');
  process.exit(0);
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
