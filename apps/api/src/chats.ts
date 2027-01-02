import { Body, Controller, Get, Inject, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { Pool } from 'pg';
import { z } from 'zod';
import { current, fail } from './auth';

const historyQuery = z.strictObject({
  before: z.string().regex(/^[1-9]\d{0,18}$/)
    .refine(value => value.length < 19 || value <= '9223372036854775807').optional(),
  limit: z.string().regex(/^(?:[1-9]\d?|100)$/).transform(Number).default(50),
});

const direct = z.strictObject({ userId: z.uuid().toLowerCase() });
const visible = `SELECT c.id, c.type, c."lastSeq", u.id AS "userId",
    u."usernameNormalized" AS username, u."displayName"
  FROM "Membership" m JOIN "Chat" c ON c.id = m."chatId"
  JOIN "Membership" peer ON peer."chatId" = c.id AND peer."userId" <> m."userId"
  JOIN "User" u ON u.id = peer."userId"
  WHERE m."userId" = $1 AND m."leftSeq" IS NULL AND peer."leftSeq" IS NULL
    AND c.type = 'direct'`;

@Controller()
export class ChatsController {
  constructor(@Inject(Pool) private readonly db: Pool) {}

  @Get('users')
  async search(@Req() req: Request, @Query('q') query: unknown) {
    const { userId } = await current(this.db, req);
    const prefix = z.string().regex(/^[a-z0-9_]{3,32}$/i).safeParse(query);
    if (!prefix.success) fail(400, 'INVALID_PREFIX');
    const result = await this.db.query(
      `SELECT id, "usernameNormalized" AS username, "displayName" FROM "User"
       WHERE id <> $1 AND starts_with("usernameNormalized", $2)
       ORDER BY "usernameNormalized" LIMIT 20`, [userId, prefix.data.toLowerCase()],
    );
    return { items: result.rows, nextCursor: null };
  }

  @Post('chats')
  async create(@Req() req: Request, @Body() body: unknown) {
    const { userId } = await current(this.db, req);
    const input = direct.safeParse(body);
    if (!input.success || input.data.userId === userId) fail(400, 'INVALID_PEER');
    const pair = [userId, input.data.userId].sort();
    // A single atomic statement returns the winning ID even after a concurrent insert.
    const result = await this.db.query(
      `WITH conversation AS (
         INSERT INTO "Chat" (type, "directPairKey")
         SELECT 'direct', $1 FROM "User" WHERE id = $2
         ON CONFLICT ("directPairKey") DO UPDATE SET "directPairKey" = EXCLUDED."directPairKey"
         RETURNING id, type, "lastSeq"
       ), members AS (
         INSERT INTO "Membership" ("chatId", "userId")
         SELECT id, unnest($3::uuid[]) FROM conversation
         ON CONFLICT ("chatId", "userId") WHERE "leftSeq" IS NULL DO NOTHING
       )
       SELECT * FROM conversation`, [pair.join(':'), input.data.userId, pair],
    );
    return result.rows[0] ?? fail(404, 'USER_NOT_FOUND');
  }

  @Get('chats')
  async list(@Req() req: Request) {
    const { userId } = await current(this.db, req);
    const result = await this.db.query(visible + ' ORDER BY c.id', [userId]);
    return { items: result.rows, nextCursor: null };
  }

  @Get('chats/:id')
  async detail(@Req() req: Request, @Param('id') id: string) {
    const { userId } = await current(this.db, req);
    if (!z.uuid().safeParse(id).success) fail(400, 'INVALID_ID');
    const result = await this.db.query(visible + ' AND c.id = $2', [userId, id]);
    return result.rows[0] ?? fail(404, 'CHAT_NOT_FOUND');
  }

  @Get('chats/:id/messages')
  async history(@Req() req: Request, @Param('id') id: string, @Query() query: unknown) {
    const { userId } = await current(this.db, req);
    const input = historyQuery.safeParse(query);
    if (!z.uuid().safeParse(id).success || !input.success) fail(400, 'INVALID_HISTORY_QUERY');
    const { before, limit } = input.data;

    // Keep an empty authorized page distinct from missing membership in one snapshot.
    const result = await this.db.query<{ item: { seq: string } | null }>(
      `SELECT to_jsonb(page) AS item
       FROM "Membership" member
       LEFT JOIN LATERAL (
         SELECT m.id, m."chatId", m.seq::text AS seq, m."senderId", m.text,
                m."createdAt", m."editedAt", m.version
         FROM "Message" m
         WHERE m."chatId" = member."chatId" AND m.seq >= member."joinedSeq"
           AND m.seq <= COALESCE($3::bigint - 1, 9223372036854775807)
           AND m."deletedAt" IS NULL
         ORDER BY m.seq DESC LIMIT $4
       ) page ON true
       WHERE member."chatId" = $1 AND member."userId" = $2 AND member."leftSeq" IS NULL
       ORDER BY page.seq::bigint DESC`, [id, userId, before, limit + 1],
    );
    if (!result.rowCount) fail(404, 'CHAT_NOT_FOUND');
    const items = result.rows.flatMap(row => row.item ? [row.item] : []);
    const hasMore = items.length > limit;
    if (hasMore) items.pop();
    return { items: items.reverse(), nextCursor: hasMore ? items[0]?.seq : null };
  }
}
