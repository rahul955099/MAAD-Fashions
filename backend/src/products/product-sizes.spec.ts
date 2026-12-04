import { BadRequestException } from '@nestjs/common';
import {
  MAX_PRODUCT_SIZES,
  normalizeProductSizes,
  resolveOrderSize,
} from './product-sizes';

describe('normalizeProductSizes', () => {
  it('trims, keeps order and drops case-insensitive duplicates', () => {
    expect(
      normalizeProductSizes([' S ', 'M', 'm', 'Free Size', '2-3Y', 'S']),
    ).toEqual(['S', 'M', 'Free Size', '2-3Y']);
  });

  it('treats a missing list as no sizes', () => {
    expect(normalizeProductSizes(undefined)).toEqual([]);
    expect(normalizeProductSizes(null)).toEqual([]);
    expect(normalizeProductSizes([])).toEqual([]);
  });

  it.each([
    ['not a list', 'S,M'],
    ['an empty entry', ['S', ' ']],
    ['a non-string entry', ['S', 4]],
    ['a too-long entry', ['x'.repeat(21)]],
    ['unsupported characters', ['<b>M</b>']],
    [
      'more than the maximum',
      Array.from({ length: MAX_PRODUCT_SIZES + 1 }, (_, i) => `S${i}`),
    ],
  ])('rejects %s', (_, value) => {
    expect(() => normalizeProductSizes(value)).toThrow(BadRequestException);
  });
});

describe('resolveOrderSize', () => {
  const offered = ['S', 'M', 'XL'];

  it('accepts an offered size and stores the product spelling', () => {
    expect(resolveOrderSize(offered, ' xl ')).toEqual({
      size: 'XL',
      issue: null,
    });
  });

  it('requires a size when the product has sizes', () => {
    for (const requested of [undefined, null, '', '  ']) {
      expect(resolveOrderSize(offered, requested)).toEqual({
        size: null,
        issue: 'Choose a size for this product.',
      });
    }
  });

  it('rejects a size the product is not offered in', () => {
    expect(resolveOrderSize(offered, 'XXL')).toEqual({
      size: null,
      issue: 'Size XXL is not available for this product.',
    });
  });

  it('ignores any size for a product without sizes', () => {
    for (const sizes of [[], null, undefined]) {
      expect(resolveOrderSize(sizes, 'M')).toEqual({ size: null, issue: null });
    }
  });
});
