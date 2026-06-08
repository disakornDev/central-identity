# [Feature] Prototype: central identity + 2 project backends (facebook, tiktok)

> **Type:** feature
> **Date:** 2026-06-08
> **Status:** Draft (รอการอนุมัติ)

## 1. บริบท [ต้องมี]

โปรเจกต์ใหม่ทั้งหมด (greenfield) ไม่มีโค้ดเดิมให้สำรวจ เป้าหมายคือทำ prototype ที่รันได้จริงตามสถาปัตยกรรมที่ออกแบบไว้ในแชท: ทางเข้าจุดเดียว → `core` service ทำ auth + RBAC + ออก token → project backend แยกกัน (`facebook`, `tiktok`) แค่ validate token แล้ว enforce สิทธิ์ของ namespace ตัวเอง + filter ข้อมูลตามฝ่าย (data scope)

prototype นี้ใช้พิสูจน์ 3 เรื่องที่เป็นหัวใจของ pain เดิม (login หลายที่ / สิทธิ์กระจัดกระจาย): login ครั้งเดียวใช้ได้ทุก project, role/permission รวมศูนย์ที่ core, และ data scope filter ตามฝ่ายทำงานจริง

## 2. เป้าหมาย [ต้องมี]

เห็นแบบนี้ถึงเรียกว่าเสร็จ:

- รัน `npm install && npm run dev` ครั้งเดียวแล้ว 3 service + portal ขึ้นพร้อมกัน (Windows-friendly)
- เปิด portal → login 1 ครั้งที่ `core` → ได้ token → portal โชว์เฉพาะ app ที่ user มีสิทธิ์ (เช่น user A เห็นทั้ง facebook+tiktok, user B เห็นแค่ facebook)
- เข้า facebook/tiktok โดย**ไม่ต้อง login ใหม่** (validate token จาก core)
- เรียก API ที่ไม่มี permission → ตอบ `403` พร้อม error กลางที่ไม่ leak stack/SQL
- data scope ทำงาน: user ที่ scope=`UNIT` เห็นเฉพาะ record ของฝ่ายตัวเอง, scope=`ALL` เห็นทั้งหมด — พิสูจน์ด้วย response จริงจาก 2 user
- ส่ง diagram ของ prototype ตัวจริง (sequence: login → token → validate → scope filter) มาให้ดูคู่กับโค้ด

## 3. การวิเคราะห์ [ต้องมี]

`feature` — user need: ทำต้นแบบให้จับต้อง/รันได้ เพื่อตัดสินใจว่าจะลงทุนกับโครงนี้จริงไหม ก่อนเอาไปทำของจริง

requirement ที่จับต้องได้:
- token เป็น single source ของ identity + permission (ทาง A: shared JWT ที่คุยกันไว้)
- permission namespace ต่อ project: `facebook.*`, `tiktok.*` — แต่ละ backend enforce เฉพาะ prefix ตัวเอง
- role เก็บที่ core, ผูก scope ตอน assign (ไม่ผูกฝ่ายใน role)
- data scope: `SELF | UNIT | ALL` (prototype ตัด `UNIT_AND_CHILDREN` ออกก่อน ให้ tree ตื้น)

constraint ที่รู้: ต้องรันบน Windows ได้ (cross-env, path.join), strict TS เลี่ยง `any`, layered (route → controller → service → data), Zod validate ทุก input, error กลาง, ห้าม hardcode secret (.env)

## 4. แนวทางที่เลือก [ต้องมี]

monorepo เดียว มี shared package สำหรับ auth/permission/scope logic ที่ทุก backend ใช้ร่วม — why: ตรงกับโมเดล "enforce ที่ project แต่ logic เดียวกัน" และทำให้เพิ่ม project ที่ 3 ในอนาคตแค่ copy โครง service

token flow แบบ HS256 shared secret: `core` เซ็น JWT, ทุก backend ถือ secret เดียวกัน verify เอง (ไม่ยิงถาม core ทุก request) claim ที่ใส่: `sub`, `name`, `roles[]`, `scope` (`{ level, orgUnitId }`)

scope enforcement เป็น helper กลาง `applyScope(query, ctx)` ที่แปลง scope claim เป็นเงื่อนไข filter — backend เรียกก่อน query ทุกครั้ง กันลืม filter

```ts
// shared: enforce permission + scope เป็น 2 ชั้นแยกกัน
requirePermission('facebook.post:approve')   // ชั้น functional
const rows = posts.filter(applyScope(ctx))     // ชั้น data scope
```

## 5. มีวิธีที่ง่ายกว่านี้ไหม [ต้องมี]

