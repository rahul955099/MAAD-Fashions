import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsMediaUrl } from '../media/media-url';

/** Trims strings; an empty string clears the field (stored as null). */
const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
const notNull = (_: object, value: unknown) => value !== null;
/** Optional, but null is rejected (column is NOT NULL). */
const sent = (_: object, value: unknown) => value !== undefined;

/**
 * Partial update of the store settings. Text fields accept null (or an empty
 * string) to clear them; switches must be true/false. Unknown fields are
 * rejected by the global ValidationPipe (forbidNonWhitelisted).
 */
export class UpdateStoreSettingsDto {
  // ---- Store profile
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(100)
  storeName?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(1000)
  storeDescription?: string | null;

  @IsOptional()
  @ValidateIf(notNull)
  @IsMediaUrl()
  logoUrl?: string | null;

  // ---- Contact
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsEmail()
  @MaxLength(254)
  contactEmail?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @Matches(/^\+?[0-9][0-9 -]{6,18}[0-9]$/, {
    message:
      'contactPhone must be a phone number (digits, spaces, dashes, optional +).',
  })
  contactPhone?: string | null;

  // ---- Address
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(200)
  addressLine1?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(200)
  addressLine2?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(80)
  state?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @Matches(/^[1-9][0-9]{5}$/, {
    message: 'pinCode must be a 6-digit Indian PIN code.',
  })
  pinCode?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(80)
  country?: string | null;

  // ---- Business hours (validated in detail by normalizeBusinessHours)
  @IsOptional()
  businessHours?: unknown;

  @ValidateIf(sent)
  @IsBoolean()
  temporarilyClosed?: boolean;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @MaxLength(300)
  closureMessage?: string | null;

  // ---- Orders
  @ValidateIf(sent)
  @IsBoolean()
  acceptingOrders?: boolean;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf(notNull)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  ordersPausedMessage?: string | null;
}
