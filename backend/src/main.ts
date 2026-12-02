import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './app-setup';
import { createSecurityHeadersMiddleware } from './security/security-headers';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.use(createSecurityHeadersMiddleware());

  configureApp(app);

  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
