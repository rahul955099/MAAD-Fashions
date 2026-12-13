/**
 * One-time links (invitations, staff setup links, Super Admin setup links)
 * that were printed or copied rather than delivered by the e-mail provider
 * prove nothing about who controls the mailbox. They are allowed ONLY when
 * NODE_ENV says local development or automated tests.
 *
 * Fails closed: production, staging, a typo or an unset NODE_ENV all require
 * e-mail delivery, so a missing hosting variable can never re-enable copy
 * links on a live server.
 */
export function undeliveredLinksAllowed(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}
