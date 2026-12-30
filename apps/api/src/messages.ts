import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { z } from 'zod';
import { fail } from './auth';

const send = z.strictObject({
  chatId: z.uuid().toLowerCase(),
  clientMessageId: z.uuid().toLowerCase(),
  text: z.string().refine(value =>
    !!value.trim() && !value.includes('\0') && Array.from(value).length <= 4000),
});

type Message = z.infer<typeof send> & {
  id: string;
  senderId: string;
  seq: string;
  createdAt: Date;
};

@Injectable()
export class MessageService {
  constructor(@Inject(Pool) private readonly db: Pool) {}

  async send(senderId: string, payload: unknown): Promise<Message> {
    const input = send.safeParse(payload);
    if (!input.success) fail(400, 'INVALID_MESSAGE');
    const { chatId, clientMessageId, text } = input.data;
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      const chat = await client.query(
        'SELECT id FROM "Chat" WHERE id=$1 AND "archivedAt" IS NULL FOR UPDATE', [chatId],
      );
      const member = await client.query(
        `SELECT id FROM "Membership" WHERE "chatId"=$1 AND "userId"=$2
         AND "leftSeq" IS NULL FOR SHARE`, [chatId, senderId],
      );
      if (!chat.rowCount || !member.rowCount) fail(404, 'CHAT_NOT_FOUND');

      // Advance the counter only if this request wins the sender-wide key.
      const inserted = await client.query<Message>(
        `INSERT INTO "Message" ("chatId", seq, "senderId", "clientMessageId", text)
         SELECT id, "lastSeq"+1, $2, $3, $4 FROM "Chat" WHERE id=$1
         ON CONFLICT ("senderId", "clientMessageId") DO NOTHING RETURNING *`,
        [chatId, senderId, clientMessageId, text],
      );
      const message = inserted.rows[0];
      if (!message) {
        const previous = await client.query<Message>(
          'SELECT * FROM "Message" WHERE "senderId"=$1 AND "clientMessageId"=$2',
          [senderId, clientMessageId],
        );
        const original = previous.rows[0];
        if (!original || original.chatId !== chatId || original.text !== text) {
          fail(409, 'MESSAGE_ID_CONFLICT');
        }
        await client.query('COMMIT');
        return original;
      }

      await client.query('UPDATE "Chat" SET "lastSeq"=$2 WHERE id=$1', [chatId, message.seq]);
      await client.query(
        `WITH event AS (
           INSERT INTO "ChatEvent" ("chatId", seq, type, "entityId")
           VALUES ($1, $2, 'message.created', $3) RETURNING id, type
         )
         INSERT INTO "Outbox" ("eventId", topic) SELECT id, type FROM event`,
        [chatId, message.seq, message.id],
      );
      await client.query('COMMIT');
      return message;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
}
