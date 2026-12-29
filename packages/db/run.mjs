import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';
import { hash, Algorithm } from '@node-rs/argon2';

const { DATABASE_URL, POSTGRES_PASSWORD, POSTGRES_PORT = '5432', NODE_ENV, DEMO_PASSWORD } = process.env;
if (!DATABASE_URL && !POSTGRES_PASSWORD) throw new Error('Missing database configuration');
const connectionString = DATABASE_URL ||
  `postgresql://nexa:${encodeURIComponent(POSTGRES_PASSWORD)}@127.0.0.1:${POSTGRES_PORT}/nexa`;

async function seed() {
  if (!['development', 'test'].includes(NODE_ENV) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(new URL(connectionString).hostname)) {
    throw new Error('Demo seed requires a local development or test database');
  }
  if (!DEMO_PASSWORD || DEMO_PASSWORD.length < 12 || DEMO_PASSWORD.length > 128) {
    throw new Error('Set DEMO_PASSWORD to 12–128 characters');
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const [username, name] of [['alice', 'Алиса'], ['boris', 'Борис'], ['sofia', 'София']]) {
      const email = username + '@example.test';
      const passwordHash = await hash(DEMO_PASSWORD, { algorithm: Algorithm.Argon2id });
      await client.query(
        'INSERT INTO "User" ("emailNormalized", "usernameNormalized", "displayName", "passwordHash") ' +
        'VALUES ($1, $2, $3, $4) ON CONFLICT ("emailNormalized") DO NOTHING',
        [email, username, name, passwordHash],
      );
      const result = await client.query(
        'SELECT id FROM "User" WHERE "emailNormalized" = $1 AND "usernameNormalized" = $2',
        [email, username],
      );
      if (!result.rowCount) throw new Error('Demo identity conflict');
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[2] === 'migrate') {
  const require = createRequire(import.meta.url);
  const manifest = require.resolve('prisma/package.json');
  const cli = join(dirname(manifest), require(manifest).bin.prisma);
  execFileSync(process.execPath, [cli, 'migrate', 'deploy'], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    env: { ...process.env, DATABASE_URL: connectionString },
    stdio: 'inherit',
  });
} else if (process.argv[2] === 'seed') {
  await seed();
} else {
  throw new Error('Expected migrate or seed');
}
