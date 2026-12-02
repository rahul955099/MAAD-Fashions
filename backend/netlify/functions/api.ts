import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import serverless from 'serverless-http';
import express from 'express';
import { AppModule } from '../../src/app.module';
import { getAllowedOrigins } from '../../src/security/cors-origins';
import { createSecurityHeadersMiddleware } from '../../src/security/security-headers';

let cachedHandler: any;

async function createHandler() {
  const expressApp = express();
  expressApp.use(createSecurityHeadersMiddleware());

  const nestApp = await NestFactory.create(
    AppModule,
    new ExpressAdapter(expressApp),
  );

  nestApp.enableCors({
    origin: getAllowedOrigins(),
    credentials: true,
  });

  await nestApp.init();

  return serverless(expressApp, {
    basePath: '/api',
  });
}

export const handler = async (event: any, context: any) => {
  if (!cachedHandler) {
    cachedHandler = await createHandler();
  }

  return cachedHandler(event, context);
};
