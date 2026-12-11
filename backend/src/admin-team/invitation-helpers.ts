// Pure helpers for staff invitations (no Nest or Prisma imports, so they can
// be unit tested on their own).

import { canonicalFrontendUrl } from '../config/frontend-origins';

export const INVITATION_VALID_HOURS = 72;
/** How many links one invitation may issue in total (first send included). */
export const MAX_INVITATION_SENDS = 5;
/** Minimum time between two sends of the same invitation. */
export const RESEND_COOLDOWN_SECONDS = 60;

export type InvitationStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';

/** A PENDING row past its expiry is reported (and treated) as EXPIRED. */
export function effectiveInvitationStatus(
  invitation: { status: string; expiresAt: Date },
  now: Date = new Date(),
): InvitationStatus {
  if (invitation.status === 'PENDING' && invitation.expiresAt <= now) {
    return 'EXPIRED';
  }
  return invitation.status as InvitationStatus;
}

/**
 * Link the invitee opens. The token is in the fragment (#), which browsers
 * never send to servers, so it cannot reach access logs or analytics.
 */
export function invitationUrl(token: string, env = process.env) {
  return `${canonicalFrontendUrl(env)}/admin/accept-invitation#token=${token}`;
}

const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  PRODUCT_MANAGER: 'Product Manager',
  ORDER_MANAGER: 'Order Manager',
  CUSTOMER_SUPPORT: 'Customer Support',
  MARKETING_MANAGER: 'Marketing Manager',
  REPORTS_MANAGER: 'Reports Manager',
};

export function roleLabel(role: string) {
  return ROLE_LABELS[role] ?? role;
}

/** Plain-text invitation e-mail. Contains the link, never a password. */
export function buildInvitationEmail(input: {
  to: string;
  name: string;
  role: string;
  link: string;
  validHours?: number;
}) {
  const hours = input.validHours ?? INVITATION_VALID_HOURS;
  // Names are typed by the owner; keep them on one line.
  const name = input.name.replace(/[\r\n]+/g, ' ').trim();
  return {
    to: input.to,
    subject: 'You are invited to the MAAD Fashions admin team',
    text: [
      `Hello ${name},`,
      '',
      `The owner of MAAD Fashions has invited you to join the admin team as ${roleLabel(input.role)}.`,
      '',
      `Open this link within ${hours} hours to confirm your e-mail address and choose your password:`,
      input.link,
      '',
      'The link works once. If it has expired, ask the owner to send a new invitation.',
      'If you did not expect this e-mail, you can ignore it. Nothing changes until the link is used.',
    ].join('\n'),
  };
}
