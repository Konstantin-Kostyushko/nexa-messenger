import { MessageService } from './messages';
import { ChatsController } from './chats';
import 'reflect-metadata';
import { Redis } from 'ioredis';
import { AuthController, checkOrigin } from './auth';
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

export async function createApp(connectionString: string,
  redisUrl = process.env.REDIS_URL || `redis://127.0.0.1:${process.env.REDIS_PORT || 6379}`,
  origin = process.env.APP_ORIGIN || 'http://127.0.0.1:3000') {
  const redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1, commandTimeout: 2000 });
  redis.on('error', () => Logger.warn('Redis connection failed'));
  const database = new Pool({
    connectionString,
    max: 2,
    connectionTimeoutMillis: 1500,
    query_timeout: 1500,
  });
  database.on('error', () => Logger.warn('Idle PostgreSQL connection lost'));
  const app = await NestFactory.create({
    module: ApiModule,
    controllers: [HealthController, AuthController, ChatsController],
    providers: [
      MessageService,
      { provide: Redis, useValue: redis },
      { provide: Pool, useValue: database },
      { provide: 'PoolShutdown', useValue: { onApplicationShutdown: () => { redis.disconnect(); return database.end(); } } },
    ],
  });
  app.setGlobalPrefix('api/v1');
  app.useGlobalGuards({
    canActivate(context) {
      const http = context.switchToHttp();
      http.getResponse().setHeader('Cache-Control', 'no-store');
      checkOrigin(http.getRequest(), origin);
      return true;
    },
  });
  return app;
}
