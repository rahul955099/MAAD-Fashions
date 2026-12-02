import { IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class TryOnRequestDto {
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  garmentUrl!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  garmentCategory?: string;
}
