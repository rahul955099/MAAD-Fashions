import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { undeliveredLinksAllowed } from './link-delivery';
import { isStaffRole } from './permissions';
import { hashSetupToken } from './setup-token';

const INVALID_LINK =
  'This Super Admin setup link is invalid or has expired. Run the setup command again to get a new link.';
const EMAIL_DELIVERY_REQUIRED =
  'This setup link was not delivered by email, so it cannot be used here. Run the setup command with email configured.';
export const CONVERSION_REQUIRED =
  'This email already has a customer account. Confirm that this account should become the Super Admin account.';

export const NO_OPEN_CLAIM =
  'There is no open Super Admin claim for this account, or it has expired. Run the setup command with --claim-existing-account again.';
export const CLAIM_CONFIRMATION_REQUIRED =
  'Confirm that this customer account becomes the Super Admin account.';
export const CLAIM_WRONG_PASSWORD =
  'The current password is incorrect. For safety the claim was cancelled. Run the setup command with --claim-existing-account again.';
export const CLAIM_SAME_PASSWORD =
  'Choose a new password that is different from your current password.';

/**
 * Outside local development and tests a setup link works only if the e-mail
 * provider delivered it, which proves control of the mailbox. Fails closed:
 * see undeliveredLinksAllowed().
 */
function printedLinksAllowed(): boolean {
  return undeliveredLinksAllowed();
}

type ClaimRow = {
  id: number;
  email: string;
  expiresAt: Date;
};

type SetupRow = {
  id: number;
  email: string;
  status: string;
  expiresAt: Date;
  deliveredByEmail: boolean;
};

/**
 * Completes a Super Admin setup request created by the backend-only
 * bootstrap script (scripts/bootstrap-super-admin.cjs). There is no API that
 * creates a request: without database access nobody can start one.
 *
 *  - The token is single use: only its SHA-256 hash is stored, and the
 *    request is marked COMPLETED in the same transaction as the account
 *    change, with the rows locked.
 *  - Nothing about any account changes before the link is used.
 *  - An existing customer account is converted only when the owner
 *    explicitly confirms it on the setup page.
 *  - At most one Super Admin exists (also enforced by a database trigger).
 *  - Every completion is written to the admin activity log.
 *
 * Account claim (claim / claimStatus): for an EXISTING customer account when
 * e-mail cannot be used. The script (--claim-existing-account) opens a short
 * claim for one account id; there is no token. Only that account, signed in
 * AND re-entering its current password, can complete it, so the owner proves
 * both server access (to open it) and account ownership (to finish it). One
 * wrong password cancels the claim. The account keeps its id and data; its
 * password is replaced and every earlier session ends.
 */
@Injectable()
export class SuperAdminSetupService {
  constructor(private readonly prisma: PrismaService) {}

  /** What the link is for, so the owner can check before choosing a password. */
  async preview(token: string) {
    const setup = await this.prisma.superAdminSetup.findUnique({
      where: { tokenHash: hashSetupToken(token) },
      select: {
        id: true,
        email: true,
        status: true,
        expiresAt: true,
        deliveredByEmail: true,
        method: true,
      },
    });
    // An account claim has no token, so it can never be found here; checked
    // anyway so a link can only ever complete an e-mailed request.
    const link = setup?.method === 'EMAIL_LINK' ? setup : null;
    this.assertUsable(link);
    const account = await this.prisma.user.findUnique({
      where: { email: link.email },
      select: { role: true },
    });
    return {
      email: link.email,
      expiresAt: link.expiresAt,
      existingAccount: Boolean(account),
      // The account is already the Super Admin: the link only sets a password.
      alreadySuperAdmin: account?.role === 'SUPER_ADMIN',
    };
  }

