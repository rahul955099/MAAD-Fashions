import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './app-setup';
import { registerLocalMediaRoutes } from './media/local-media-storage';
import { createSecurityHeadersMiddleware } from './security/security-headers';
import { resolveTrustProxy } from './security/trust-proxy';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Client IP (rate limiting, login history, audit log) behind reverse
  // proxies such as Render's. Hop count from TRUST_PROXY_HOPS; never `true`.
  // Off when unset outside production; required in production.
  app.set('trust proxy', resolveTrustProxy());

  app.use(createSecurityHeadersMiddleware());

  configureApp(app);
  // Development only: serves MEDIA_STORAGE=local uploads; no-op otherwise.
  registerLocalMediaRoutes(app);

  // SIGTERM / SIGINT (deploys, restarts): stop accepting connections, let
  // in-flight requests finish, then close Prisma and Redis (both disconnect
  // in onApplicationShutdown, which Nest runs after the HTTP server closes).
  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
