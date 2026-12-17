import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { IsMediaUrl } from '../../media/media-url';

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class ProductImageDto {
  @Transform(({ value }) => trimString(value))
  @IsMediaUrl()
  @MaxLength(2048)
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  publicId?: string | null;
}
