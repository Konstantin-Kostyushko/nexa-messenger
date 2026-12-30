import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export async function checkMessages(service, sql) {
  const chatId = sql('SELECT id FROM "Chat"');
  const sender = sql('SELECT "userId" FROM "Membership" LIMIT 1');
  const input = { chatId, clientMessageId: randomUUID(), text: 'Hello' };
  const send = changes => service.send(sender, { ...input, ...changes });
  await assert.rejects(service.send(randomUUID(), input), { status: 404 });
  for (const text of ['  ', 'a'.repeat(4001)]) {
    await assert.rejects(send({ text }), { status: 400 });
  }
  const [first, retry] = await Promise.all([send(), send()]);
  assert.deepEqual(first, retry);
  assert.equal(first.seq, '1');
  await assert.rejects(send({ text: 'Changed' }), { status: 409 });
  for (const table of ['Message', 'ChatEvent', 'Outbox']) {
    assert.equal(sql(`SELECT count(*) FROM "${table}"`), '1');
  }
  assert.equal(sql(`SELECT o.topic FROM "Outbox" o JOIN "ChatEvent" e ON e.id=o."eventId"
    JOIN "Message" m ON m.id=e."entityId" AND m.seq=e.seq AND m."chatId"=e."chatId"
    WHERE o."publishedAt" IS NULL`), 'message.created');
  sql('ALTER TABLE "Outbox" ADD CONSTRAINT force_failure CHECK (false) NOT VALID');
  await assert.rejects(send({ clientMessageId: randomUUID() }), { code: '23514' });
  sql('ALTER TABLE "Outbox" DROP CONSTRAINT force_failure');
  assert.equal(sql('SELECT "lastSeq" FROM "Chat"'), '1');
  const next = await Promise.all([send({ clientMessageId: randomUUID() }),
    send({ clientMessageId: randomUUID() })]);
  assert.deepEqual(next.map(message => message.seq).sort(), ['2', '3']);
}
