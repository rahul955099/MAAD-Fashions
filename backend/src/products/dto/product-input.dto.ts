import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { ProductImageDto } from './product-image.dto';
import { IsMediaUrl } from '../../media/media-url';
import { TELUGU_TEXT } from '../../categories/categories.dto';
import {
  MAX_PRODUCT_SIZES,
  MAX_SIZE_LENGTH,
  PRODUCT_SIZE_PATTERN,
} from '../product-sizes';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

const PRODUCT_CATEGORIES = [
  'Dresses',
  'Sarees',
  'Kids Wear',
  'Customised',
] as const;

const PRODUCT_SUBCATEGORIES = [
  'Dresses',
  'Party Wear',
  'Festive',
  'Casual',
  'Frock',
  'Croptop',
  'Blouse',
  'Fabric',
  'Kids',
  'Cord Set',
] as const;

/** Fields shared by product create and update (no stock). */
export class ProductFieldsDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  // Optional Telugu name. Omitted: unchanged on edit. Empty or null: cleared.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(120)
  @Matches(TELUGU_TEXT, {
    message: 'Telugu name must be written in Telugu script.',
  })
  teluguName?: string | null;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  price: number;

  // Discounted price charged instead of price. Omitted: unchanged on edit.
  // null: no discount. Must be below price (checked by the service).
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  salePrice?: number | null;

  // Stock-keeping code. Omitted: unchanged on edit. Empty or null: cleared.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim().toUpperCase();
    return trimmed === '' ? null : trimmed;
  })
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Z0-9][A-Z0-9._-]*$/, {
    message: 'SKU may contain letters, numbers and . _ - only.',
  })
  sku?: string | null;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsIn(PRODUCT_CATEGORIES)
  category: string;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsString()
  @IsIn(PRODUCT_SUBCATEGORIES)
  @MaxLength(100)
  subCategory?: string | null;

  // Sizes offered, e.g. ["S", "M", "L"]. Omitted: unchanged on edit (none on
  // create). Empty list: the product has no size choice.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_PRODUCT_SIZES)
  @IsString({ each: true })
  @Length(1, MAX_SIZE_LENGTH, { each: true })
  @Matches(PRODUCT_SIZE_PATTERN, {
    each: true,
    message: 'Each size may contain letters, numbers, spaces and . / + -',
  })
  sizes?: string[] | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images?: ProductImageDto[] | null;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsMediaUrl()
  @MaxLength(2048)
  image?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  publicId?: string | null;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsMediaUrl()
  @MaxLength(2048)
  video?: string | null;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsString()
  @MaxLength(150)
  videoTitle?: string | null;

  @IsOptional()
  @IsIn(['Active', 'Draft'])
  status?: 'Active' | 'Draft';
}

/** POST /products: a new product may set its opening stock. */
export class ProductInputDto extends ProductFieldsDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  stock?: number;
}

export const STOCK_CHANGE_NOT_ALLOWED =
  'stock cannot be changed when editing a product. Use the inventory stock adjustment (POST /admin/inventory/:productId/adjustments), which requires a reason and records history.';

/**
 * PATCH /products/:id: stock is managed only by Inventory. Any `stock`
 * value (including null) is rejected with 400 instead of being ignored.
 */
export class UpdateProductDto extends ProductFieldsDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn([], { message: STOCK_CHANGE_NOT_ALLOWED })
  stock?: never;
}

/** Body of PATCH /products/:id/published. */
export class SetProductPublishedDto {
  @IsBoolean()
  published: boolean;
}
