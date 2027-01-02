import assert from 'node:assert/strict';

export async function checkHistory({ get, other, outsider, guest, chat }, sql) {
  const path = 'chats/' + chat.id + '/messages';
  const page = async (suffix = '') => {
    const response = await get(path + suffix, other);
    assert.equal(response.status, 200);
    return response.json();
  };
  assert.equal((await get(path, guest)).status, 401);
  assert.equal((await get(path, outsider)).status, 404);
  for (const query of ['limit=0', 'limit=101', 'before=abc', 'before=-1', 'before=9223372036854775808']) {
    assert.equal((await get(path + '?' + query, other)).status, 400);
  }
  assert.deepEqual(await page('?before=1'), { items: [], nextCursor: null });
  const seed = (start, end) => sql(`INSERT INTO "Message"
    ("chatId", seq, "senderId", "clientMessageId", text)
    SELECT "chatId", n, "senderId", gen_random_uuid(), 'fixture'
    FROM "Message", generate_series(${start}, ${end}) n WHERE seq=1`);
  seed(4, 53);
  const recent = await page();
  assert.equal(recent.items.length, 50);
  assert.equal(recent.nextCursor, '4');
  seed(54, 54);
  const older = await page('?limit=3&before=' + recent.nextCursor);
  assert.equal(older.nextCursor, null);
  assert.deepEqual([...older.items, ...recent.items].map(m => m.seq),
    Array.from({ length: 53 }, (_, i) => String(i + 1)));
  sql('UPDATE "Membership" SET "joinedSeq"=53');
  assert.deepEqual((await page()).items.map(m => m.seq), ['53', '54']);
  sql('UPDATE "Membership" SET "leftSeq"=54');
  assert.equal((await get(path, other)).status, 404);
}
