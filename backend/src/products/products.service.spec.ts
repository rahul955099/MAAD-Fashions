import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import { ProductInputDto } from './dto/product-input.dto';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    category: { findMany: jest.Mock };
    product: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    productImage: {
      deleteMany: jest.Mock;
      createMany: jest.Mock;
      update: jest.Mock;
      create: jest.Mock;
    };
    productVideo: {
      findMany: jest.Mock;
      create: jest.Mock;
      deleteMany: jest.Mock;
      findUnique: jest.Mock;
      delete: jest.Mock;
    };
  };
  let cloudinary: {
    uploadImage: jest.Mock;
    uploadVideo: jest.Mock;
  };

  beforeEach(async () => {
    prisma = {
      category: { findMany: jest.fn().mockResolvedValue([]) },
      product: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
        delete: jest.fn(),
      },
      productImage: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      productVideo: {
        findMany: jest.fn(),
        create: jest.fn(),
        deleteMany: jest.fn(),
        findUnique: jest.fn(),
        delete: jest.fn(),
      },
    };
    cloudinary = {
      uploadImage: jest.fn(),
      uploadVideo: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
        { provide: CloudinaryService, useValue: cloudinary },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  const validProduct = (): ProductInputDto => ({
    name: 'Silk Dress',
    description: 'Hand-finished dress',
    price: 1299.5,
    category: 'Dresses',
    stock: 4,
    status: 'Active',
    images: [
      {
        url: 'https://res.cloudinary.com/example/image/upload/dress.jpg',
        publicId: 'dress',
      },
    ],
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('lists only active products for public retrieval', async () => {
    prisma.product.findMany.mockResolvedValue([]);

    await service.findAll();

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isActive: true } }),
    );
  });

  it('creates a normalized product with validated image URLs', async () => {
    const createdProduct = { id: 1, name: 'Silk Dress', isActive: true };
    prisma.product.create.mockResolvedValue(createdProduct);

    await expect(service.create(validProduct())).resolves.toEqual(
      createdProduct,
    );

    const createCall = prisma.product.create.mock.calls[0][0];
    expect(createCall.data).toMatchObject({
      name: 'Silk Dress',
      price: 1299.5,
      category: 'Dresses',
      stock: 4,
      isActive: true,
      images: {
        create: [
          {
            url: 'https://res.cloudinary.com/example/image/upload/dress.jpg',
            publicId: 'dress',
            altText: 'Silk Dress',
          },
        ],
      },
    });
  });

  it('saves the offered sizes (normalized), or none when omitted', async () => {
    prisma.product.create.mockResolvedValue({ id: 1 });

    await service.create({ ...validProduct(), sizes: [' S ', 'M', 's'] });
    await service.create(validProduct());

    const calls = prisma.product.create.mock.calls as Array<
      [{ data: { sizes: string[] } }]
    >;
    expect(calls[0][0].data.sizes).toEqual(['S', 'M']);
    expect(calls[1][0].data.sizes).toEqual([]);
  });

  it('keeps sizes unchanged when an update omits them, and replaces them when sent', async () => {
    const existingProduct = {
      id: 1,
      name: 'Silk Dress',
      price: 1299.5,
      category: 'Dresses',
      stock: 7,
      isActive: true,
      sizes: ['S', 'M'],
      images: [],
      videos: [],
    };
    prisma.product.findUnique.mockResolvedValue(existingProduct);
    prisma.product.update.mockResolvedValue(existingProduct);
    const edit = { ...validProduct(), stock: undefined, images: undefined };

    await service.update(1, edit);
    await service.update(1, { ...edit, sizes: ['Free Size'] });

    const calls = prisma.product.update.mock.calls as Array<
      [{ data: { sizes?: string[] } }]
    >;
    expect(calls[0][0].data.sizes).toBeUndefined();
    expect(calls[1][0].data.sizes).toEqual(['Free Size']);
  });

  it('saves an upper-case SKU and a discount price on create', async () => {
    prisma.product.create.mockResolvedValue({ id: 1 });

    await service.create({
      ...validProduct(),
      sku: ' sd-001 ',
      salePrice: 999,
    });

    const [createArgs] = prisma.product.create.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(createArgs.data).toMatchObject({ sku: 'SD-001', salePrice: 999 });
  });

  it('refuses a discount price that is not below the price', async () => {
    for (const salePrice of [1299.5, 1500, -1, 1.234]) {
      await expect(
        service.create({ ...validProduct(), salePrice }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('refuses an SKU with unsupported characters', async () => {
    await expect(
      service.create({ ...validProduct(), sku: 'SD 001<' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('reports a duplicate SKU as a conflict', async () => {
    const { Prisma } = jest.requireActual<
      typeof import('../generated/prisma/client')
    >('../generated/prisma/client');
    prisma.product.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(
      service.create({ ...validProduct(), sku: 'SD-001' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses lowering the price below a kept discount price', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 1,
      price: 1299.5,
      salePrice: 999,
      stock: 3,
      images: [],
      videos: [],
    });

    await expect(
      service.update(1, {
        ...validProduct(),
        stock: undefined,
        images: undefined,
        price: 900,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('keeps SKU and discount unchanged when an update omits them, and clears them with null', async () => {
    const existing = {
      id: 1,
      price: 1299.5,
      salePrice: 999,
      sku: 'SD-001',
      stock: 3,
      images: [],
      videos: [],
    };
    prisma.product.findUnique.mockResolvedValue(existing);
    prisma.product.update.mockResolvedValue(existing);
    const edit = { ...validProduct(), stock: undefined, images: undefined };

    await service.update(1, edit);
    await service.update(1, { ...edit, sku: null, salePrice: null });

    const calls = prisma.product.update.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;
    expect(calls[0][0].data.sku).toBeUndefined();
    expect(calls[0][0].data.salePrice).toBeUndefined();
    expect(calls[1][0].data.sku).toBeNull();
    expect(calls[1][0].data.salePrice).toBeNull();
  });

  it('rejects invalid price, stock, category, subcategory, or image URL before writing', async () => {
    await expect(
      service.create({ ...validProduct(), price: -1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({ ...validProduct(), stock: -1 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({ ...validProduct(), category: 'Unknown' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({
        ...validProduct(),
        category: 'Kids Wear',
        subCategory: 'Fabric',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create({
        ...validProduct(),
        images: [{ url: 'http://example.com/image.jpg' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('preserves stock when an update omits it and returns a product saved as draft', async () => {
    const existingProduct = {
      id: 1,
      name: 'Silk Dress',
      price: 1299.5,
      category: 'Dresses',
      stock: 7,
      isActive: true,
      images: [],
      videos: [],
    };
    const updatedProduct = { ...existingProduct, isActive: false };
    prisma.product.findUnique
      .mockResolvedValueOnce(existingProduct)
      .mockResolvedValueOnce(updatedProduct);
    prisma.product.update.mockResolvedValue(updatedProduct);

    await expect(
      service.update(1, {
        ...validProduct(),
        stock: undefined,
        images: undefined,
        status: 'Draft',
      }),
    ).resolves.toEqual(updatedProduct);

    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ isActive: false }),
      }),
    );
    // Stock is never written by a product update, so a stale value cannot
    // overwrite a concurrent inventory change.
    const [updateArgs] = prisma.product.update.mock.calls[0] as [
      { data: Record<string, unknown> },
    ];
    expect(updateArgs.data).not.toHaveProperty('stock');
  });

  it('refuses a stock value on update and writes nothing', async () => {
    for (const stock of [0, 25, null]) {
      await expect(
        service.update(1, {
          ...validProduct(),
          stock: stock as unknown as number,
        }),
      ).rejects.toThrow(/Use the inventory stock adjustment/);
    }
    expect(prisma.product.findUnique).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('does not physically delete products referenced by existing orders', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 1,
      _count: { orderItems: 2 },
    });

    await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.product.delete).not.toHaveBeenCalled();
  });

  it('deletes products that are not referenced by orders', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 1,
      _count: { orderItems: 0 },
    });
    prisma.product.delete.mockResolvedValue({});

    await expect(service.remove(1)).resolves.toMatchObject({ success: true });
    expect(prisma.product.delete).toHaveBeenCalledWith({ where: { id: 1 } });
  });

  it('rejects a MIME-spoofed image before calling the media provider', async () => {
    await expect(
      service.uploadImage({
        buffer: Buffer.from('not-an-image'),
        mimetype: 'image/png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(cloudinary.uploadImage).not.toHaveBeenCalled();
  });

  it('accepts a PNG signature and forwards it to the mocked media provider', async () => {
    const buffer = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    cloudinary.uploadImage.mockResolvedValue({
      secure_url: 'https://res.cloudinary.com/example/image/upload/test.png',
      public_id: 'test',
    });

    await expect(
      service.uploadImage({ buffer, mimetype: 'image/png' }),
    ).resolves.toMatchObject({
      success: true,
      url: 'https://res.cloudinary.com/example/image/upload/test.png',
    });
    expect(cloudinary.uploadImage).toHaveBeenCalledWith({
      buffer,
      mimetype: 'image/png',
    });
  });

  it('rejects image buffers larger than the upload limit', async () => {
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(
      oversizedBuffer,
    );

    await expect(
      service.uploadImage({
        buffer: oversizedBuffer,
        mimetype: 'image/png',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(cloudinary.uploadImage).not.toHaveBeenCalled();
  });

  describe('setPublished', () => {
    it('changes only the visibility flag and never touches images or video', async () => {
      prisma.product.updateMany.mockResolvedValue({ count: 1 });
      prisma.product.findUnique.mockResolvedValue({
        id: 5,
        isActive: false,
        images: [],
        videos: [],
      });

      await service.setPublished(5, false);

      expect(prisma.product.updateMany).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { isActive: false },
      });
      expect(prisma.product.update).not.toHaveBeenCalled();
      expect(prisma.productImage.deleteMany).not.toHaveBeenCalled();
      expect(prisma.productImage.createMany).not.toHaveBeenCalled();
      expect(prisma.productVideo.deleteMany).not.toHaveBeenCalled();
    });

    it('returns 404 for a missing product', async () => {
      prisma.product.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.setPublished(404, true)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
