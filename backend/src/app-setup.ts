import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getAllowedOrigins } from './security/cors-origins';

export function createGlobalValidationPipe() {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

/**
 * Shared application setup for every entry point (the standalone server in
 * main.ts and the Netlify Function wrapper) so request validation and CORS
 * cannot drift between deployments.
 */
export function configureApp(app: INestApplication) {
  app.useGlobalPipes(createGlobalValidationPipe());

  app.enableCors({
    origin: getAllowedOrigins(),
    credentials: true,
  });
}
