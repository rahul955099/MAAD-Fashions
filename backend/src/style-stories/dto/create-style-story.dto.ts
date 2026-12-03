import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { StyleStoryMediaType } from '../../generated/prisma/enums';
import { IsMediaUrl } from '../../media/media-url';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function trimOptionalString(value: unknown): unknown {
  if (typeof value !== 'string') {
    return value;
  }
  return value.trim() || undefined;
}

export class CreateStyleStoryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  rating: number;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  story: string;

  @IsOptional()
  @Transform(({ value }) => trimOptionalString(value))
  @IsString()
  @MaxLength(100)
  occasion?: string;

  @IsOptional()
  @Transform(({ value }) => trimOptionalString(value))
  @IsMediaUrl()
  @MaxLength(2048)
  mediaUrl?: string;

  @IsOptional()
  @IsEnum(StyleStoryMediaType)
  mediaType?: StyleStoryMediaType;
}
