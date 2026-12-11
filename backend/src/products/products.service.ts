import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { Prisma } from '../generated/prisma/client';
import {
  hiddenCategoryNames,
  isPubliclyAvailable,
  publicProductConditions,
} from '../categories/category-visibility';
import { PrismaService } from '../prisma/prisma.service';
import { CloudinaryService } from './cloudinary.service';
import {
  ProductInputDto,
  STOCK_CHANGE_NOT_ALLOWED,
} from './dto/product-input.dto';
import { ProductImageDto } from './dto/product-image.dto';
import { CreateStandaloneVideoDto } from './dto/create-standalone-video.dto';
import { isAllowedMediaUrl } from '../media/media-url';
import { normalizeProductSizes } from './product-sizes';
import {
  PaginationQuery,
  RawQueryValue,
  parsePagination,
  parseSearchTerm,
  toPaginatedResult,
} from '../common/pagination';

export type ProductListQuery = PaginationQuery & {
  search?: RawQueryValue;
  category?: RawQueryValue;
  sort?: RawQueryValue;
};

const PRODUCT_SORTS: Record<string, Prisma.ProductOrderByWithRelationInput[]> =
  {
    newest: [{ createdAt: 'desc' }, { id: 'desc' }],
    price_asc: [{ price: 'asc' }, { id: 'desc' }],
    price_desc: [{ price: 'desc' }, { id: 'desc' }],
    name_asc: [{ name: 'asc' }, { id: 'desc' }],
  };

function parseProductSort(value: RawQueryValue) {
  if (value === undefined || value === '') return PRODUCT_SORTS.newest;
  const sort =
    typeof value === 'string' && Object.hasOwn(PRODUCT_SORTS, value)
      ? PRODUCT_SORTS[value]
      : undefined;
  if (!sort) {
    throw new BadRequestException(
      `sort must be one of: ${Object.keys(PRODUCT_SORTS).join(', ')}.`,
    );
  }
  return sort;
}

const MAX_PRODUCT_STOCK = 2147483647;
const MAX_PRODUCT_PRICE = 99999999.99;
const MAX_PRODUCT_IMAGES = 12;
const MAX_PRODUCT_IMAGE_SIZE = 5 * 1024 * 1024;
const PRODUCT_CATEGORIES = ['Dresses', 'Sarees', 'Kids Wear', 'Customised'];
const SUBCATEGORIES_BY_CATEGORY: Record<string, string[]> = {
  'Kids Wear': ['Dresses', 'Party Wear', 'Festive', 'Casual'],
  Customised: [
    'Frock',
    'Croptop',
    'Party Wear',
    'Blouse',
    'Fabric',
    'Kids',
    'Cord Set',
  ],
};

interface NormalizedProductInput {
  name: string;
  teluguName: string | null | undefined;
  description: string | null;
  price: number;
  category: string;
  subCategory: string | null;
  // undefined: not sent (unchanged on edit).
  sizes: string[] | undefined;
  stock: number;
  isActive: boolean;
  images: Array<{
    url: string;
    publicId: string | null;
    altText: string;
  }>;
  imagesProvided: boolean;
  videoUrl: string | null;
  videoTitle: string | null;
}

function validateHttpsUrl(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || value.length > 2048) {
    throw new BadRequestException(`Invalid ${fieldName}.`);
  }

  const trimmedValue = value.trim();

  // HTTPS media URLs, or local /uploads/ files in development only.
  if (!isAllowedMediaUrl(trimmedValue)) {
    throw new BadRequestException(`Invalid ${fieldName}.`);
  }

  return trimmedValue;
}

