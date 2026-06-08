import type { MiddlewareHandler } from 'hono';
import { SignJWT, jwtVerify } from 'jose';
import { env } from './env.js';
import { unauthorized } from './errors.js';

export type ScopeLevel = 'SELF' | 'UNIT' | 'ALL';

export interface Scope {
  level: ScopeLevel;
  orgUnitId: string | null;
  orgUnitName: string | null;
}

// claim ที่อยู่ใน token — core ใส่ให้, ทุก project อ่านได้
export interface TokenClaims {
  sub: string; // user id
  username: string;
  name: string;
  roles: string[];
  perms: string[]; // permission keys เช่น 'facebook.post:read'
  scope: Scope;
}

// context ที่ middleware เซ็ตไว้ให้ handler ใช้
export type AuthVars = { auth: TokenClaims };

const secret = new TextEncoder().encode(env.JWT_SECRET);

export async function signToken(claims: TokenClaims): Promise<string> {
  return new SignJWT({ ...claims })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setIssuer('mbax-core')
    .setExpirationTime(env.TOKEN_TTL)
    .sign(secret);
}

export async function verifyToken(token: string): Promise<TokenClaims> {
  const { payload } = await jwtVerify(token, secret, { issuer: 'mbax-core' });
  return payload as unknown as TokenClaims;
}

// middleware: ตรวจ Bearer token แล้ว set c.get('auth')
// ทุก project ใช้ตัวนี้ตัวเดียวกัน — enforce ที่ project ไม่ยิงถาม core
export const authMiddleware: MiddlewareHandler<{ Variables: AuthVars }> = async (c, next) => {
  const header = c.req.header('Authorization');
  if (!header?.startsWith('Bearer ')) throw unauthorized('ไม่พบ Bearer token');
  try {
    const claims = await verifyToken(header.slice('Bearer '.length));
    c.set('auth', claims);
  } catch {
    throw unauthorized('token ไม่ถูกต้องหรือหมดอายุ');
  }
  await next();
};
