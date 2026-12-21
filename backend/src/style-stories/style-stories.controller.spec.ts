import 'reflect-metadata';

import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Test, TestingModule } from '@nestjs/testing';
import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { CreateStyleStoryDto } from './dto/create-style-story.dto';
import { StyleStoriesController } from './style-stories.controller';
import { StyleStoriesService } from './style-stories.service';
import { AuditService } from '../audit/audit.service';

describe('StyleStoriesController authorization', () => {
  let controller: StyleStoriesController;
  const service = {
    create: jest.fn(),
    findMyStories: jest.fn(),
    findAllForAdmin: jest.fn(),
    remove: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StyleStoriesController],
      providers: [
        { provide: StyleStoriesService, useValue: service },
        { provide: AuditService, useValue: { record: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<StyleStoriesController>(StyleStoriesController);
  });

  it('uses the verified JWT subject for create and customer story retrieval', () => {
    const request = {
      user: { sub: 12, id: 99 },
    } as Request & { user: { sub: number; id: number } };
    const dto = new CreateStyleStoryDto();

    controller.create(request, dto);
    controller.findMyStories(request);

    expect(service.create).toHaveBeenCalledWith(12, dto);
    expect(service.findMyStories).toHaveBeenCalledWith(12);
  });

  it('requires ADMIN for all administrative story operations', () => {
    for (const handler of [
      StyleStoriesController.prototype.findAllForAdmin,
      StyleStoriesController.prototype.updateStatus,
      StyleStoriesController.prototype.remove,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
        RolesGuard,
      ]);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['ADMIN']);
    }
  });

  it('requires authentication for customer uploads and submission', () => {
    for (const handler of [
      StyleStoriesController.prototype.uploadImage,
      StyleStoriesController.prototype.uploadVideo,
      StyleStoriesController.prototype.create,
      StyleStoriesController.prototype.findMyStories,
    ]) {
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([
        JwtAuthGuard,
      ]);
    }
  });
});
