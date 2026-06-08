# MBAX Prototype — central identity + project backends

Prototype พิสูจน์สถาปัตยกรรม "หลาย project หลัง portal เดียว": login ครั้งเดียวที่ `core` → token ใช้ได้ทุก project, role/permission รวมศูนย์, filter ข้อมูลตามฝ่าย (data scope) โดย project (`facebook`, `tiktok`) ยังแยก process กัน

> `facebook` / `tiktok` เป็นชื่อ demo ล้วนๆ ไม่เกี่ยวกับแพลตฟอร์มจริง

## สิ่งที่ prototype นี้พิสูจน์

1. **single login** — login ที่ `core` ครั้งเดียว ได้ JWT ใช้กับทุก service โดยไม่ต้อง login ซ้ำ (แก้ปัญหา "10 ระบบ 10 รหัส")
2. **RBAC รวมศูนย์** — role/permission เก็บที่ `core`, permission namespace ต่อ project (`facebook.*`, `tiktok.*`), แต่ละ backend enforce เฉพาะของตัวเอง
3. **data scope** — `manager_sales` เห็นเฉพาะข้อมูลฝ่าย Sales, `admin` เห็นทั้งหมด — filter อัตโนมัติด้วย helper กลาง

## โครงสร้าง

```
src/
  shared/      auth (JWT), permission guard, scope filter, error handler, env — ใช้ร่วมทุก service
  db/          drizzle schema + client + seed
  core/        :4000  auth + RBAC + ออก token  (POST /auth/login, GET /me, GET /apps)
  facebook/    :4001  validate token + facebook.* + scope (posts)
  tiktok/      :4002  validate token + tiktok.*  + scope (videos)
  portal/      :8080  shell: login + app launcher + service prober
ecosystem.config.cjs  PM2 reference (แต่ละ service = process แยก)
nginx.sample.conf     reference: โดเมนเดียว route ตาม path
```

แต่ละโฟลเดอร์ใน `src/` ที่มี `server.ts` คือ 1 process = 1 PM2 app ตอน deploy

## วิธีรัน

ต้องมี Node.js 20+ และ PostgreSQL

```bash
# 1. ติดตั้ง
npm install

# 2. ตั้งค่า env (คัดลอกแล้วแก้ DATABASE_URL / JWT_SECRET)
cp .env.example .env

# 3. สร้าง database (ครั้งแรกครั้งเดียว)
#    psql -U postgres -c "CREATE DATABASE mbax;"

# 4. สร้าง schema + ใส่ข้อมูล demo
npm run db:reset      # = db:push + db:seed

# 5. รันทุก service พร้อมกัน
npm run dev

# 6. เปิด portal
#    http://localhost:8080
```

รันบน Windows ได้ตรงๆ ทุกคำสั่งเหมือนกัน (`concurrently`, `tsx`, path ใช้ `node:path` ทั้งหมด)

## Demo users

password ทุกคน: `password123`

| username | role | scope | เข้าได้ | หมายเหตุ |
|---|---|---|---|---|
| `admin` | facebook.Admin + tiktok.Admin | ALL | facebook + tiktok | เห็นทุกฝ่าย, อนุมัติ post ได้ |
| `manager_sales` | facebook.Manager | UNIT (Sales) | facebook | เห็นเฉพาะ Sales, อนุมัติไม่ได้ (ไม่มี approve) |
| `editor_mkt` | tiktok.Editor | UNIT (Marketing) | tiktok | เห็นเฉพาะ Marketing |

ลองใน portal: login เป็น `manager_sales` → เห็นแค่ tile facebook → กดดู posts เห็นเฉพาะ Sales → กดปุ่ม "GET tiktok /videos" จะได้ `403`

## เกิดอะไรขึ้นเบื้องหลัง

1. portal POST `/auth/login` ไป `core` → `core` verify password (bcrypt), resolve role→permission + scope, เซ็น JWT ใส่ claim `{ roles, perms, scope }`
2. portal เก็บ token แล้วเรียก service ด้วย `Authorization: Bearer <token>`
3. แต่ละ service verify token เอง (shared secret) — **ไม่ยิงถาม core ทุก request**
4. ชั้น 1 `requirePermission('facebook.post:read')` เช็ค perm ใน token → ไม่มี = 403
5. ชั้น 2 `scopeWhere(...)` แปลง scope เป็น `WHERE department = ...` ก่อน query → กันลืม filter

## map ไป production (Windows Server + Nginx + PM2)

- **Nginx** (`nginx.sample.conf`) — โดเมนเดียว route `/` → portal, `/api/core` → core, `/api/facebook` → facebook ฯลฯ (browser เห็นเป็น app เดียว)
- **PM2** (`ecosystem.config.cjs`) — 4 process แยก restart อิสระ; ตั้ง startup persistence บน Windows ตามคอมเมนต์ในไฟล์
- **PostgreSQL** — prototype ใช้ table รวม schema เดียว; ของจริงแยก schema `core` / `facebook` / `tiktok` (ตาราง `core` ให้ทุก project อ่านร่วมเวลา filter ฝ่าย)
- **เพิ่ม project ใหม่** = copy โครง `src/<name>/server.ts` + seed permission `<name>.*` + เพิ่ม block ใน Nginx + เพิ่ม MODULES ใน `core/auth.service.ts`

## Known gaps — ห้ามเอาไป production ตรงๆ

- **shared JWT secret อยู่ใน `.env`** → production ต้องไป secret manager; ถ้า secret หลุด = ปลอม token ได้ทุก service
- **ไม่มี token refresh / revoke** — token หมดอายุตาม `TOKEN_TTL` เท่านั้น (ถ้าต้อง revoke ทันทีพิจารณา OIDC/Keycloak ตามที่คุยไว้ ทาง B)
- **ไม่มีหน้า admin** — role/permission/user มาจาก seed; ขั้นต่อไปคือทำหน้าจอ admin (dynamic) จริง
- **scope resolution แบบง่าย** — เลือก scope กว้างสุดในบรรดา assignment; ของจริงควรคิดแยกราย module/resource และรองรับ `UNIT_AND_CHILDREN` (ขยาย org tree)
- **bcryptjs** (pure JS) ใช้ใน prototype เพื่อเลี่ยง native build; production ใช้ `bcrypt`/`argon2` native
- ยังไม่มี rate limit / audit log / automated test
