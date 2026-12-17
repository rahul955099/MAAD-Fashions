import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  UseInterceptors,
  applyDecorators,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, tap } from 'rxjs';
import { AuditService } from './audit.service';

export const AUDITED_KEY = 'maad:audited';

export type AuditedMetadata = { action: string; targetType: string };

type AuditedRequest = {
  user?: { sub?: number };
  params?: Record<string, string | undefined>;
  body?: unknown;
  ip?: string;
};

/** Field names only (never values), so the log holds no content or secrets. */
export function changedFieldNames(body: unknown): string[] {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return [];
  return Object.keys(body).slice(0, 40);
}

function resultId(result: unknown): string | number | undefined {
  if (result && typeof result === 'object' && 'id' in result) {
    const id = result.id;
    if (typeof id === 'number' || typeof id === 'string') return id;
  }
  return undefined;
}

/**
 * Writes one AdminActivityLog row after a staff write succeeds. The actor
 * comes from the verified JWT (request.user), the target from the :id route
 * parameter or the created record's id. Failed requests are not logged as
 * changes (they changed nothing).
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditedMetadata | undefined>(
      AUDITED_KEY,
      context.getHandler(),
    );
    if (!meta) return next.handle();

    const request = context.switchToHttp().getRequest<AuditedRequest>();
    return next.handle().pipe(
      tap((result) => {
        const fields = changedFieldNames(request.body);
        void this.audit.record(request.user?.sub ?? null, {
          action: meta.action,
          targetType: meta.targetType,
          targetId: request.params?.id ?? resultId(result),
          details: fields.length ? { fields } : undefined,
          ipAddress: request.ip,
        });
      }),
    );
  }
}

/** Records a successful staff write in the audit log. */
export function Audited(action: string, targetType: string) {
  return applyDecorators(
    SetMetadata(AUDITED_KEY, { action, targetType } satisfies AuditedMetadata),
    UseInterceptors(AuditInterceptor),
  );
}
