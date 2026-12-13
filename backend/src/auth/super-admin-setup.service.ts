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

/**
 * Outside local development and tests a setup link works only if the e-mail
 * provider delivered it, which proves control of the mailbox. Fails closed:
 * see undeliveredLinksAllowed().
 */
function printedLinksAllowed(): boolean {
  return undeliveredLinksAllowed();
}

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
      },
    });
    this.assertUsable(setup);
    const account = await this.prisma.user.findUnique({
      where: { email: setup.email },
      select: { role: true },
    });
    return {
      email: setup.email,
      expiresAt: setup.expiresAt,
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
          FROM "SuperAdminSetup" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`;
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
