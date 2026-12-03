import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IsMediaUrl } from '../media/media-url';

/** Optional, but null is rejected (column is NOT NULL). */
const sent = (_: object, value: unknown) => value !== undefined;

const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

/** Telugu script block U+0C00-U+0C7F must appear at least once. */
export const TELUGU_TEXT = /[ఀ-౿]/;

/**
 * Editable storefront metadata. `name` (the value stored on products) and
 * `slug` (the existing storefront URL) are fixed and cannot be sent.
 * Optional text fields accept null to clear them.
 */
export class UpdateCategoryDto {
  @ValidateIf(sent)
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  displayName?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(60)
  @Matches(TELUGU_TEXT, {
    message: 'Telugu name must be written in Telugu script.',
  })
  teluguName?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsMediaUrl()
  imageUrl?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  imagePublicId?: string | null;

  @ValidateIf(sent)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(999)
  displayOrder?: number;

  @ValidateIf(sent)
  @IsBoolean()
  isActive?: boolean;
}
