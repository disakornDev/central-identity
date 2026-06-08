import {
  pgTable,
  uuid,
  text,
  boolean,
  integer,
  serial,
  primaryKey,
  timestamp,
} from 'drizzle-orm/pg-core';

// ── core schema: identity + org + RBAC ────────────────────────────────
// ในของจริงตารางพวกนี้จะอยู่ schema "core" ที่ทุก project อ่านร่วมกัน

export const orgUnits = pgTable('org_units', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  type: text('type', { enum: ['department', 'branch'] }).notNull(),
  parentId: uuid('parent_id'),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  username: text('username').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  orgUnitId: uuid('org_unit_id').references(() => orgUnits.id),
  isActive: boolean('is_active').notNull().default(true),
});

// permission = หน่วยย่อยที่สุด, namespace ด้วย module: 'facebook.post:approve'
// dev เป็นคน define (seed) ต่อ project
export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  module: text('module').notNull(),
  resource: text('resource').notNull(),
  action: text('action').notNull(),
  description: text('description'),
});

// role = ถุงรวม permission — ไม่ผูกฝ่าย (admin จัดการ)
export const roles = pgTable('roles', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  module: text('module'),
  description: text('description'),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: integer('permission_id').notNull().references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (t) => ({ pk: primaryKey({ columns: [t.roleId, t.permissionId] }) }),
);

// จุดที่ scope มาผูก: user + role + ขอบเขตข้อมูล (ไม่ใช่ที่ role)
export const userRoleAssignments = pgTable('user_role_assignments', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'cascade' }),
  scopeLevel: text('scope_level', { enum: ['SELF', 'UNIT', 'ALL'] }).notNull(),
  orgUnitId: uuid('org_unit_id').references(() => orgUnits.id),
});

// ── facebook schema (demo) ────────────────────────────────────────────
export const fbPosts = pgTable('fb_posts', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  body: text('body').notNull().default(''),
  departmentId: uuid('department_id').notNull().references(() => orgUnits.id),
  ownerUsername: text('owner_username').notNull(),
  status: text('status', { enum: ['draft', 'approved'] }).notNull().default('draft'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

// ── tiktok schema (demo) ──────────────────────────────────────────────
export const ttVideos = pgTable('tt_videos', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  departmentId: uuid('department_id').notNull().references(() => orgUnits.id),
  ownerUsername: text('owner_username').notNull(),
  views: integer('views').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
