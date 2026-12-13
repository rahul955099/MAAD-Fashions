import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuditService } from '../audit/audit.service';
import {
  currentGrantedPermissions,
  ASSIGNABLE_TEAM_ROLES,
  effectivePermissions,
  isStaffRole,
  normalizeGrantedPermissions,
  type StaffRole,
} from '../auth/permissions';
import { generateSetupToken, hashSetupToken } from '../auth/setup-token';
import { undeliveredLinksAllowed } from '../auth/link-delivery';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  INVITATION_VALID_HOURS,
  MAX_INVITATION_SENDS,
  RESEND_COOLDOWN_SECONDS,
  buildInvitationEmail,
  effectiveInvitationStatus,
  invitationUrl,
} from './invitation-helpers';

const INVITATION_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  permissions: true,
  status: true,
  expiresAt: true,
  deliveredByEmail: true,
  sendCount: true,
  lastSentAt: true,
  acceptedAt: true,
  revokedAt: true,
  declinedAt: true,
  createdAt: true,
  invitedBy: { select: { id: true, name: true } },
  acceptedUser: { select: { id: true, name: true } },
} as const;

type InvitationRow = {
  id: number;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  status: string;
  expiresAt: Date;
  deliveredByEmail: boolean;
  sendCount: number;
  lastSentAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  declinedAt: Date | null;
  createdAt: Date;
  invitedBy?: { id: number; name: string } | null;
  acceptedUser?: { id: number; name: string } | null;
};

/**
 * Explicit allow-list of fields: never the token hash or activeEmail, even
 * if a query ever selects more than INVITATION_SELECT.
 */
function presentInvitation(row: InvitationRow, now = new Date()) {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    permissions: currentGrantedPermissions(row.permissions),
    expiresAt: row.expiresAt,
    deliveredByEmail: row.deliveredByEmail,
    sendCount: row.sendCount,
    lastSentAt: row.lastSentAt,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
    declinedAt: row.declinedAt,
    createdAt: row.createdAt,
    invitedBy: row.invitedBy ?? null,
    acceptedUser: row.acceptedUser ?? null,
    status: effectiveInvitationStatus(row, now),
    effectivePermissions: effectivePermissions(row.role, row.permissions),
    resendsLeft: Math.max(0, MAX_INVITATION_SENDS - row.sendCount),
  };
}

function isUniqueViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

const INVALID_LINK =
  'This invitation link is invalid. Ask the store owner for a new invitation.';

/**
 * An existing (customer) account may only be upgraded through a link that
 * reached the invited mailbox through the verified e-mail provider. A link
 * the owner copied by hand proves nothing about who controls that mailbox.
 */
const EMAIL_DELIVERY_REQUIRED =
  'This email already has a customer account. The invitation must be delivered by email before it can be accepted. Ask the store owner to resend it.';

/** Production: every invitation must prove mailbox ownership. */
const EMAIL_DELIVERY_REQUIRED_NEW =
  'This invitation must be delivered by email before it can be accepted. Ask the store owner to resend it.';

/**
 * Owner copy links exist only for local development and tests, where no
 * real e-mail provider runs. In production an invitation can be opened and
 * accepted only through a link the e-mail provider delivered, so accepting
 * always proves control of the invited mailbox.
 */
function copyLinksAllowed(): boolean {
  return undeliveredLinksAllowed();
}

/**
 * Staff invitations, managed by the Super Admin only.
 *
 * Security model:
 *  - An invitation creates no account and changes no existing account. Staff
 *    access exists only after the invitee accepts the one-time link, which
 *    proves they control the invited mailbox.
 *  - Only the SHA-256 hash of the token is stored; a resend replaces it, so
 *    the previous link stops working.
 *  - SUPER_ADMIN (and CUSTOMER) can never be invited: DTO, service and a
 *    database CHECK constraint each refuse it.
 *  - Acceptance runs in one transaction with row locks, so a link can be used
 *    once even when two requests arrive together.
 *  - An existing customer account is upgraded only through a link that was
 *    delivered by the verified e-mail provider (deliveredByEmail). Owner
 *    copy links never upgrade an existing account, and are never shown for
 *    an e-mail that already has an account.
 *  - In production there are no copy links at all: every invitation must be
 *    delivered by e-mail before it can be previewed or accepted.
 *  - The invitee can decline; a declined link can never be used again.
 */
