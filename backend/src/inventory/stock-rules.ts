import { BadRequestException, ConflictException } from '@nestjs/common';

/** PostgreSQL INTEGER upper bound (Product.stock is an INTEGER column). */
export const MAX_STOCK = 2_147_483_647;
/** Largest quantity accepted in one STOCK_IN / STOCK_OUT movement. */
export const MAX_ADJUSTMENT_QUANTITY = 1_000_000;
export const MAX_LOW_STOCK_THRESHOLD = 100_000;

export const STOCK_STATUSES = [
  'in_stock',
  'low_stock',
  'out_of_stock',
] as const;
export type StockStatus = (typeof STOCK_STATUSES)[number];

export const MANUAL_MOVEMENT_TYPES = [
  'STOCK_IN',
  'STOCK_OUT',
  'ADJUSTMENT',
] as const;
export type ManualMovementType = (typeof MANUAL_MOVEMENT_TYPES)[number];

/**
 * Stock status rule used everywhere (inventory, overview, filters):
 *   out of stock: stock = 0
 *   low stock:    0 < stock <= lowStockThreshold
 *   in stock:     stock > lowStockThreshold
 */
export function stockStatus(stock: number, threshold: number): StockStatus {
  if (stock <= 0) return 'out_of_stock';
  if (stock <= threshold) return 'low_stock';
  return 'in_stock';
}

export type AdjustmentRequest = {
  type: ManualMovementType;
  /** STOCK_IN/STOCK_OUT: units to add/remove. ADJUSTMENT: the counted stock. */
  quantity: number;
  /** Optional optimistic check: the stock the admin saw on screen. */
  expectedStock?: number;
};

/**
 * Computes the new stock for a manual movement. Stock can never become
 * negative (there is no backorder rule in this store) and a movement must
 * actually change the stock.
 */
export function planAdjustment(
  currentStock: number,
  request: AdjustmentRequest,
) {
  if (
    request.expectedStock !== undefined &&
    request.expectedStock !== currentStock
  ) {
    throw new ConflictException(
      `Stock changed to ${currentStock} since you opened this product. Review it and try again.`,
    );
  }

  const quantity = request.quantity;
  if (!Number.isSafeInteger(quantity)) {
    throw new BadRequestException('Quantity must be a whole number.');
  }

  let resultingStock: number;
  switch (request.type) {
    case 'STOCK_IN':
      if (quantity < 1 || quantity > MAX_ADJUSTMENT_QUANTITY) {
        throw new BadRequestException(
          `Add between 1 and ${MAX_ADJUSTMENT_QUANTITY} units.`,
        );
      }
      resultingStock = currentStock + quantity;
      if (resultingStock > MAX_STOCK) {
        throw new BadRequestException('Resulting stock is too large.');
      }
      break;
    case 'STOCK_OUT':
      if (quantity < 1 || quantity > MAX_ADJUSTMENT_QUANTITY) {
        throw new BadRequestException(
          `Remove between 1 and ${MAX_ADJUSTMENT_QUANTITY} units.`,
        );
      }
      if (quantity > currentStock) {
        throw new BadRequestException(
          `Cannot remove ${quantity} units: only ${currentStock} in stock.`,
        );
      }
      resultingStock = currentStock - quantity;
      break;
    case 'ADJUSTMENT':
      if (quantity < 0 || quantity > MAX_STOCK) {
        throw new BadRequestException(
          'Counted stock must be zero or a positive whole number.',
        );
      }
      if (quantity === currentStock) {
        throw new BadRequestException(
          'The counted stock is the same as the current stock.',
        );
      }
      resultingStock = quantity;
      break;
    default:
      throw new BadRequestException('Unknown movement type.');
  }

  return {
    previousStock: currentStock,
    resultingStock,
    quantityChange: resultingStock - currentStock,
  };
}
