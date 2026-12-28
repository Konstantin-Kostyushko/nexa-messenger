/* global test, expect */
const { createApp } = require('../apps/api/dist/app.js');

test('liveness does not depend on a working database', async () => {
  const app = await createApp('postgresql://127.0.0.1:1/nexa');
  try {
    await app.listen(0, '127.0.0.1');
    const base = (await app.getUrl()) + '/api/v1/health/';
    const response = await fetch(base + 'live');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.json()).toEqual({ status: 'ok' });
    expect((await fetch(base + 'ready')).status).toBe(503);
  } finally {
    await app.close();
  }
});
