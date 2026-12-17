import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

// Only name and phone can be changed here. Email, password and role are
// deliberately not accepted (unknown fields are rejected by the global pipe).
export class UpdateProfileDto {
  @IsOptional()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name?: string;

  // Empty string clears the phone number.
  @IsOptional()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @MaxLength(20)
  @Matches(/^(\+?[0-9][0-9 -]{5,18})?$/, {
    message: 'phone must be a valid phone number',
  })
  phone?: string;
}
