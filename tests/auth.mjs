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
}
