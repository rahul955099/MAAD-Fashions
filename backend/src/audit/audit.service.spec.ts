import { BadRequestException } from '@nestjs/common';
import { AuditService } from './audit.service';
import {
  parseBooleanFilter,
  parseCodeFilter,
  parseDateRange,
  parseIdFilter,
} from './audit-filters';

describe('audit filters', () => {
  it('parses inclusive UTC date ranges', () => {
    expect(parseDateRange('2026-12-01', '2026-12-02')).toEqual({
      gte: new Date('2026-12-01T00:00:00.000Z'),
      lte: new Date('2026-12-02T23:59:59.999Z'),
    });
    expect(parseDateRange(undefined, undefined)).toBeUndefined();
  });

  it.each([
    ['2026-13-01', undefined],
    ['2026-02-30', undefined],
    ['yesterday', undefined],
    ['2026-12-05', '2026-12-01'],
  ])('rejects invalid range %s..%s', (from, to) => {
    expect(() => parseDateRange(from, to)).toThrow(BadRequestException);
  });

  it('validates ids, codes and booleans', () => {
    expect(parseIdFilter('12', 'actorId')).toBe(12);
    expect(() => parseIdFilter('0', 'actorId')).toThrow(BadRequestException);
    expect(() => parseIdFilter('1;drop', 'actorId')).toThrow(
      BadRequestException,
    );
    expect(parseCodeFilter('TEAM_MEMBER_INVITED', 'action')).toBe(
      'TEAM_MEMBER_INVITED',
    );
    expect(() => parseCodeFilter("x' OR 1=1", 'action')).toThrow(
      BadRequestException,
    );
    expect(parseBooleanFilter('false', 'success')).toBe(false);
    expect(() => parseBooleanFilter('yes', 'success')).toThrow(
      BadRequestException,
    );
    expect(() => parseCodeFilter(['a', 'b'], 'action')).toThrow(
      BadRequestException,
    );
  });
});

describe('AuditService', () => {
  const prisma = {
    adminActivityLog: {
      create: jest.fn(),
      count: jest.fn(),
      findMany: jest.fn(),
    },
    loginEvent: { count: jest.fn(), findMany: jest.fn() },
    user: { findMany: jest.fn() },
  };
  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuditService(prisma as never);
  });

  it('applies audit filters and pagination', async () => {
    prisma.adminActivityLog.count.mockResolvedValue(1);
    prisma.adminActivityLog.findMany.mockResolvedValue([{ id: 1 }]);

    const result = await service.list({
      page: '2',
      limit: '10',
      actorId: '4',
      action: 'TEAM_MEMBER_INVITED',
      targetType: 'User',
      from: '2026-12-01',
    });

    const args = (
      prisma.adminActivityLog.findMany.mock.calls as unknown[][]
    )[0][0] as {
      where: Record<string, unknown>;
      skip: number;
      take: number;
    };
    expect(args.where).toEqual({
      actorId: 4,
      action: 'TEAM_MEMBER_INVITED',
      targetType: 'User',
      createdAt: { gte: new Date('2026-12-01T00:00:00.000Z') },
    });
    expect(args.skip).toBe(10);
    expect(args.take).toBe(10);
    expect(result).toEqual({
      items: [{ id: 1 }],
      page: 2,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
  });

  it('returns login history without any secret fields', async () => {
    prisma.loginEvent.count.mockResolvedValue(0);
    prisma.loginEvent.findMany.mockResolvedValue([]);

    await service.listLogins({ success: 'false', search: 'ops@x.in' });

    const args = (
      prisma.loginEvent.findMany.mock.calls as unknown[][]
    )[0][0] as {
      where: Record<string, unknown>;
      select: Record<string, unknown>;
    };
    expect(args.where).toMatchObject({ success: false });
    expect(Object.keys(args.select).sort()).toEqual(
      [
        'createdAt',
        'email',
        'id',
        'ipAddress',
        'reason',
        'success',
        'user',
        'userAgent',
      ].sort(),
    );
    expect(args.select.user).toEqual({
      select: { id: true, name: true, role: true },
    });
  });

  it('rejects malformed login filters', async () => {
    await expect(
      service.listLogins({ from: '2026-12-09', to: '2026-12-01' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.loginEvent.findMany).not.toHaveBeenCalled();
  });
});
