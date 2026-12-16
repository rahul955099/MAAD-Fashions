import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import { STAFF_ROLES } from '../auth/permissions';
import { undeliveredLinksAllowed } from '../auth/link-delivery';
import { generateSetupToken } from '../auth/setup-token';
import { canonicalFrontendUrl } from '../config/frontend-origins';
import { UserRole } from '../generated/prisma/enums';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildSetupLinkEmail } from './invitation-helpers';

const INVITE_VALID_MINUTES = 72 * 60;

const MEMBER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
  resetPasswordExpires: true,
} as const;

type MemberRow = {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  resetPasswordExpires: Date | null;
};

function presentMember(member: MemberRow) {
  const { resetPasswordExpires, ...rest } = member;
  return {
    ...rest,
    invitationPending: Boolean(
      resetPasswordExpires && resetPasswordExpires > new Date(),
    ),
  };
}

export function setupUrl(token: string, env = process.env) {
  // Canonical (first) FRONTEND_URL origin, also when it lists several.
  const base = canonicalFrontendUrl(env);
  // Token in the fragment: never sent to servers or written to access logs.
  return `${base}/admin/setup-account#token=${token}`;
}

/**
 * Owner-only management of the staff team. The controller restricts access
 * with admin.manage (held only by SUPER_ADMIN); this service adds the
 * business rules: the owner account is never changed here, nobody changes
 * their own access, and ownership moves only through transferOwnership.
 */
