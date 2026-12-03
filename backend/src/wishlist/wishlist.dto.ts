import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsInt, Max, Min } from 'class-validator';

export const MAX_WISHLIST_ITEMS = 200;

export class AddWishlistItemDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  productId: number;
}

/** Items saved on this device before signing in, merged into the account. */
export class MergeWishlistDto {
  @IsArray()
  @ArrayMaxSize(100)
  @Type(() => Number)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(2147483647, { each: true })
  productIds: number[];
}
