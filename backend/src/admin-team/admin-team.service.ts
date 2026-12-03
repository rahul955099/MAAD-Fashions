import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'node:crypto';
import { AuditService } from '../audit/audit.service';
import {
  ASSIGNABLE_TEAM_ROLES,
  GRANTABLE_PERMISSIONS,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
  effectivePermissions,
  normalizeGrantedPermissions,
  type StaffRole,
} from '../auth/permissions';
import { generateSetupToken } from '../auth/setup-token';
import { canonicalFrontendUrl } from '../config/frontend-origins';
import { UserRole } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';

const INVITE_VALID_MINUTES = 72 * 60;

const MEMBER_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  permissions: true,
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
  permissions: string[];
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  resetPasswordExpires: Date | null;
};

function presentMember(member: MemberRow) {
  const { resetPasswordExpires, ...rest } = member;
  return {
    ...rest,
    effectivePermissions: effectivePermissions(member.role, member.permissions),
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
 * Super Admin-only management of the staff team. The controller restricts
 * access with TEAM_MANAGE (held only by SUPER_ADMIN); this service adds
 * the business rules that prevent privilege escalation.
 */
@Injectable()
export class AdminTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  meta() {
    return {
      roles: ASSIGNABLE_TEAM_ROLES,
      grantablePermissions: GRANTABLE_PERMISSIONS,
      roleDefaults: Object.fromEntries(
        ASSIGNABLE_TEAM_ROLES.map((role) => [role, ROLE_PERMISSIONS[role]]),
      ),
    };
  }

  async list() {
    const members = await this.prisma.user.findMany({
      where: { role: { in: [...STAFF_ROLES] as UserRole[] } },
      select: MEMBER_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return members.map(presentMember);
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
    const role = this.assertAssignableRole(input.role);
    const permissions = this.normalizePermissions(input.permissions);
    const setup = generateSetupToken(INVITE_VALID_MINUTES);

    const existing = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, role: true },
    });
    if (existing && existing.role !== 'CUSTOMER') {
      throw new ConflictException(
        'This email already belongs to a team member.',
      );
    }

    const data = {
      role: role as UserRole,
      permissions,
      isActive: true,
      resetPasswordToken: setup.tokenHash,
      resetPasswordExpires: setup.expiresAt,
    };

    const member = existing
      ? await this.prisma.user.update({
          where: { id: existing.id },
          data: { ...data, tokenVersion: { increment: 1 } },
          select: MEMBER_SELECT,
        })
      : await this.prisma.user.create({
          data: {
            ...data,
            name: input.name,
            email: input.email,
            // Unusable random password until the invitation is accepted.
            passwordHash: await bcrypt.hash(
              randomBytes(32).toString('hex'),
              12,
            ),
          },
          select: MEMBER_SELECT,
        });

    await this.audit.record(actorId, {
      action: existing ? 'TEAM_MEMBER_PROMOTED' : 'TEAM_MEMBER_INVITED',
      targetType: 'User',
      targetId: member.id,
      details: { email: member.email, role, permissions },
      ipAddress,
    });

    return {
      member: presentMember(member),
      setupUrl: setupUrl(setup.token),
      expiresAt: setup.expiresAt,
    };
  }

  async reissueInvite(actorId: number, id: number, ipAddress?: string) {
    await this.findManageableMember(actorId, id);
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
    });
    return {
      member: presentMember(member),
      setupUrl: setupUrl(setup.token),
      expiresAt: setup.expiresAt,
    };
  }

  async update(
    actorId: number,
    id: number,
    changes: { role?: string; permissions?: string[] },
    ipAddress?: string,
  ) {
    const current = await this.findManageableMember(actorId, id);
    if (changes.role === undefined && changes.permissions === undefined) {
      throw new BadRequestException('Provide a role or permissions to change.');
    }

    const data: { role?: UserRole; permissions?: string[] } = {};
    if (changes.role !== undefined) {
      data.role = this.assertAssignableRole(changes.role);
    }
    if (changes.permissions !== undefined) {
      data.permissions = this.normalizePermissions(changes.permissions);
    }

    const member = await this.prisma.user.update({
      where: { id },
      // Changing access ends the member's current sessions.
      data: { ...data, tokenVersion: { increment: 1 } },
      select: MEMBER_SELECT,
    });

    await this.audit.record(actorId, {
      action: 'TEAM_MEMBER_ACCESS_CHANGED',
      targetType: 'User',
      targetId: id,
      details: {
        from: { role: current.role, permissions: current.permissions },
        to: { role: member.role, permissions: member.permissions },
      },
      ipAddress,
    });
    return presentMember(member);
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
      action: isActive ? 'TEAM_MEMBER_REACTIVATED' : 'TEAM_MEMBER_SUSPENDED',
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
        permissions: [],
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

  async activity(id: number) {
    const member = await this.prisma.user.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!member) {
      throw new NotFoundException('Team member not found.');
    }

    const [actions, logins] = await Promise.all([
      this.prisma.adminActivityLog.findMany({
        where: { actorId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.loginEvent.findMany({
        where: { userId: id },
        select: {
          id: true,
          success: true,
          reason: true,
          ipAddress: true,
          userAgent: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);
    return { actions, logins };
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
        'The Super Admin account cannot be changed here.',
      );
    }
    return member;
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
