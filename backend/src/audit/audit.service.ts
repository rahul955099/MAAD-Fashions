import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PaginationQuery,
  parsePagination,
  toPaginatedResult,
} from '../common/pagination';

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

  async list(query: PaginationQuery & { actorId?: number }) {
    const pagination = parsePagination({
      page: query.page ?? '1',
      limit: query.limit ?? '50',
    })!;
    const where: Prisma.AdminActivityLogWhereInput = query.actorId
      ? { actorId: query.actorId }
      : {};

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
}
