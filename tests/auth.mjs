import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

export async function checkAuth(base, origin) {
  async function session(response, status) {
    assert.equal(response.status, status);
    const cookie = response.headers.get('set-cookie');
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax', 'Path=/']) assert.ok(cookie.includes(flag));
    const data = await response.json();
    assert.ok(!JSON.stringify(data).includes('Hash'));
    return { cookie: cookie.split(';')[0], 'x-csrf-token': data.csrfToken };
  }
  const request = (path, headers, body, method = 'POST') => fetch(base + path, {
    method, headers: { origin, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const guest = await session(await fetch(base + 'auth/csrf'), 200);
  const credentials = { email: 'Test@Example.test', password: randomBytes(24).toString('hex') };
  const signup = { ...credentials, username: 'Tester' };
  const first = await session(await request('auth/register', guest, signup), 201);
  assert.ok(first.cookie !== guest.cookie);
  assert.equal((await request('auth/register', guest, signup)).status, 409);
  const login = { ...credentials, email: credentials.email.toLowerCase() };
  const invalid = { ...login, password: randomBytes(20).toString('hex') };
  for (const body of [invalid, { ...invalid, email: 'unknown@example.test' }]) {
    const response = await request('auth/login', guest, body);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, 'INVALID_CREDENTIALS');
  }
  const second = await session(await request('auth/login', guest, login), 200);
  const list = headers => request('sessions', headers, undefined, 'GET');
  const { items } = await (await list(first)).json();
  assert.equal(items.length, 2);
  assert.ok(items.every(item => !('tokenHash' in item)));
  const target = 'sessions/' + items.find(item => !item.current).id;
  const other = await session(await request('auth/register', guest,
    { ...signup, email: 'other@example.test', username: 'Other' }), 201);
  const get = (path, headers) => request(path, headers, undefined, 'GET');
  const me = async headers => (await (await get('me', headers)).json()).id;
  const a = await me(first);
  const b = await me(other);
  const found = await (await get('users?q=OTH', first)).json();
  assert.equal(found.items[0].id, b);
  assert.ok(!('email' in found.items[0]));
  const create = (headers, userId) => request('chats', headers, { userId });
  assert.equal((await create(first, a.toUpperCase())).status, 400);
  assert.equal((await create(first, '00000000-0000-4000-8000-000000000001')).status, 404);
  assert.equal((await create(guest, b)).status, 401);
  const responses = await Promise.all([create(first, b.toUpperCase()), create(other, a)]);
  for (const response of responses) assert.equal(response.status, 201);
  const chat = await responses[0].json();
  assert.equal((await responses[1].json()).id, chat.id);
  assert.equal((await (await create(first, b)).json()).id, chat.id);
  for (const [headers, peer] of [[first, b], [other, a]]) {
    const { items } = await (await get('chats', headers)).json();
    assert.equal(items.length, 1);
    assert.equal(items[0].userId, peer);
    assert.equal((await get('chats/' + chat.id, headers)).status, 200);
  }
  const outsider = await session(await request('auth/register', guest,
    { ...signup, email: 'third@example.test', username: 'Third' }), 201);
  assert.equal((await get('chats/' + chat.id, outsider)).status, 404);
  assert.deepEqual((await (await get('chats', outsider)).json()).items, []);
  const revoke = headers => request(target, headers, undefined, 'DELETE');
  assert.equal((await revoke(other)).status, 404);
  assert.equal((await revoke({ cookie: first.cookie })).status, 403);
  assert.equal((await revoke({ ...first, origin: 'https://other.invalid' })).status, 403);
  assert.equal((await revoke({ ...first, 'x-csrf-token': guest['x-csrf-token'] })).status, 403);
  assert.equal((await list(second)).status, 200);
  assert.equal((await revoke(first)).status, 204);
  assert.equal((await list(second)).status, 401);
  assert.equal((await list(first)).status, 200);
  assert.equal((await request('auth/logout', first)).status, 204);
  assert.equal((await list(first)).status, 401);
  for (let i = 0; i < 3; i++) assert.equal((await request('auth/login', guest, invalid)).status, 401);
  assert.equal((await request('auth/login', guest, login)).status, 429);
  return { get, other, outsider, guest, chat };
}
