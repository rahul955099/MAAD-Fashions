import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { parsePagination, toPaginatedResult } from '../common/pagination';
import {
  type AuditLogFilters,
  type LoginHistoryFilters,
  parseBooleanFilter,
  parseCodeFilter,
  parseDateRange,
  parseIdFilter,
  parseSearchTerm,
} from './audit-filters';

export type AuditEntry = {
  action: string;
  targetType?: string;
  targetId?: string | number;
  details?: Prisma.InputJsonValue;
  ipAddress?: string;
};

/** Append-only audit trail of sensitive staff actions. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(actorId: number | null, entry: AuditEntry) {
    try {
      await this.prisma.adminActivityLog.create({
        data: {
          actorId,
          action: entry.action.slice(0, 80),
          targetType: entry.targetType?.slice(0, 40) ?? null,
          targetId:
            entry.targetId === undefined ? null : String(entry.targetId),
          details: entry.details,
          ipAddress: entry.ipAddress?.slice(0, 64) ?? null,
        },
      });
    } catch {
      // Never fail the business action because the audit write failed,
      // but make the failure visible to operators.
      this.logger.error(`Audit log write failed for ${entry.action}`);
    }
  }

  /** Read-only, filterable audit history (newest first). */
  async list(query: AuditLogFilters) {
    const pagination = parsePagination({
      page: query.page ?? '1',
      limit: query.limit ?? '50',
    })!;
    const actorId = parseIdFilter(query.actorId, 'actorId');
    const action = parseCodeFilter(query.action, 'action');
    const targetType = parseCodeFilter(query.targetType, 'targetType');
    const search = parseSearchTerm(query.search);
    const createdAt = parseDateRange(query.from, query.to);

    const where: Prisma.AdminActivityLogWhereInput = {
      ...(actorId ? { actorId } : {}),
      ...(action ? { action } : {}),
      ...(targetType ? { targetType } : {}),
      ...(createdAt ? { createdAt } : {}),
      ...(search
        ? {
            OR: [
              { action: { contains: search, mode: 'insensitive' } },
              { targetId: { equals: search } },
              { actor: { email: { contains: search, mode: 'insensitive' } } },
              { actor: { name: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.adminActivityLog.count({ where }),
      this.prisma.adminActivityLog.findMany({
        where,
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
    ]);

    return toPaginatedResult(items, total, pagination);
  }

  /** Values that actually occur in the log, for filter drop-downs. */
  async filterOptions() {
    const [actions, targetTypes, actors] = await Promise.all([
      this.prisma.adminActivityLog.findMany({
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
      }),
      this.prisma.adminActivityLog.findMany({
        where: { targetType: { not: null } },
        distinct: ['targetType'],
        select: { targetType: true },
        orderBy: { targetType: 'asc' },
      }),
      this.prisma.user.findMany({
        where: { activityLogs: { some: {} } },
        select: { id: true, name: true, email: true, role: true },
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      actions: actions.map((entry) => entry.action),
      targetTypes: targetTypes
        .map((entry) => entry.targetType)
        .filter((value): value is string => Boolean(value)),
      actors,
    };
  }

  /**
   * Login attempts (staff and customers). LoginEvent never stores passwords
   * or tokens; only the fields below are returned.
   */
  async listLogins(query: LoginHistoryFilters) {
    const pagination = parsePagination({
      page: query.page ?? '1',
      limit: query.limit ?? '50',
    })!;
    const userId = parseIdFilter(query.userId, 'userId');
    const success = parseBooleanFilter(query.success, 'success');
    const search = parseSearchTerm(query.search);
    const createdAt = parseDateRange(query.from, query.to);

    const where: Prisma.LoginEventWhereInput = {
      ...(userId ? { userId } : {}),
      ...(success === undefined ? {} : { success }),
      ...(createdAt ? { createdAt } : {}),
      ...(search
        ? {
            OR: [
              { email: { contains: search, mode: 'insensitive' } },
              { ipAddress: { equals: search } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.loginEvent.count({ where }),
      this.prisma.loginEvent.findMany({
        where,
        select: {
          id: true,
          email: true,
          success: true,
          reason: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,
          user: { select: { id: true, name: true, role: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
    ]);

    return toPaginatedResult(items, total, pagination);
  }
}
