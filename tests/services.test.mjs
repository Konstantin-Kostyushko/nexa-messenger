import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';

test('local services retain writes across container replacement', () => {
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
  } finally {
    compose('down', '--volumes');
  }
});
