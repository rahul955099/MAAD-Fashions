import {
  Body,
  Controller,
  INestApplication,
  Module,
  Post,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsInt, IsString, Min } from 'class-validator';
import type { App } from 'supertest/types';
import request from 'supertest';
import { configureApp } from './app-setup';

class SampleDto {
  @IsString()
  name: string;

  @IsInt()
  @Min(1)
  quantity: number;
}

@Controller('sample')
class SampleController {
  @Post()
  create(@Body() body: SampleDto) {
    return {
      isDto: body instanceof SampleDto,
      body,
    };
  }
}

@Module({ controllers: [SampleController] })
class SampleModule {}

describe('configureApp', () => {
  let app: INestApplication;
  const originalEnv = { ...process.env };

  beforeAll(async () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://frontend.example.test';

    const moduleRef = await Test.createTestingModule({
      imports: [SampleModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = originalEnv;
  });

  it('accepts valid payloads and transforms them into DTO instances', async () => {
    const response = await request(app.getHttpServer() as App)
      .post('/sample')
      .send({ name: 'Saree', quantity: 2 });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      isDto: true,
      body: { name: 'Saree', quantity: 2 },
    });
  });

  it('rejects payloads that fail DTO validation', async () => {
    const response = await request(app.getHttpServer() as App)
      .post('/sample')
      .send({ name: 'Saree', quantity: 0 });

    expect(response.status).toBe(400);
  });

  it('rejects properties that are not declared on the DTO', async () => {
    const response = await request(app.getHttpServer() as App)
      .post('/sample')
      .send({ name: 'Saree', quantity: 1, role: 'ADMIN' });

    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body)).toContain('role should not exist');
  });

  it('allows configured frontend origins and omits unknown origins', async () => {
    const allowed = await request(app.getHttpServer() as App)
      .options('/sample')
      .set('Origin', 'https://frontend.example.test')
      .set('Access-Control-Request-Method', 'POST');

    expect(allowed.headers['access-control-allow-origin']).toBe(
      'https://frontend.example.test',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const denied = await request(app.getHttpServer() as App)
      .options('/sample')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');

    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});