function normalizeProductInput(
  data: ProductInputDto,
  currentStock = 0,
  requireImage = false,
): NormalizedProductInput {
  const name = typeof data.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 120) {
    throw new BadRequestException(
      'Product name is required and must be valid.',
    );
  }

  if (data.description != null && typeof data.description !== 'string') {
    throw new BadRequestException('Invalid product description.');
  }
  const description =
    data.description == null || data.description.trim().length === 0
      ? null
      : data.description.trim();
  if (description && description.length > 5000) {
    throw new BadRequestException('Product description is too long.');
  }

  if (
    typeof data.price !== 'number' ||
    !Number.isFinite(data.price) ||
    data.price < 0 ||
    data.price > MAX_PRODUCT_PRICE ||
    Number(data.price.toFixed(2)) !== data.price
  ) {
    throw new BadRequestException(
      'Product price must be a non-negative amount with up to two decimal places.',
    );
  }

  const category =
    typeof data.category === 'string' ? data.category.trim() : '';
  if (!PRODUCT_CATEGORIES.includes(category)) {
    throw new BadRequestException('Invalid product category.');
  }

  let subCategory: string | null = null;
  const allowedSubcategories = SUBCATEGORIES_BY_CATEGORY[category];
  if (allowedSubcategories) {
    const candidate =
      typeof data.subCategory === 'string' ? data.subCategory.trim() : '';
    if (!allowedSubcategories.includes(candidate)) {
      throw new BadRequestException('A valid product subcategory is required.');
    }
    subCategory = candidate;
  }

  const stock = data.stock ?? currentStock;
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > MAX_PRODUCT_STOCK) {
    throw new BadRequestException(
      'Product stock must be a non-negative integer.',
    );
  }

  const status = data.status ?? 'Active';
  if (status !== 'Active' && status !== 'Draft') {
    throw new BadRequestException('Invalid product status.');
  }

  if (data.images != null && !Array.isArray(data.images)) {
    throw new BadRequestException('Product images must be an array.');
  }
  if (data.image != null && typeof data.image !== 'string') {
    throw new BadRequestException('Invalid product image URL.');
  }
  if (data.video != null && typeof data.video !== 'string') {
    throw new BadRequestException('Invalid product video URL.');
  }
  if (data.videoTitle != null && typeof data.videoTitle !== 'string') {
    throw new BadRequestException('Invalid product video title.');
  }

  const imagesProvided = Array.isArray(data.images) || Boolean(data.image);
  const imageInputs: ProductImageDto[] = Array.isArray(data.images)
    ? data.images
    : data.image
      ? [{ url: data.image, publicId: data.publicId }]
      : [];

  if (
    imageInputs.length > MAX_PRODUCT_IMAGES ||
    (imagesProvided && imageInputs.length === 0) ||
    (requireImage && imageInputs.length === 0)
  ) {
    throw new BadRequestException(
      `At least one and no more than ${MAX_PRODUCT_IMAGES} product images are required.`,
    );
  }

  const images = imageInputs.map((image) => {
    if (!image || typeof image !== 'object') {
      throw new BadRequestException('Invalid product image.');
    }

    return {
      url: validateHttpsUrl(image.url, 'product image URL'),
      publicId:
        typeof image.publicId === 'string' && image.publicId.trim()
          ? image.publicId.trim()
          : null,
      altText: name,
    };
  });

  const videoUrl =
    data.video == null || data.video.trim().length === 0
      ? null
      : validateHttpsUrl(data.video, 'product video URL');
  const videoTitle =
    data.videoTitle == null || data.videoTitle.trim().length === 0
      ? null
      : data.videoTitle.trim();

  if (videoTitle && videoTitle.length > 150) {
    throw new BadRequestException('Product video title is too long.');
  }

  return {
    name,
    // Validated by the DTO; undefined keeps the current value on edit.
    teluguName: data.teluguName,
    description,
    price: data.price,
    category,
    subCategory,
    sizes:
      data.sizes === undefined ? undefined : normalizeProductSizes(data.sizes),
    stock,
    isActive: status !== 'Draft',
    images,
    imagesProvided,
    videoUrl,
    videoTitle,
  };
}

