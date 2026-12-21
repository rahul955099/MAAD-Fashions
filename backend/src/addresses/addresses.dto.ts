import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export const MAX_ADDRESSES = 10;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
/** Optional on update, but null is refused (columns are NOT NULL). */
const sent = (_: object, value: unknown) => value !== undefined;

/** Indian mobile: 10 digits starting 6-9, optional +91 / 0 prefix. */
export const PHONE_PATTERN = /^(?:\+91[ -]?|0)?[6-9]\d{9}$/;
/** Indian PIN code: 6 digits, not starting with 0. */
export const PIN_PATTERN = /^[1-9]\d{5}$/;

export class CreateAddressDto {
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(30)
  label?: string | null;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName: string;

  @Transform(trim)
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'Enter a valid 10-digit mobile number.' })
  phone: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state: string;

  @Transform(trim)
  @IsString()
  @Matches(PIN_PATTERN, { message: 'Enter a valid 6-digit PIN code.' })
  postalCode: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;
}

export class UpdateAddressDto {
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(30)
  label?: string | null;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName?: string;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'Enter a valid 10-digit mobile number.' })
  phone?: string;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address?: string;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city?: string;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state?: string;

  @ValidateIf(sent)
  @Transform(trim)
  @IsString()
  @Matches(PIN_PATTERN, { message: 'Enter a valid 6-digit PIN code.' })
  postalCode?: string;

  @ValidateIf(sent)
  @IsBoolean()
  isDefault?: boolean;
}
