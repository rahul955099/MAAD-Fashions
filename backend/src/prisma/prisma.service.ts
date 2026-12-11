import {
  Injectable,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { assertSafeDatabaseUrl } from './database-url';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnApplicationShutdown
{
  constructor() {
    const connectionString = process.env.DATABASE_URL;

    if (!connectionString) {
      throw new Error(
        'DATABASE_URL must be configured before starting the API.',
      );
    }

    assertSafeDatabaseUrl(connectionString);

    const adapter = new PrismaPg({
      connectionString,
    });

    super({ adapter });
  }

  async onModuleInit() {
    await this.$connect();
  }

  // Disconnect in onApplicationShutdown, not onModuleDestroy: Nest calls
  // onModuleDestroy BEFORE it closes the HTTP server, so requests still in
  // flight during a graceful shutdown would find the pool already closed.
  // onApplicationShutdown runs after the server has drained.
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