function hasExpectedImageSignature(buffer: Buffer, mimetype: string): boolean {
  switch (mimetype) {
    case 'image/jpeg':
    case 'image/jpg':
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );
    case 'image/png':
      return Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]).equals(buffer.subarray(0, 8));
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP'
      );
    default:
      return false;
  }
}

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cloudinaryService: CloudinaryService,
  ) {}

  // GET ALL PRODUCTS
  // Without `page`/`limit` this returns the full array (original behaviour).
  // With either, it returns a paginated envelope.
  async findAll(includeInactive = false, query: ProductListQuery = {}) {
    const pagination = parsePagination(query);
    // Public lists also leave out products whose category is hidden.
    const hiddenCategories = includeInactive
      ? []
      : await hiddenCategoryNames(this.prisma);
    const where = this.buildListWhere(includeInactive, query, hiddenCategories);
    const orderBy = parseProductSort(query.sort);
    const include = {
      images: {
        orderBy: {
          createdAt: 'asc' as const,
        },
      },
      videos: true,
    };

    if (!pagination) {
      const products = await this.prisma.product.findMany({
        where,
        include,
        orderBy,
      });

      return products;
    }

    const [total, items] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        include,
        orderBy,
        skip: pagination.skip,
        take: pagination.take,
      }),
    ]);

    return toPaginatedResult(items, total, pagination);
  }

  private buildListWhere(
    includeInactive: boolean,
    query: ProductListQuery,
    hiddenCategories: readonly string[] = [],
  ): Prisma.ProductWhereInput | undefined {
    const search = parseSearchTerm(query.search);
    const category = this.parseCategoryFilter(query.category);
    const conditions: Prisma.ProductWhereInput[] = [];

    if (!includeInactive) {
      conditions.push(...publicProductConditions(hiddenCategories));
    }

    if (category) {
      conditions.push({ category });
    }

    if (search) {
      conditions.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { teluguName: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { subCategory: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    if (conditions.length === 0) {
      return undefined;
    }

    return conditions.length === 1 ? conditions[0] : { AND: conditions };
  }

  private parseCategoryFilter(value: RawQueryValue): string | undefined {
    const category = parseSearchTerm(value, 'category');

    if (!category) {
      return undefined;
    }

    const match = PRODUCT_CATEGORIES.find(
      (candidate) => candidate.toLowerCase() === category.toLowerCase(),
    );

    if (!match) {
      throw new BadRequestException(
        `category must be one of: ${PRODUCT_CATEGORIES.join(', ')}.`,
      );
    }

    return match;
  }

  // GET SINGLE PRODUCT
  async findOne(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        images: {
          orderBy: {
            createdAt: 'asc',
          },
        },
        videos: true,
      },
    });

    if (
      !product ||
      !isPubliclyAvailable(product, await hiddenCategoryNames(this.prisma))
    ) {
      throw new NotFoundException('Product not found');
    }

    return product;
  }

  // GET STANDALONE VIDEOS
  async findStandaloneVideos() {
    return this.prisma.productVideo.findMany({
      where: {
        productId: null,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  private findProductById(id: number) {
    return this.prisma.product.findUnique({
      where: { id },
      include: {
        images: {
          orderBy: {
            createdAt: 'asc',
          },
        },
        videos: true,
      },
    });
  }

  // CREATE PRODUCT
  async create(data: ProductInputDto) {
    const input = normalizeProductInput(data, 0, true);

    return this.prisma.product.create({
      data: {
        name: input.name,
        teluguName: input.teluguName ?? null,
        description: input.description,
        price: input.price,
        category: input.category,
        subCategory: input.subCategory,
        sizes: input.sizes ?? [],
        stock: input.stock,
        isActive: input.isActive,
        images: {
          create: input.images,
        },
        videos: input.videoUrl
          ? {
              create: [
                {
                  url: input.videoUrl,
                  title: input.videoTitle,
                },
              ],
            }
          : undefined,
      },
      include: {
        images: {
          orderBy: {
            createdAt: 'asc',
          },
        },
        videos: true,
      },
    });
  }

  // UPDATE PRODUCT
  async update(id: number, data: ProductInputDto) {
    // Stock is changed only through Inventory (reason, history, audit, row
    // lock). Refuse it here too, not only in the PATCH DTO.
    if (data.stock !== undefined) {
      throw new BadRequestException(STOCK_CHANGE_NOT_ALLOWED);
    }

    const existingProduct = await this.findProductById(id);
    if (!existingProduct) {
      throw new NotFoundException('Product not found');
    }

    const input = normalizeProductInput(data, existingProduct.stock);

    await this.prisma.product.update({
      where: { id },
      data: {
        name: input.name,
        teluguName: input.teluguName,
        description: input.description,
        price: input.price,
        category: input.category,
        subCategory: input.subCategory,
        sizes: input.sizes,
        // stock is not written: a stale value must never overwrite a
        // concurrent inventory change.
        isActive: input.isActive,
      },
    });

    if (Array.isArray(data.images)) {
      await this.prisma.productImage.deleteMany({
        where: { productId: id },
      });

      await this.prisma.productImage.createMany({
        data: input.images.map((image) => ({
          ...image,
          productId: id,
        })),
      });
    } else if (input.imagesProvided) {
      const image = input.images[0];
      if (existingProduct.images.length > 0) {
        await this.prisma.productImage.update({
          where: { id: existingProduct.images[0].id },
          data: image,
        });
      } else {
        await this.prisma.productImage.create({
          data: {
            ...image,
            productId: id,
          },
        });
      }
    }

    if (input.videoUrl) {
      await this.prisma.productVideo.deleteMany({
        where: { productId: id },
      });

      await this.prisma.productVideo.create({
        data: {
          url: input.videoUrl,
          title: input.videoTitle,
          productId: id,
        },
      });
    }

    const updatedProduct = await this.findProductById(id);
    if (!updatedProduct) {
      throw new NotFoundException('Product not found');
    }
    return updatedProduct;
  }

  // DELETE PRODUCT
  async remove(id: number) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            orderItems: true,
          },
        },
      },
    });

    if (!product) {
      throw new NotFoundException('Product not found');
    }

    if (product._count.orderItems > 0) {
      throw new ConflictException(
        'Products referenced by orders cannot be deleted. Set the product status to Draft instead.',
      );
    }

    try {
      await this.prisma.product.delete({
        where: { id },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'Products referenced by orders cannot be deleted. Set the product status to Draft instead.',
        );
      }

      throw error;
    }

    return {
      success: true,
      message: 'Product deleted successfully',
    };
  }

  // UPLOAD IMAGE TO CLOUDINARY
  async uploadImage(file: { buffer: Buffer; mimetype: string }) {
    if (
      !Buffer.isBuffer(file.buffer) ||
      file.buffer.length === 0 ||
      file.buffer.length > MAX_PRODUCT_IMAGE_SIZE ||
      !hasExpectedImageSignature(file.buffer, file.mimetype)
    ) {
      throw new BadRequestException(
        'Upload a valid JPG, PNG or WEBP image no larger than 5 MB.',
      );
    }

    const result = await this.cloudinaryService.uploadImage(file);

    return {
      success: true,
      url: result.secure_url,
      publicId: result.public_id,
    };
  }

  // UPLOAD VIDEO TO CLOUDINARY
  async uploadVideo(file: { buffer: Buffer; mimetype: string }) {
    const result = await this.cloudinaryService.uploadVideo(file);

    return {
      success: true,
      url: result.secure_url,
      publicId: result.public_id,
    };
  }

  // CREATE STANDALONE VIDEO
  async createStandaloneVideo(data: CreateStandaloneVideoDto) {
    if (
      typeof data.title !== 'string' ||
      !data.title.trim() ||
      data.title.trim().length > 150
    ) {
      throw new BadRequestException('Video title is required.');
    }

    const video = await this.prisma.productVideo.create({
      data: {
        title: data.title.trim(),
        url: validateHttpsUrl(data.url, 'video URL'),
        productId: null,
      },
    });

    return video;
  }

  // DELETE STANDALONE VIDEO
  async removeStandaloneVideo(id: number) {
    const video = await this.prisma.productVideo.findUnique({
      where: { id },
    });

    if (!video) {
      throw new NotFoundException('Video not found');
    }

    if (video.productId !== null) {
      throw new BadRequestException('This video is attached to a product.');
    }

    await this.prisma.productVideo.delete({
      where: { id },
    });

    return {
      success: true,
      message: 'Standalone video deleted successfully.',
    };
  }
}
