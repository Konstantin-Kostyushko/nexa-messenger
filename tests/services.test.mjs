import { checkHistory } from './history.mjs';
import { MessageService } from '../apps/api/dist/messages.js';
import { checkMessages } from './messages.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';

import { checkAuth } from './auth.mjs';
import { createApp } from '../apps/api/dist/app.js';

test('service persistence, repeatable migrations and seed, session integrity and API readiness', async () => {
  const project = 'nexa-test-' + randomUUID();
  const env = {
    ...process.env,
    POSTGRES_PASSWORD: randomBytes(24).toString('hex'),
    POSTGRES_PORT: '0',
    REDIS_PORT: '0',
  };
  function compose(...args) {
    return execFileSync('docker', ['compose', '-f', 'compose.yaml', '-p', project, ...args],
      { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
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
    sql('DROP TABLE probe');
    const address = compose('port', 'postgres', '5432');
    const database = {
      ...env,
      DATABASE_URL: `postgresql://nexa:${env.POSTGRES_PASSWORD}@${address}/nexa`,
      NODE_ENV: 'test',
      DEMO_PASSWORD: randomBytes(24).toString('hex'),
    };
    const run = (command, settings = database) => execFileSync(process.execPath,
      ['packages/db/run.mjs', command], { env: settings, stdio: ['ignore', 'pipe', 'pipe'] });
    run('migrate');
    run('migrate');
    assert.throws(() => run('seed', { ...database, NODE_ENV: 'production' }), /local development/);
    run('seed');
    const snapshot = () => sql('SELECT id, "passwordHash" FROM "User" ORDER BY id');
    const before = snapshot();
    run('seed');
    assert.ok(before === snapshot(), 'Repeat seed must preserve IDs and hashes');
    assert.equal(sql('SELECT count(*) FROM "User"'), '3');
    assert.equal(sql(`SELECT count(DISTINCT "passwordHash") FROM "User"
      WHERE "passwordHash" LIKE '$argon2id$%'`), '3');
    const user = sql('SELECT id FROM "User" LIMIT 1');
    const session = (id) => sql(`INSERT INTO "Session" ("userId", "tokenHash", device, "expiresAt")
      VALUES ('${id}', 'test-hash', 'test', now() + interval '30 days')`);
    assert.throws(() => session(randomUUID()), /foreign key/);
    session(user);
    assert.throws(() => session(user), /unique constraint/);
    sql(`DELETE FROM "User" WHERE id = '${user}'`);
    assert.equal(sql('SELECT count(*) FROM "Session"'), '0');
    const origin = 'https://nexa.test';
    const app = await createApp(database.DATABASE_URL, 'redis://' + compose('port', 'redis', '6379'), origin);
    try {
      await app.listen(0, '127.0.0.1');
      const context = await checkAuth((await app.getUrl()) + '/api/v1/', origin);
      assert.equal(sql('SELECT count(*) FROM "Chat"'), '1');
      assert.equal(sql('SELECT count(*) FROM "Membership"'), '2');
      await checkMessages(app.get(MessageService), sql);
      await checkHistory(context, sql);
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
