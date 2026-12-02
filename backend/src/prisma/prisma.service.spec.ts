import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  it('requires DATABASE_URL without attempting a database connection', () => {
    const originalDatabaseUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = '';

    try {
      expect(() => new PrismaService()).toThrow(
        'DATABASE_URL must be configured before starting the API.',
      );
    } finally {
      if (originalDatabaseUrl === undefined) {
        delete process.env.DATABASE_URL;
      } else {
        process.env.DATABASE_URL = originalDatabaseUrl;
      }
    }
  });
});
