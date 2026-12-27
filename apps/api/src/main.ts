import { createApp } from './app';

async function bootstrap() {
  const { DATABASE_URL, POSTGRES_PASSWORD, POSTGRES_PORT = '5432' } = process.env;
  if (!DATABASE_URL && !POSTGRES_PASSWORD) {
    throw new Error('Set DATABASE_URL or POSTGRES_PASSWORD');
  }
  const url = DATABASE_URL ||
    `postgresql://nexa:${encodeURIComponent(POSTGRES_PASSWORD!)}@127.0.0.1:${POSTGRES_PORT}/nexa`;
  const app = await createApp(url);
  app.enableShutdownHooks();
  await app.listen(3001, '127.0.0.1');
}

void bootstrap();
