import type { Express } from 'express';
import request from 'supertest';
import { handler } from '../netlify/functions/api';

// The real AppModule needs a database and secrets. Replace it with a small
// module so this test only exercises the Netlify wrapper's own setup.
jest.mock('./app.module', () => {
  const { Body, Controller, Module, Post } =
    jest.requireActual<typeof import('@nestjs/common')>('@nestjs/common');
  const { IsInt, Min } =
    jest.requireActual<typeof import('class-validator')>('class-validator');

  class QuantityDto {
    quantity: number;
  }
  IsInt()(QuantityDto.prototype, 'quantity');
  Min(1)(QuantityDto.prototype, 'quantity');

  class QuantityController {
    create(body: QuantityDto) {
      return { quantity: body.quantity };
    }
  }
  Body()(QuantityController.prototype, 'create', 0);
  Reflect.defineMetadata(
    'design:paramtypes',
    [QuantityDto],
    QuantityController.prototype,
    'create',
  );
  Post()(
    QuantityController.prototype,
    'create',
    Object.getOwnPropertyDescriptor(QuantityController.prototype, 'create')!,
  );
  Controller('quantity')(QuantityController);

  class AppModule {}
  Module({ controllers: [QuantityController] })(AppModule);

  return { AppModule };
});

// Capture the Express app the wrapper hands to serverless-http so it can be
// exercised directly with supertest.
jest.mock('serverless-http', () => {
  const capturedApps: unknown[] = [];
  return {
    __esModule: true,
    capturedApps,
    default: (app: unknown) => {
      capturedApps.push(app);
      return jest.fn().mockResolvedValue({ statusCode: 200 });
    },
  };
});

const { capturedApps } = jest.requireMock<{ capturedApps: Express[] }>(
  'serverless-http',
);

describe('Netlify Function API wrapper', () => {
  let app: Express;

  beforeAll(async () => {
    await handler({}, {});
    app = capturedApps[0];
  });

  it('creates the Nest application once and reuses it', async () => {
    await handler({}, {});

    expect(capturedApps).toHaveLength(1);
  });

  it('applies the global validation pipe', async () => {
    const invalid = await request(app).post('/quantity').send({ quantity: 0 });
    expect(invalid.status).toBe(400);

    const unexpected = await request(app)
      .post('/quantity')
      .send({ quantity: 1, role: 'ADMIN' });
    expect(unexpected.status).toBe(400);

    const valid = await request(app).post('/quantity').send({ quantity: 3 });
    expect(valid.status).toBe(201);
    expect(valid.body).toEqual({ quantity: 3 });
  });

  it('keeps the security headers middleware', async () => {
    const response = await request(app).post('/quantity').send({ quantity: 1 });

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
