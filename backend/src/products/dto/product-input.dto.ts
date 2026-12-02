import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { ProductImageDto } from './product-image.dto';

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

export class ProductInputDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name: string;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99999999.99)
  price: number;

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

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  stock?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => ProductImageDto)
  images?: ProductImageDto[] | null;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  image?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  publicId?: string | null;

  @Transform(({ value }) => trimString(value))
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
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
