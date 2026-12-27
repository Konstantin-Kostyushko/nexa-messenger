import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { createApp } from '../apps/api/dist/app.js';

test('services retain writes and API readiness tracks PostgreSQL availability', async () => {
  const project = 'nexa-test-' + randomUUID();
  const env = {
    ...process.env,
    POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    POSTGRES_PORT: '0',
    REDIS_PORT: '0',
  };
  function compose(...args) {
    return execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args],
      { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
  }
  const sql = (query) => compose('exec', '-T', 'postgres', 'psql', '-U', 'nexa', '-Atc', query);
  const redis = (...args) => compose('exec', '-T', 'redis', 'redis-cli', '--raw', ...args);
  const start = () => compose('up', '-d', '--wait', '--wait-timeout', '90');

  try {
    start();
    sql('CREATE TABLE probe (id integer); INSERT INTO probe VALUES (42)');
    assert.equal(redis('SET', 'probe', '42'), 'OK');
    compose('down');
    start();
    assert.equal(sql('SELECT id FROM probe'), '42');
    assert.equal(redis('GET', 'probe'), '42');
    const address = compose('port', 'postgres', '5432');
    const app = await createApp(`postgresql://nexa:${env.POSTGRES_PASSWORD}@${address}/nexa`);
    try {
      await app.listen(0, '127.0.0.1');
      const base = (await app.getUrl()) + '/api/v1/health/';
      const probe = (name) => fetch(base + name, { signal: AbortSignal.timeout(5000) });
      assert.equal((await probe('ready')).status, 200);
      compose('pause', 'postgres');
      try {
        const failed = await probe('ready');
        assert.equal(failed.status, 503);
        const { requestId, ...body } = await failed.json();
        assert.ok(requestId);
        assert.deepEqual(body, { code: 'DATABASE_UNAVAILABLE', message: 'Database unavailable' });
        assert.equal((await probe('live')).status, 200);
      } finally {
        compose('unpause', 'postgres');
      }
      assert.equal((await probe('ready')).status, 200);
    } finally {
      await app.close();
    }
  } finally {
    compose('down', '--volumes');
  }
});
