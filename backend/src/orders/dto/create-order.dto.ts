import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  Length,
  Matches,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PHONE_PATTERN, PIN_PATTERN } from '../../addresses/addresses.dto';

function normalizePaymentMethod(value: unknown): unknown {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

function trimString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class OrderCustomerDto {
  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @Transform(({ value }) => trimString(value))
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  // Same rule as saved addresses: COD delivery needs a reachable mobile.
  @Matches(PHONE_PATTERN, { message: 'Enter a valid 10-digit mobile number.' })
  phone: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  address: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state: string;

  @Transform(({ value }) => trimString(value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  @Matches(PIN_PATTERN, { message: 'Enter a valid 6-digit PIN code.' })
  pincode: string;
}

export class OrderItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  id: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99)
  quantity: number;

  // Size chosen at checkout (e.g. "M", "XL", "2-3Y", "Free Size").
  @IsOptional()
  @Transform(({ value }) => trimString(value))
  @IsString()
  @Length(1, 20)
  @Matches(/^[A-Za-z0-9 ./+-]+$/, {
    message: 'size contains unsupported characters',
  })
  size?: string;
}

export class QuoteOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];
}

export class CreateOrderDto {
  @ValidateNested()
  @Type(() => OrderCustomerDto)
  customer: OrderCustomerDto;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items: OrderItemDto[];

  @Transform(({ value }) => normalizePaymentMethod(value))
  @IsIn(['COD'])
  paymentMethod: string;

  // One random key per checkout attempt; a retry with the same key returns
  // the order already placed instead of creating a duplicate.
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{16,64}$/, {
    message: 'idempotencyKey must be 16-64 letters, digits, - or _.',
  })
  idempotencyKey?: string;
}