@Injectable()
export class AdminTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  async list() {
    const members = await this.prisma.user.findMany({
      where: { role: { in: [...STAFF_ROLES] as UserRole[] } },
      select: MEMBER_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return members.map(presentMember);
  }

  // Inviting new team members lives in AdminInvitationService: an
  // invitation never creates or upgrades an account before acceptance.

  /**
   * A new one-time setup link for an existing team member.
   *
   * Local development and tests return the link so the owner can copy it.
   * Everywhere else (fails closed, see undeliveredLinksAllowed) the link is
   * only e-mailed to the member and never returned: the owner never sees a
   * link that sets another person's password. Without a working e-mail
   * provider nothing changes and the request is refused.
   */
  async reissueInvite(actorId: number, id: number, ipAddress?: string) {
    const target = await this.findManageableMember(actorId, id);
    const emailOnly = !undeliveredLinksAllowed();
    if (emailOnly && this.mail.provider !== 'resend') {
      throw new ServiceUnavailableException(
        'E-mail is not configured, so a new setup link cannot be sent. Nothing was changed.',
      );
    }
    const setup = generateSetupToken(INVITE_VALID_MINUTES);
    const member = await this.prisma.user.update({
      where: { id },
      data: {
        resetPasswordToken: setup.tokenHash,
        resetPasswordExpires: setup.expiresAt,
      },
      select: MEMBER_SELECT,
    });
    await this.audit.record(actorId, {
      action: 'TEAM_MEMBER_SETUP_LINK_REISSUED',
      targetType: 'User',
      targetId: id,
      ipAddress,
      details: { delivery: emailOnly ? 'email' : 'copy_link' },
    });
    if (!emailOnly) {
      return {
        member: presentMember(member),
        emailSent: false,
        setupUrl: setupUrl(setup.token),
        expiresAt: setup.expiresAt,
      };
    }

    const sent = await this.mail.send(
      buildSetupLinkEmail({
        to: target.email,
        name: target.name,
        link: setupUrl(setup.token),
        validMinutes: INVITE_VALID_MINUTES,
      }),
    );
    if (!sent) {
      // Only this token is cleared; the member's password is unchanged.
      await this.prisma.user.updateMany({
        where: { id, resetPasswordToken: setup.tokenHash },
        data: { resetPasswordToken: null, resetPasswordExpires: null },
      });
      await this.audit.record(actorId, {
        action: 'TEAM_MEMBER_SETUP_EMAIL_FAILED',
        targetType: 'User',
        targetId: id,
        ipAddress,
      });
      throw new ServiceUnavailableException(
        'The setup e-mail could not be sent. Any earlier link no longer works; try again later.',
      );
    }
    return {
      member: presentMember(member),
      emailSent: true,
      expiresAt: setup.expiresAt,
    };
  }

  async setActive(
    actorId: number,
    id: number,
    isActive: boolean,
    ipAddress?: string,
  ) {
    await this.findManageableMember(actorId, id);
    const member = await this.prisma.user.update({
      where: { id },
      data: { isActive, tokenVersion: { increment: 1 } },
      select: MEMBER_SELECT,
    });
    await this.audit.record(actorId, {
      action: isActive ? 'ADMIN_REACTIVATED' : 'ADMIN_SUSPENDED',
      targetType: 'User',
      targetId: id,
      ipAddress,
    });
    return presentMember(member);
  }

  /** Removes staff access (the account stays as a customer account). */
  async removeAccess(actorId: number, id: number, ipAddress?: string) {
    const current = await this.findManageableMember(actorId, id);
    await this.prisma.user.update({
      where: { id },
      data: {
        role: 'CUSTOMER',
        resetPasswordToken: null,
        resetPasswordExpires: null,
        tokenVersion: { increment: 1 },
      },
    });
    await this.audit.record(actorId, {
      action: 'TEAM_MEMBER_ACCESS_REMOVED',
      targetType: 'User',
      targetId: id,
      details: { previousRole: current.role },
      ipAddress,
    });
    return { success: true, message: 'Team access removed.' };
  }

  /**
   * Hands the owner (SUPER_ADMIN) role to an existing, active ADMIN.
   *
   * The current owner must re-enter their password. One transaction locks
   * both accounts, demotes the current owner to ADMIN and promotes the new
   * owner, so there is never a moment with two owners or none. The database
   * enforces the same rule (single-owner index and a commit-time check).
   * Both accounts keep their IDs, orders and history; both are signed out
   * everywhere and must sign in again.
   */
  async transferOwnership(
    actorId: number,
    input: { newOwnerId: number; currentPassword: string },
    ipAddress?: string,
  ) {
    const newOwnerId = input.newOwnerId;
    if (newOwnerId === actorId) {
      throw new BadRequestException(
        'Choose another administrator to become the owner.',
      );
    }

    const owner = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { role: true, isActive: true, passwordHash: true },
    });
    if (!owner || owner.role !== 'SUPER_ADMIN' || !owner.isActive) {
      throw new ForbiddenException(
        'Only the store owner can transfer ownership.',
      );
    }
    const passwordMatches = await bcrypt.compare(
      input.currentPassword,
      owner.passwordHash,
    );
    if (!passwordMatches) {
      await this.audit.record(actorId, {
        action: 'OWNERSHIP_TRANSFER_REAUTH_FAILED',
        targetType: 'User',
        targetId: newOwnerId,
        ipAddress,
      });
      // 400, not 401: the owner's session itself is still valid.
      throw new BadRequestException(
        'Your password is incorrect. Ownership was not transferred.',
      );
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<
          { id: number; role: string; isActive: boolean }[]
        >`
          SELECT id, role::text AS role, "isActive" FROM "User"
          WHERE id IN (${actorId}, ${newOwnerId})
          ORDER BY id
          FOR UPDATE`;
        const current = locked.find((row) => row.id === actorId);
        const target = locked.find((row) => row.id === newOwnerId);
        if (!current || current.role !== 'SUPER_ADMIN' || !current.isActive) {
          throw new ForbiddenException(
            'Only the store owner can transfer ownership.',
          );
        }
        if (!target || target.role !== 'ADMIN') {
          throw new NotFoundException(
            'Choose an existing administrator to become the owner.',
          );
        }
        if (!target.isActive) {
          throw new BadRequestException(
            'This administrator is suspended. Reactivate them first.',
          );
        }

        // Tells the database trigger this demotion is part of a transfer
        // (transaction-local; it ends with this transaction).
        await tx.$queryRaw`SELECT set_config('maad.ownership_transfer', 'on', true)`;
        await tx.user.update({
          where: { id: actorId },
          data: { role: 'ADMIN', tokenVersion: { increment: 1 } },
        });
        await tx.user.update({
          where: { id: newOwnerId },
          data: {
            role: 'SUPER_ADMIN',
            tokenVersion: { increment: 1 },
            // No pending setup link may survive on the owner account.
            resetPasswordToken: null,
            resetPasswordExpires: null,
          },
        });
        await tx.adminActivityLog.create({
          data: {
            actorId,
            action: 'OWNERSHIP_TRANSFERRED',
            targetType: 'User',
            targetId: String(newOwnerId),
            details: { previousOwnerId: actorId, newOwnerId },
            ipAddress: ipAddress?.slice(0, 64) ?? null,
          },
        });
      });
    } catch (error) {
      if (error instanceof Error && 'getStatus' in error) throw error;
      throw new ConflictException(
        'Ownership could not be transferred. Nothing was changed; please try again.',
      );
    }

    return {
      success: true,
      previousOwnerId: actorId,
      newOwnerId,
      message:
        'Ownership transferred. You are now an administrator. Both of you must sign in again.',
    };
  }

  private async findManageableMember(actorId: number, id: number) {
    if (actorId === id) {
      throw new ForbiddenException('You cannot change your own access.');
    }
    const member = await this.prisma.user.findUnique({
      where: { id },
      select: MEMBER_SELECT,
    });
    if (!member || member.role === 'CUSTOMER') {
      throw new NotFoundException('Team member not found.');
    }
    if (member.role === 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'The owner account cannot be changed here. Transfer ownership first.',
      );
    }
    return member;
  }
}
