import {
  Body, Controller, Delete, Get, HttpCode, HttpException, Inject, Param, Patch, Post, Req, Res,
} from '@nestjs/common';
import { Algorithm, hash, verify } from '@node-rs/argon2';
import { parse } from 'cookie';
import type { Request, Response } from 'express';
import { Redis } from 'ioredis';
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { Pool } from 'pg';
import { z } from 'zod';

const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).email(),
  password: z.string().min(12).max(128).refine(value => !value.includes('\0')),
});
const registration = credentials.extend({
  username: z.string().regex(/^[A-Za-z0-9_]{3,32}$/),
});
const cookieName = '__Host-nexa';
const cookieOptions = { httpOnly: true, secure: true, sameSite: 'lax', path: '/' } as const;
const randomToken = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const csrf = (token: string) => createHmac('sha256', token).update('nexa-csrf').digest('hex');
const dummyHash = hash(randomToken(), { algorithm: Algorithm.Argon2id });

export function fail(status: number, code: string): never {
  throw new HttpException({ code, message: code, requestId: randomUUID() }, status);
}

function tokenOf(req: Request) {
  const token = parse(req.headers.cookie ?? '')[cookieName];
  return token && /^[\w-]{43}$/.test(token) ? token : undefined;
}

export function checkOrigin(req: Request, origin: string) {
  if (req.headers.origin && req.headers.origin !== origin) fail(403, 'INVALID_ORIGIN');
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return;
  if (req.headers.origin !== origin) fail(403, 'INVALID_ORIGIN');
  const token = tokenOf(req);
  const proof = req.get('x-csrf-token') ?? '';
  if (!token || !/^[a-f0-9]{64}$/.test(proof) ||
      !timingSafeEqual(Buffer.from(proof), Buffer.from(csrf(token)))) fail(403, 'INVALID_CSRF');
}

type User = { id: string; username: string; displayName: string };
const active = '"tokenHash" = $1 AND "revokedAt" IS NULL AND "expiresAt" > now()';

export async function current(db: Pool, req: Request) {
  const token = tokenOf(req);
  if (!token) fail(401, 'UNAUTHENTICATED');
  const result = await db.query<{ id: string; userId: string }>(
    `SELECT id, "userId" FROM "Session" WHERE ${active}`, [digest(token)],
  );
  return result.rows[0] ?? fail(401, 'UNAUTHENTICATED');
}
@Controller()
export class AuthController {
  constructor(@Inject(Pool) private db: Pool, @Inject(Redis) private redis: Redis) {}

  @Get('auth/csrf')
  challenge(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const current = tokenOf(req);
    const token = current ?? randomToken();
    if (!current) res.cookie(cookieName, token, { ...cookieOptions, maxAge: 600_000 });
    return { csrfToken: csrf(token) };
  }

  private issue(user: User, token: string, res: Response) {
    res.cookie(cookieName, token, { ...cookieOptions, maxAge: 30 * 86400_000 });
    return { user: { id: user.id, username: user.username, displayName: user.displayName }, csrfToken: csrf(token) };
  }

  private async signIn(user: User, req: Request, res: Response) {
    const token = randomToken();
    await this.db.query(
      `INSERT INTO "Session" ("userId", "tokenHash", device, "expiresAt")
       VALUES ($1, $2, $3, now() + interval '720 hours')`,
      [user.id, digest(token), (req.get('user-agent') || 'Unknown').slice(0, 256)],
    );
    return this.issue(user, token, res);
  }

  @Post('auth/register')
  async register(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const input = registration.safeParse(body);
    if (!input.success) fail(400, 'INVALID_INPUT');
    const { email, username, password } = input.data;
    const token = randomToken();
    const result = await this.db.query<User>(
      `WITH created AS (INSERT INTO "User" ("emailNormalized", "usernameNormalized", "displayName", "passwordHash")
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING
       RETURNING id, "usernameNormalized" AS username, "displayName"),
       issued AS (INSERT INTO "Session" ("userId", "tokenHash", device, "expiresAt")
         SELECT id, $5, $6, now() + interval '720 hours' FROM created)
       SELECT * FROM created`,
      [email, username.toLowerCase(), username, await hash(password, { algorithm: Algorithm.Argon2id }),
       digest(token), (req.get('user-agent') || 'Unknown').slice(0, 256)],
    );
    if (!result.rowCount) fail(409, 'IDENTITY_TAKEN');
    return this.issue(result.rows[0], token, res);
  }

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const input = credentials.safeParse(body);
    if (!input.success) fail(400, 'INVALID_INPUT');
    const { email, password } = input.data;
    const attempts = await this.redis.eval(
      "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],60) end; return n",
      1, 'login:' + digest(JSON.stringify([req.ip, email])),
    ).catch(() => fail(503, 'LIMITER_UNAVAILABLE'));
    if (Number(attempts) > 5) fail(429, 'RATE_LIMITED');
    const { rows } = await this.db.query<User & { passwordHash: string }>(
      'SELECT id, "usernameNormalized" AS username, "displayName", "passwordHash" FROM "User" WHERE "emailNormalized"=$1',
      [email],
    );
    const valid = await verify(rows[0]?.passwordHash ?? await dummyHash, password);
    if (!valid || !rows[0]) fail(401, 'INVALID_CREDENTIALS');
    return this.signIn(rows[0], req, res);
  }

  @Get('me')
  async profile(@Req() req: Request) {
    const { userId } = await current(this.db, req);
    const result = await this.db.query(
      'SELECT id, "usernameNormalized" AS username, "displayName", "emailNormalized" AS email FROM "User" WHERE id=$1',
      [userId],
    );
    return result.rows[0] ?? fail(401, 'UNAUTHENTICATED');
  }

  @Patch('me')
  async rename(@Req() req: Request, @Body() body: unknown) {
    const { userId } = await current(this.db, req);
    const input = z.strictObject({ displayName: z.string().trim().min(1).max(80) }).safeParse(body);
    if (!input.success) fail(400, 'INVALID_INPUT');
    const result = await this.db.query(
      'UPDATE "User" SET "displayName"=$1 WHERE id=$2 RETURNING "displayName"',
      [input.data.displayName, userId],
    );
    return result.rows[0] ?? fail(401, 'UNAUTHENTICATED');
  }

  @Get('sessions')
  async sessions(@Req() req: Request) {
    const session = await current(this.db, req);
    const { rows } = await this.db.query(
      `SELECT id, device, "expiresAt", id = $2 AS current FROM "Session"
       WHERE "userId" = $1 AND "revokedAt" IS NULL AND "expiresAt" > now() ORDER BY "expiresAt" DESC`,
      [session.userId, session.id],
    );
    return { items: rows, nextCursor: null };
  }

  @Delete('sessions/:id')
  @HttpCode(204)
  async revoke(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await current(this.db, req);
    if (!z.uuid().safeParse(id).success) fail(400, 'INVALID_INPUT');
    const result = await this.db.query(
      `UPDATE "Session" SET "revokedAt" = now()
       WHERE id=$1 AND "userId"=$2 AND "revokedAt" IS NULL AND "expiresAt" > now()`,
      [id, session.userId],
    );
    if (!result.rowCount) fail(404, 'SESSION_NOT_FOUND');
    if (id.toLowerCase() === session.id) res.clearCookie(cookieName, cookieOptions);
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const session = await current(this.db, req);
    await this.db.query('UPDATE "Session" SET "revokedAt"=now() WHERE id=$1', [session.id]);
    res.clearCookie(cookieName, cookieOptions);
  }
}