@Injectable()
export class AdminInvitationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  // ------------------------------------------------------------------
  // Owner actions
  // ------------------------------------------------------------------

  async list() {
    const rows = await this.prisma.adminInvitation.findMany({
      select: INVITATION_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    const now = new Date();
    return rows.map((row) => presentInvitation(row, now));
  }

  async invite(
    actorId: number,
    input: {
      name: string;
      email: string;
      role: string;
      permissions?: string[];
    },
    ipAddress?: string,
  ) {
    await this.assertOwner(actorId);
    const role = this.assertAssignableRole(input.role);
    const permissions = this.normalizePermissions(input.permissions);
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();

    // Inviting never touches an existing account. A customer keeps their
    // current access until they accept; existing staff cannot be invited.
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { role: true },
    });
    if (existingUser && isStaffRole(existingUser.role)) {
      throw new ConflictException(
        'This email already belongs to a team member.',
      );
    }

    const setup = generateSetupToken(INVITATION_VALID_HOURS * 60);
    let invitation: InvitationRow;
    try {
      invitation = await this.prisma.$transaction(async (tx) => {
        // A pending invitation past its expiry no longer blocks a new one.
        await tx.adminInvitation.updateMany({
          where: { activeEmail: email, expiresAt: { lte: new Date() } },
          data: { status: 'EXPIRED', activeEmail: null },
        });
        return tx.adminInvitation.create({
          data: {
            email,
            activeEmail: email,
            name,
            role: role,
            permissions,
            tokenHash: setup.tokenHash,
            expiresAt: setup.expiresAt,
            invitedById: actorId,
          },
          select: INVITATION_SELECT,
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A pending invitation already exists for this email. Resend or revoke it instead.',
        );
      }
      throw error;
    }

    await this.audit.record(actorId, {
      action: 'INVITATION_CREATED',
      targetType: 'AdminInvitation',
      targetId: invitation.id,
      details: { email, role, permissions },
      ipAddress,
    });

    const delivery = await this.deliver(actorId, invitation, setup, {
      existingAccount: Boolean(existingUser),
      ipAddress,
    });
    return {
      invitation: presentInvitation(delivery.invitation),
      ...delivery.result,
    };
  }

  async resend(actorId: number, id: number, ipAddress?: string) {
    await this.assertOwner(actorId);
    const current = await this.prisma.adminInvitation.findUnique({
      where: { id },
      select: INVITATION_SELECT,
    });
    if (!current) {
      throw new NotFoundException('Invitation not found.');
    }
    if (current.status !== 'PENDING' && current.status !== 'EXPIRED') {
      throw new ConflictException(
        `This invitation was ${current.status.toLowerCase()} and cannot be resent.`,
      );
    }
    if (current.sendCount >= MAX_INVITATION_SENDS) {
      throw new HttpException(
        'This invitation has been sent the maximum number of times. Revoke it and create a new one.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (
      Date.now() - current.lastSentAt.getTime() <
      RESEND_COOLDOWN_SECONDS * 1000
    ) {
      throw new HttpException(
        'Please wait a minute before sending this invitation again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const existingUser = await this.prisma.user.findUnique({
      where: { email: current.email },
      select: { role: true },
    });
    if (existingUser && isStaffRole(existingUser.role)) {
      throw new ConflictException(
        'This email already belongs to a team member.',
      );
    }

    // New token: the previous link stops working immediately.
    const setup = generateSetupToken(INVITATION_VALID_HOURS * 60);
    let updated: { count: number };
    try {
      updated = await this.prisma.adminInvitation.updateMany({
        where: {
          id,
          status: { in: ['PENDING', 'EXPIRED'] },
          sendCount: current.sendCount,
        },
        data: {
          status: 'PENDING',
          activeEmail: current.email,
          tokenHash: setup.tokenHash,
          expiresAt: setup.expiresAt,
          // Unknown until the new link is actually delivered.
          deliveredByEmail: false,
          sendCount: { increment: 1 },
          lastSentAt: new Date(),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Another pending invitation exists for this email.',
        );
      }
      throw error;
    }
    if (updated.count !== 1) {
      throw new ConflictException(
        'This invitation changed in the meantime. Refresh and try again.',
      );
    }

    const invitation = await this.prisma.adminInvitation.findUniqueOrThrow({
      where: { id },
      select: INVITATION_SELECT,
    });
    await this.audit.record(actorId, {
      action: 'INVITATION_RESENT',
      targetType: 'AdminInvitation',
      targetId: id,
      details: { email: invitation.email, sendCount: invitation.sendCount },
      ipAddress,
    });
    const delivery = await this.deliver(actorId, invitation, setup, {
      existingAccount: Boolean(existingUser),
      ipAddress,
    });
    return {
      invitation: presentInvitation(delivery.invitation),
      ...delivery.result,
    };
  }

  async revoke(actorId: number, id: number, ipAddress?: string) {
    await this.assertOwner(actorId);
    const updated = await this.prisma.adminInvitation.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'REVOKED', activeEmail: null, revokedAt: new Date() },
    });
    if (updated.count !== 1) {
      const exists = await this.prisma.adminInvitation.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!exists) {
        throw new NotFoundException('Invitation not found.');
      }
      throw new ConflictException('Only a pending invitation can be revoked.');
    }
    const invitation = await this.prisma.adminInvitation.findUniqueOrThrow({
      where: { id },
      select: INVITATION_SELECT,
    });
    await this.audit.record(actorId, {
      action: 'INVITATION_REVOKED',
      targetType: 'AdminInvitation',
      targetId: id,
      details: { email: invitation.email },
      ipAddress,
    });
    return presentInvitation(invitation);
  }

  // ------------------------------------------------------------------
  // Invitee actions (public, token-based)
  // ------------------------------------------------------------------

  /**
   * The invitee turns the invitation down. Works with any usable link, needs
   * no account, and changes no account. The link can never be used again;
   * the owner may send a new invitation later.
   */
  async decline(token: string, ipAddress?: string) {
    const now = new Date();
    const invitation = await this.prisma.adminInvitation.findUnique({
      where: { tokenHash: hashSetupToken(token) },
      select: { id: true, email: true, status: true, expiresAt: true },
    });
    if (!invitation) {
      throw new BadRequestException(INVALID_LINK);
    }
    this.assertUsable(invitation);
    // Conditional update: a concurrent accept, revoke or decline wins once.
    const updated = await this.prisma.adminInvitation.updateMany({
      where: {
        id: invitation.id,
        tokenHash: hashSetupToken(token),
        status: 'PENDING',
        expiresAt: { gt: now },
      },
      data: { status: 'DECLINED', activeEmail: null, declinedAt: now },
    });
    if (updated.count !== 1) {
      throw new BadRequestException(
        'This invitation can no longer be declined.',
      );
    }
    await this.audit.record(null, {
      action: 'INVITATION_DECLINED',
      targetType: 'AdminInvitation',
      targetId: invitation.id,
      details: { email: invitation.email },
      ipAddress,
    });
    return { declined: true };
  }

  /** What the link is for, so the invitee can check before setting a password. */
  async preview(token: string) {
    const invitation = await this.prisma.adminInvitation.findUnique({
      where: { tokenHash: hashSetupToken(token) },
      select: INVITATION_SELECT,
    });
    if (!invitation) {
      throw new BadRequestException(INVALID_LINK);
    }
    this.assertUsable(invitation);
    const account = await this.prisma.user.findUnique({
      where: { email: invitation.email },
      select: { id: true },
    });
    if (account && !invitation.deliveredByEmail) {
      throw new ForbiddenException(EMAIL_DELIVERY_REQUIRED);
    }
    if (!invitation.deliveredByEmail && !copyLinksAllowed()) {
      throw new ForbiddenException(EMAIL_DELIVERY_REQUIRED_NEW);
    }
    return {
      email: invitation.email,
      name: invitation.name,
      role: invitation.role,
      permissions: effectivePermissions(
        invitation.role,
        invitation.permissions,
      ),
      expiresAt: invitation.expiresAt,
      existingAccount: Boolean(account),
    };
  }

  /**
   * Accepts the invitation: creates the staff account, or upgrades the
   * invitee's existing customer account, with the password chosen now.
   * One transaction, with the invitation and user rows locked.
   */
  async accept(token: string, password: string, ipAddress?: string) {
    const tokenHash = hashSetupToken(token);
    // Hash before the transaction so row locks are held briefly.
    const passwordHash = await bcrypt.hash(password, 12);

    let result: {
      userId: number;
      email: string;
      role: string;
      upgraded: boolean;
    };
    try {
      result = await this.prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM "AdminInvitation" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`;
        if (locked.length === 0) {
          throw new BadRequestException(INVALID_LINK);
        }
        const invitation = await tx.adminInvitation.findUniqueOrThrow({
          where: { id: locked[0].id },
          select: INVITATION_SELECT,
        });
        this.assertUsable(invitation);

        // Re-check the stored grant at acceptance time (defence in depth).
        const role = this.assertAssignableRole(invitation.role);
        const permissions = this.normalizePermissions(invitation.permissions);

        const lockedUser = await tx.$queryRaw<{ id: number }[]>`
          SELECT id FROM "User" WHERE email = ${invitation.email} FOR UPDATE`;

        let userId: number;
        let upgraded = false;
        if (lockedUser.length > 0) {
          const user = await tx.user.findUniqueOrThrow({
            where: { id: lockedUser[0].id },
            select: { id: true, role: true, isActive: true },
          });
          if (isStaffRole(user.role)) {
            throw new ConflictException(
              'This email already belongs to a team member.',
            );
          }
          if (!user.isActive) {
            throw new ForbiddenException(
              'This account is suspended. Contact the store owner.',
            );
          }
          // Never upgrade an existing account through an owner copy link.
          if (!invitation.deliveredByEmail) {
            throw new ForbiddenException(EMAIL_DELIVERY_REQUIRED);
          }
          await tx.user.update({
            where: { id: user.id },
            data: {
              role: role,
              permissions,
              passwordHash,
              // Ends every existing session of the customer account.
              tokenVersion: { increment: 1 },
              resetPasswordToken: null,
              resetPasswordExpires: null,
              passwordResetTokenHash: null,
              passwordResetExpiresAt: null,
            },
          });
          userId = user.id;
          upgraded = true;
        } else {
          if (!invitation.deliveredByEmail && !copyLinksAllowed()) {
            throw new ForbiddenException(EMAIL_DELIVERY_REQUIRED_NEW);
          }
          const created = await tx.user.create({
            data: {
              name: invitation.name,
              email: invitation.email,
              passwordHash,
              role: role,
              permissions,
              isActive: true,
            },
            select: { id: true },
          });
          userId = created.id;
        }

        await tx.adminInvitation.update({
          where: { id: invitation.id },
          data: {
            status: 'ACCEPTED',
            activeEmail: null,
            acceptedAt: new Date(),
            acceptedUserId: userId,
          },
        });
        await tx.adminActivityLog.create({
          data: {
            actorId: userId,
            action: 'INVITATION_ACCEPTED',
            targetType: 'AdminInvitation',
            targetId: String(invitation.id),
            details: {
              email: invitation.email,
              role,
              upgradedExistingAccount: upgraded,
            },
            ipAddress: ipAddress?.slice(0, 64) ?? null,
          },
        });
        return { userId, email: invitation.email, role, upgraded };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'This invitation could not be accepted. Please try again.',
        );
      }
      throw error;
    }

    return {
      message: 'Your admin account is ready. You can now sign in.',
      email: result.email,
      role: result.role,
    };
  }

  // ------------------------------------------------------------------
  // Internals
  // ------------------------------------------------------------------

  /**
   * Sends the link by e-mail through Resend and records a successful
   * delivery on the invitation (only for the token that was sent). When real
   * delivery is not available (no provider, the development `log` provider,
   * or a failed send) outside production the owner gets the link once to
   * pass on personally, except when the e-mail already has an account. In
   * production no link is ever returned: the invitation waits until a resend
   * is delivered by e-mail.
   * The token is never written to any log.
   */
  private async deliver(
    actorId: number,
    invitation: InvitationRow,
    setup: { token: string; tokenHash: string },
    options: { existingAccount: boolean; ipAddress?: string },
  ): Promise<{
    invitation: InvitationRow;
    result: {
      emailSent: boolean;
      expiresAt: Date;
      /** Owner copy link: only for an e-mail without an account. */
      setupUrl?: string;
      /** Existing account: only a delivered e-mail can complete it. */
      requiresEmailDelivery?: boolean;
    };
  }> {
    const link = invitationUrl(setup.token);
    let failure: string | null = null;

    if (this.mail.provider !== 'resend') {
      failure = 'email_not_configured';
    } else {
      const sent = await this.mail.send(
        buildInvitationEmail({
          to: invitation.email,
          name: invitation.name,
          role: invitation.role,
          link,
        }),
      );
      if (!sent) failure = 'send_failed';
    }

    let current = invitation;
    if (!failure) {
      // Bound to this token: a later resend (new token) clears it again.
      await this.prisma.adminInvitation.updateMany({
        where: { id: invitation.id, tokenHash: setup.tokenHash },
        data: { deliveredByEmail: true },
      });
      current = { ...invitation, deliveredByEmail: true };
    }

    await this.audit.record(actorId, {
      action: failure ? 'INVITATION_EMAIL_FAILED' : 'INVITATION_SENT',
      targetType: 'AdminInvitation',
      targetId: invitation.id,
      details: failure
        ? {
            email: invitation.email,
            reason: failure,
            existingAccount: options.existingAccount,
          }
        : { email: invitation.email },
      ipAddress: options.ipAddress,
    });

    if (!failure) {
      return {
        invitation: current,
        result: { emailSent: true, expiresAt: invitation.expiresAt },
      };
    }
    if (options.existingAccount || !copyLinksAllowed()) {
      return {
        invitation: current,
        result: {
          emailSent: false,
          requiresEmailDelivery: true,
          expiresAt: invitation.expiresAt,
        },
      };
    }
    return {
      invitation: current,
      result: {
        emailSent: false,
        setupUrl: link,
        expiresAt: invitation.expiresAt,
      },
    };
  }

  private assertUsable(invitation: { status: string; expiresAt: Date }) {
    switch (effectiveInvitationStatus(invitation)) {
      case 'PENDING':
        return;
      case 'EXPIRED':
        throw new BadRequestException(
          'This invitation has expired. Ask the store owner to send a new one.',
        );
      case 'REVOKED':
        throw new BadRequestException('This invitation was revoked.');
      case 'DECLINED':
        throw new BadRequestException('This invitation was declined.');
      case 'ACCEPTED':
        throw new BadRequestException(
          'This invitation has already been used. Sign in instead.',
        );
    }
  }

  /** Defence in depth: the controller already requires admin.manage. */
  private async assertOwner(actorId: number) {
    const actor = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: { role: true, isActive: true },
    });
    if (!actor || actor.role !== 'SUPER_ADMIN' || !actor.isActive) {
      throw new ForbiddenException(
        'Only the store owner can manage invitations.',
      );
    }
  }

  private assertAssignableRole(role: string): StaffRole {
    if (!(ASSIGNABLE_TEAM_ROLES as readonly string[]).includes(role)) {
      throw new ForbiddenException('This role cannot be assigned.');
    }
    return role as StaffRole;
  }

  private normalizePermissions(values?: string[]) {
    try {
      return normalizeGrantedPermissions(values ?? []);
    } catch (error) {
      throw new ForbiddenException((error as Error).message);
    }
  }
}