  async complete(
    token: string,
    password: string,
    options: { confirmAccountConversion?: boolean; ipAddress?: string } = {},
  ) {
    const tokenHash = hashSetupToken(token);
    // Hash before the transaction so row locks are held briefly.
    const passwordHash = await bcrypt.hash(password, 12);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<SetupRow[]>`
        SELECT id, email, status::text AS status, "expiresAt", "deliveredByEmail"
          FROM "SuperAdminSetup"
         WHERE "tokenHash" = ${tokenHash} AND method::text = 'EMAIL_LINK'
         FOR UPDATE`;
      const setup = locked[0];
      this.assertUsable(setup);

      const supers = await tx.$queryRaw<{ id: number; email: string }[]>`
        SELECT id, email FROM "User" WHERE role::text = 'SUPER_ADMIN' FOR UPDATE`;
      if (supers.length > 0 && supers[0].email !== setup.email) {
        throw new ConflictException(
          'A Super Admin account already exists. Only one is allowed.',
        );
      }

      const users = await tx.$queryRaw<
        { id: number; role: string; isActive: boolean }[]
      >`
        SELECT id, role::text AS role, "isActive" FROM "User"
         WHERE email = ${setup.email} FOR UPDATE`;
      const existing = users[0];

      // Shared by every path: the new password replaces any old one, and all
      // earlier sessions of the account end.
      const credentials = {
        passwordHash,
        tokenVersion: { increment: 1 },
        resetPasswordToken: null,
        resetPasswordExpires: null,
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      };

      let userId: number;
      let action: string;
      let converted = false;
      if (!existing) {
        const created = await tx.user.create({
          data: {
            name: 'MAAD Super Admin',
            email: setup.email,
            role: 'SUPER_ADMIN',
            permissions: [],
            isActive: true,
            passwordHash,
          },
          select: { id: true },
        });
        userId = created.id;
        action = 'SUPER_ADMIN_BOOTSTRAPPED';
      } else if (existing.role === 'SUPER_ADMIN') {
        await tx.user.update({
          where: { id: existing.id },
          data: credentials,
        });
        userId = existing.id;
        action = 'SUPER_ADMIN_PASSWORD_SET';
      } else if (isStaffRole(existing.role)) {
        throw new ConflictException(
          'This email belongs to a team member. Remove their team access first, then run the setup again.',
        );
      } else {
        if (options.confirmAccountConversion !== true) {
          throw new ConflictException(CONVERSION_REQUIRED);
        }
        if (!existing.isActive) {
          throw new ForbiddenException(
            'This account is suspended and cannot become the Super Admin.',
          );
        }
        await tx.user.update({
          where: { id: existing.id },
          data: {
            ...credentials,
            role: 'SUPER_ADMIN',
            permissions: [],
          },
        });
        userId = existing.id;
        action = 'SUPER_ADMIN_BOOTSTRAPPED';
        converted = true;
      }

      await tx.superAdminSetup.update({
        where: { id: setup.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          completedUserId: userId,
        },
      });
      await tx.adminActivityLog.create({
        data: {
          actorId: userId,
          action,
          targetType: 'User',
          targetId: String(userId),
          details: {
            email: setup.email,
            via: 'super-admin-setup-link',
            deliveredByEmail: setup.deliveredByEmail,
            convertedCustomerAccount: converted,
          },
          ipAddress: options.ipAddress?.slice(0, 64) ?? null,
        },
      });

      return {
        message: 'Your Super Admin account is ready. You can now sign in.',
        email: setup.email,
        role: 'SUPER_ADMIN',
      };
    });
  }

  /** Whether the signed-in account has an open claim (for the claim page). */
  async claimStatus(userId: number) {
    const claim = await this.prisma.superAdminSetup.findFirst({
      where: {
        method: 'ACCOUNT_CLAIM',
        targetUserId: userId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      select: { email: true, expiresAt: true },
    });
    return claim
      ? { open: true, email: claim.email, expiresAt: claim.expiresAt }
      : { open: false };
  }

  async claim(
    userId: number,
    currentPassword: string,
    newPassword: string,
    options: { confirmAccountConversion?: boolean; ipAddress?: string } = {},
  ) {
    if (options.confirmAccountConversion !== true) {
      throw new BadRequestException(CLAIM_CONFIRMATION_REQUIRED);
    }
    const ipAddress = options.ipAddress?.slice(0, 64) ?? null;

    // Checked first, so a password guess without an open claim learns
    // nothing about the password.
    const open = await this.prisma.superAdminSetup.findFirst({
      where: {
        method: 'ACCOUNT_CLAIM',
        targetUserId: userId,
        status: 'PENDING',
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    if (!open || !account) {
      throw new BadRequestException(NO_OPEN_CLAIM);
    }

    if (!(await bcrypt.compare(currentPassword, account.passwordHash))) {
      // One attempt only: a wrong password ends the claim.
      await this.prisma.$transaction(async (tx) => {
        const cancelled = await tx.superAdminSetup.updateMany({
          where: { id: open.id, status: 'PENDING' },
          data: { status: 'CANCELLED', cancelledAt: new Date() },
        });
        if (cancelled.count === 1) {
          await tx.adminActivityLog.create({
            data: {
              actorId: userId,
              action: 'SUPER_ADMIN_CLAIM_CANCELLED',
              targetType: 'SuperAdminSetup',
              targetId: String(open.id),
              details: { reason: 'wrong_current_password' },
              ipAddress,
            },
          });
        }
      });
      // 403, not 401: the session itself is still valid.
      throw new ForbiddenException(CLAIM_WRONG_PASSWORD);
    }
    if (await bcrypt.compare(newPassword, account.passwordHash)) {
      throw new BadRequestException(CLAIM_SAME_PASSWORD);
    }

    // Hash before the transaction so row locks are held briefly.
    const passwordHash = await bcrypt.hash(newPassword, 12);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<ClaimRow[]>`
        SELECT id, email, "expiresAt" FROM "SuperAdminSetup"
         WHERE id = ${open.id} AND method::text = 'ACCOUNT_CLAIM'
           AND "targetUserId" = ${userId} AND status::text = 'PENDING'
         FOR UPDATE`;
      const claim = locked[0];
      if (!claim || claim.expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException(NO_OPEN_CLAIM);
      }

      const supers = await tx.$queryRaw<{ id: number }[]>`
        SELECT id FROM "User" WHERE role::text = 'SUPER_ADMIN' FOR UPDATE`;
      if (supers.length > 0) {
        throw new ConflictException(
          'A Super Admin account already exists. Only one is allowed.',
        );
      }

      const users = await tx.$queryRaw<
        {
          id: number;
          email: string;
          role: string;
          isActive: boolean;
          passwordHash: string;
        }[]
      >`
        SELECT id, email, role::text AS role, "isActive", "passwordHash"
          FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const user = users[0];
      if (!user || user.email !== claim.email) {
        throw new BadRequestException(NO_OPEN_CLAIM);
      }
      if (user.role !== 'CUSTOMER') {
        throw new ConflictException(
          'Only a customer account can be claimed as the Super Admin account.',
        );
      }
      if (!user.isActive) {
        throw new ForbiddenException(
          'This account is suspended and cannot become the Super Admin.',
        );
      }
      // The password checked above must still be the account's password.
      if (user.passwordHash !== account.passwordHash) {
        throw new BadRequestException(NO_OPEN_CLAIM);
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          role: 'SUPER_ADMIN',
          permissions: [],
          passwordHash,
          // Every earlier session (including this one) ends.
          tokenVersion: { increment: 1 },
          resetPasswordToken: null,
          resetPasswordExpires: null,
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });
      await tx.superAdminSetup.update({
        where: { id: claim.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          completedUserId: user.id,
        },
      });
      await tx.adminActivityLog.create({
        data: {
          actorId: user.id,
          action: 'SUPER_ADMIN_BOOTSTRAPPED',
          targetType: 'User',
          targetId: String(user.id),
          details: {
            email: claim.email,
            via: 'super-admin-account-claim',
            deliveredByEmail: false,
            convertedCustomerAccount: true,
          },
          ipAddress,
        },
      });

      return {
        message:
          'Your account is now the Super Admin account. Sign in to the admin panel with your new password.',
        email: claim.email,
        role: 'SUPER_ADMIN',
      };
    });
  }

  private assertUsable(setup: SetupRow | null | undefined): asserts setup {
    if (
      !setup ||
      setup.status !== 'PENDING' ||
      setup.expiresAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(INVALID_LINK);
    }
    if (!setup.deliveredByEmail && !printedLinksAllowed()) {
      throw new ForbiddenException(EMAIL_DELIVERY_REQUIRED);
    }
  }
}
