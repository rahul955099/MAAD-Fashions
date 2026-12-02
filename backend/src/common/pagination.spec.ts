import { BadRequestException } from '@nestjs/common';
import {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE,
  MAX_PAGE_LIMIT,
  MAX_SEARCH_LENGTH,
  parsePagination,
  parseSearchTerm,
  toPaginatedResult,
} from './pagination';

describe('parsePagination', () => {
  it('returns null when neither page nor limit is supplied (legacy mode)', () => {
    expect(parsePagination({})).toBeNull();
  });

  it('applies defaults when only one parameter is supplied', () => {
    expect(parsePagination({ page: '3' })).toEqual({
      page: 3,
      limit: DEFAULT_PAGE_LIMIT,
      skip: 2 * DEFAULT_PAGE_LIMIT,
      take: DEFAULT_PAGE_LIMIT,
    });
    expect(parsePagination({ limit: '5' })).toEqual({
      page: 1,
      limit: 5,
      skip: 0,
      take: 5,
    });
  });

  it('accepts custom page and limit values', () => {
    expect(parsePagination({ page: '4', limit: '25' })).toEqual({
      page: 4,
      limit: 25,
      skip: 75,
      take: 25,
    });
  });

  it('trims surrounding whitespace', () => {
    expect(parsePagination({ page: ' 2 ', limit: ' 10 ' })).toMatchObject({
      page: 2,
      limit: 10,
    });
  });

  it('accepts the configured maximums', () => {
    expect(
      parsePagination({
        page: String(MAX_PAGE),
        limit: String(MAX_PAGE_LIMIT),
      }),
    ).toMatchObject({ page: MAX_PAGE, limit: MAX_PAGE_LIMIT });
  });

  it.each([
    ['zero page', { page: '0' }],
    ['negative page', { page: '-1' }],
    ['decimal page', { page: '1.5' }],
    ['non-numeric page', { page: 'abc' }],
    ['empty page', { page: '' }],
    ['exponent page', { page: '1e3' }],
    ['page above maximum', { page: String(MAX_PAGE + 1) }],
    ['zero limit', { limit: '0' }],
    ['negative limit', { limit: '-5' }],
    ['non-numeric limit', { limit: 'ten' }],
    ['limit above maximum', { limit: String(MAX_PAGE_LIMIT + 1) }],
    ['huge limit', { limit: '99999999999999999999' }],
    ['repeated page parameter', { page: ['1', '2'] }],
  ])('rejects %s', (_label, query) => {
    expect(() => parsePagination(query)).toThrow(BadRequestException);
  });
});

describe('parseSearchTerm', () => {
  it('returns undefined for missing or blank values', () => {
    expect(parseSearchTerm(undefined)).toBeUndefined();
    expect(parseSearchTerm('   ')).toBeUndefined();
  });

  it('trims the search value', () => {
    expect(parseSearchTerm('  silk saree ')).toBe('silk saree');
  });

  it('rejects repeated parameters and overly long values', () => {
    expect(() => parseSearchTerm(['a', 'b'])).toThrow(BadRequestException);
    expect(() => parseSearchTerm('x'.repeat(MAX_SEARCH_LENGTH + 1))).toThrow(
      BadRequestException,
    );
  });
});

describe('toPaginatedResult', () => {
  const pagination = { page: 2, limit: 20, skip: 20, take: 20 };

  it('reports total and rounds total pages up', () => {
    expect(toPaginatedResult(['a'], 41, pagination)).toEqual({
      items: ['a'],
      page: 2,
      limit: 20,
      total: 41,
      totalPages: 3,
    });
  });

  it('reports zero pages for an empty result set', () => {
    expect(toPaginatedResult([], 0, pagination)).toEqual({
      items: [],
      page: 2,
      limit: 20,
      total: 0,
      totalPages: 0,
    });
  });
});
