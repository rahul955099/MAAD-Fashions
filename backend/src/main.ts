import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app-setup';
import { registerLocalMediaRoutes } from './media/local-media-storage';
import { createSecurityHeadersMiddleware } from './security/security-headers';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(createSecurityHeadersMiddleware());

  configureApp(app);
  // Development only: serves MEDIA_STORAGE=local uploads; no-op otherwise.
  registerLocalMediaRoutes(app);

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
