import 'reflect-metadata';
import { CallHandler, ExecutionContext } from '@nestjs/common';
import { INTERCEPTORS_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of, throwError } from 'rxjs';

import { CarouselController } from '../carousel/carousel.controller';
import { ProductsController } from '../products/products.controller';
import { StallsController } from '../stalls/stalls.controller';
import { LargeCollectionController } from '../large-collections/large-collection.controller';
import { StyleStoriesController } from '../style-stories/style-stories.controller';
import {
  AUDITED_KEY,
  AuditInterceptor,
  changedFieldNames,
} from './audited.decorator';

/** A route handler as a metadata target, without detaching the method. */
function handler(target: { prototype: object }, name: string): object {
  return Object.getOwnPropertyDescriptor(target.prototype, name)
    ?.value as object;
}

function contextFor(handler: object, request: object): ExecutionContext {
  return {
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

function handlerWith(meta: object | undefined) {
  const handler = () => undefined;
  if (meta) Reflect.defineMetadata(AUDITED_KEY, meta, handler);
  return handler;
}

describe('AuditInterceptor', () => {
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const interceptor = new AuditInterceptor(new Reflector(), audit as never);

  beforeEach(() => audit.record.mockClear());

  it('records the verified actor, the target and field names (never values)', async () => {
    const handler = handlerWith({
      action: 'PRODUCT_UPDATED',
      targetType: 'Product',
    });
    const request = {
      user: { sub: 7 },
      params: { id: '42' },
      body: { price: 999, name: 'Secret name' },
      ip: '203.0.113.7',
    };
    const next: CallHandler = { handle: () => of({ id: 42 }) };
    await lastValueFrom(
      interceptor.intercept(contextFor(handler, request), next),
    );

    expect(audit.record).toHaveBeenCalledWith(7, {
      action: 'PRODUCT_UPDATED',
      targetType: 'Product',
      targetId: '42',
      details: { fields: ['price', 'name'] },
      ipAddress: '203.0.113.7',
    });
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain(
      'Secret name',
    );
  });

  it('uses the created record id when the route has no :id', async () => {
    const handler = handlerWith({
      action: 'STALL_CREATED',
      targetType: 'Stall',
    });
    const next: CallHandler = { handle: () => of({ id: 5, name: 'x' }) };
    await lastValueFrom(
      interceptor.intercept(contextFor(handler, { user: { sub: 1 } }), next),
    );
    expect((audit.record.mock.calls as unknown[][])[0][1]).toMatchObject({
      targetId: 5,
    });
  });

  it('records nothing when the action fails', async () => {
    const handler = handlerWith({
      action: 'PRODUCT_DELETED',
      targetType: 'Product',
    });
    const next: CallHandler = {
      handle: () => throwError(() => new Error('not found')),
    };
    await expect(
      lastValueFrom(
        interceptor.intercept(contextFor(handler, { user: { sub: 1 } }), next),
      ),
    ).rejects.toThrow('not found');
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('ignores handlers without @Audited', async () => {
    const next: CallHandler = { handle: () => of({ id: 1 }) };
    await lastValueFrom(
      interceptor.intercept(contextFor(handlerWith(undefined), {}), next),
    );
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('only reads plain object bodies', () => {
    expect(changedFieldNames(undefined)).toEqual([]);
    expect(changedFieldNames(['a'])).toEqual([]);
    expect(changedFieldNames({ a: 1, b: 2 })).toEqual(['a', 'b']);
  });
});

describe('@Audited coverage of staff write routes', () => {
  const cases: [string, object, string][] = [
    [
      'ProductsController.create',
      handler(ProductsController, 'create'),
      'PRODUCT_CREATED',
    ],
    [
      'ProductsController.update',
      handler(ProductsController, 'update'),
      'PRODUCT_UPDATED',
    ],
    [
      'ProductsController.remove',
      handler(ProductsController, 'remove'),
      'PRODUCT_DELETED',
    ],
    [
      'ProductsController.createStandaloneVideo',
      handler(ProductsController, 'createStandaloneVideo'),
      'STANDALONE_VIDEO_CREATED',
    ],
    [
      'ProductsController.removeStandaloneVideo',
      handler(ProductsController, 'removeStandaloneVideo'),
      'STANDALONE_VIDEO_DELETED',
    ],
    [
      'CarouselController.uploadImage',
      handler(CarouselController, 'uploadImage'),
      'CAROUSEL_IMAGE_CREATED',
    ],
    [
      'CarouselController.createImage',
      handler(CarouselController, 'createImage'),
      'CAROUSEL_IMAGE_CREATED',
    ],
    [
      'CarouselController.updateImage',
      handler(CarouselController, 'updateImage'),
      'CAROUSEL_IMAGE_UPDATED',
    ],
    [
      'CarouselController.deleteImage',
      handler(CarouselController, 'deleteImage'),
      'CAROUSEL_IMAGE_DELETED',
    ],
    [
      'StyleStoriesController.updateStatus',
      handler(StyleStoriesController, 'updateStatus'),
      'STYLE_STORY_UPDATED',
    ],
    [
      'StyleStoriesController.remove',
      handler(StyleStoriesController, 'remove'),
      'STYLE_STORY_DELETED',
    ],
    [
      'StallsController.createStall',
      handler(StallsController, 'createStall'),
      'STALL_CREATED',
    ],
    [
      'StallsController.updateStall',
      handler(StallsController, 'updateStall'),
      'STALL_UPDATED',
    ],
    [
      'StallsController.deleteStall',
      handler(StallsController, 'deleteStall'),
      'STALL_DELETED',
    ],
    [
      'LargeCollectionController.createImage',
      handler(LargeCollectionController, 'createImage'),
      'LARGE_COLLECTION_IMAGE_CREATED',
    ],
    [
      'LargeCollectionController.updateImage',
      handler(LargeCollectionController, 'updateImage'),
      'LARGE_COLLECTION_IMAGE_UPDATED',
    ],
    [
      'LargeCollectionController.deleteImage',
      handler(LargeCollectionController, 'deleteImage'),
      'LARGE_COLLECTION_IMAGE_DELETED',
    ],
  ];

  it.each(cases)('%s is audited as %s', (_name, handler, action) => {
    expect(Reflect.getMetadata(AUDITED_KEY, handler)).toMatchObject({ action });
    expect(Reflect.getMetadata(INTERCEPTORS_METADATA, handler)).toContain(
      AuditInterceptor,
    );
  });
});
