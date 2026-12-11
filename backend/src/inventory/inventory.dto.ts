import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  MANUAL_MOVEMENT_TYPES,
  MAX_LOW_STOCK_THRESHOLD,
  MAX_STOCK,
} from './stock-rules';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class StockAdjustmentDto {
  @IsIn(MANUAL_MOVEMENT_TYPES)
  type: (typeof MANUAL_MOVEMENT_TYPES)[number];

  // Range per type is checked in planAdjustment().
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  quantity: number;

  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Give a reason of at least 3 characters.' })
  @MaxLength(200)
  reason: string;

  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_STOCK)
  expectedStock?: number;
}

export class LowStockThresholdDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(MAX_LOW_STOCK_THRESHOLD)
  lowStockThreshold: number;
}
