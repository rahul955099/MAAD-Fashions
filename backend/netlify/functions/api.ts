import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import serverless from 'serverless-http';
import express from 'express';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app-setup';
import { createSecurityHeadersMiddleware } from '../../src/security/security-headers';

let cachedHandler: serverless.Handler | undefined;

async function createHandler() {
  const expressApp = express();
  expressApp.use(createSecurityHeadersMiddleware());

  const nestApp = await NestFactory.create(
    AppModule,
    new ExpressAdapter(expressApp),
  );

  configureApp(nestApp);

  await nestApp.init();

  return serverless(expressApp, {
    basePath: '/api',
  });
}

export const handler = async (event: object, context: object) => {
  if (!cachedHandler) {
    cachedHandler = await createHandler();
  }

  return cachedHandler(event, context);
};