- **in-memory store แทน PostgreSQL จริง:** เลือกอันนี้สำหรับ prototype — รันได้ทันทีไม่ต้องตั้ง DB, เห็นผลเร็วตามที่อยากลองเลย โครง data layer แยกชัดให้สลับเป็น Postgres ทีหลังได้ (นี่คือทางที่เล็กกว่า/เสี่ยงน้อยกว่า)
- **ไม่ทำ Nginx จริงใน prototype:** ใส่เป็น config ตัวอย่าง + CORS จำกัด origin portal แทน — Nginx เป็นเรื่อง deploy ไม่ใช่เรื่องที่ต้องพิสูจน์ logic
- **ตัด admin UI ออกก่อน:** seed role/permission/user ในโค้ด พอพิสูจน์ concept ถ้าผ่านค่อยทำหน้า admin (ทาง dynamic) ทีหลัง

## 6. ไฟล์ที่กระทบ [ต้องมี]

```
mbax-prototype/
  package.json                      — root, npm run dev (concurrently), workspaces
  .env.example                      — JWT_SECRET, ports
  packages/shared/
    auth.ts                         — sign/verify JWT, AuthContext type
    permission.ts                   — requirePermission guard
    scope.ts                        — applyScope helper (SELF|UNIT|ALL)
    errors.ts                       — AppError + centralized error handler
    zod.ts                          — shared schemas
  packages/core/
    seed.ts                         — users, roles, permissions, orgUnits, assignments
    routes/auth.ts                  — POST /auth/login, GET /me, GET /apps
    services/auth.service.ts        — login + resolve roles/permissions/scope
    server.ts                       — express bootstrap (port 4000)
  packages/facebook/
    routes/posts.ts                 — GET/POST posts + enforce facebook.* + scope
    server.ts                       — (port 4001)
  packages/tiktok/
    routes/videos.ts                — GET/POST videos + enforce tiktok.* + scope
    server.ts                       — (port 4002)
  portal/index.html                 — login + app launcher + ทดสอบเรียก 2 service
  nginx.sample.conf                 — reference สำหรับ production
  README.md                         — วิธีรันบน Windows + อธิบาย demo users
```

## 7. ขั้นตอนการทำงาน [ต้องมี]

- [ ] Step 1: root package.json + workspaces + .env.example + tsconfig (strict)
- [ ] Step 2: `shared` — auth (JWT), permission guard, scope helper, error handler, zod
- [ ] Step 3: `core` — seed data + login/me/apps + sign token
- [ ] Step 4: `facebook` backend — verify token + enforce + scope filter (posts)
- [ ] Step 5: `tiktok` backend — โครงเดียวกัน (videos)
- [ ] Step 6: portal HTML — login, เก็บ token, launcher, ปุ่มทดสอบเรียก 2 service
- [ ] Step 7: README (วิธีรัน Windows + demo users) + nginx.sample.conf
- [ ] Step 8: ส่ง sequence diagram ของ prototype มาให้ดู

## 8. การทดสอบ [ต้องมี]

ทดสอบด้วย scenario จริงผ่าน portal + curl (prototype นี้เน้น manual verify ตาม acceptance ใน section 2 ยังไม่เขียน automated test):

- login user A (admin, scope=ALL) → `/apps` คืน facebook+tiktok → เรียก `GET /posts` เห็นทุกฝ่าย
- login user B (manager, scope=UNIT ฝ่าย Sales, มีแค่ facebook) → `/apps` คืนเฉพาะ facebook → `GET /posts` เห็นเฉพาะ Sales → เรียก tiktok ได้ `403`
- เรียก API ไม่มี token / token ปลอม → `401`
- เรียก action ที่ไม่มี permission (เช่น B กด approve) → `403` ไม่ leak detail
- ขอบเขตที่ **ไม่** ทดสอบใน prototype: performance/concurrent load, Postgres path, Nginx จริง, token refresh/revoke

## 9. ความเสี่ยงและผลกระทบ

- prototype ใช้ in-memory + shared secret → **ห้ามเอา code ตรงนี้ไป production ตรงๆ** README จะระบุชัด
- shared JWT secret ถ้าหลุด = ปลอม token ได้ทุก service → ใน prototype อยู่ใน .env เฉยๆ, production ต้องไป secret manager
- ยังไม่มี token revoke (ทาง A ที่คุยไว้) — เป็น known gap เขียนใน README
- rollback: เป็นโปรเจกต์แยก ไม่กระทบของเดิม ลบโฟลเดอร์ทิ้งได้

## 10. Locked decisions (ยืนยันแล้ว 2026-06-08)

- [x] **PostgreSQL จริง** (ไม่ใช่ in-memory) — data layer ใช้ Drizzle ORM (type-safe + parameterized กัน SQL injection), schema-as-code + seed script
- [x] **Hono** (ไม่ใช่ Express) — รันบน Node ผ่าน `@hono/node-server`
- [x] ชื่อ `facebook` / `tiktok` = demo ล้วนๆ ไม่เกี่ยว integration จริงกับแพลตฟอร์ม
