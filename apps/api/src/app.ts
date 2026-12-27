import 'reflect-metadata';
import { Controller, Get, Header, Inject, Logger, Module, ServiceUnavailableException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

@Controller('health')
class HealthController {
  constructor(@Inject(Pool) private readonly database: Pool) {}

  @Get('live')
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('Cache-Control', 'no-store')
  async ready() {
    try {
      await this.database.query('SELECT 1');
      return { status: 'ready' };
    } catch {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database unavailable',
        requestId: randomUUID(),
      });
    }
  }
}

@Module({})
class ApiModule {}

export async function createApp(connectionString: string) {
  const database = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 1500,
    query_timeout: 1500,
  });
  database.on('error', () => Logger.warn('Idle PostgreSQL connection lost'));
  const app = await NestFactory.create({
    module: ApiModule,
    controllers: [HealthController],
    providers: [
      { provide: Pool, useValue: database },
      { provide: 'PoolShutdown', useValue: { onApplicationShutdown: () => database.end() } },
    ],
  });
  app.setGlobalPrefix('api/v1');
  return app;
}
