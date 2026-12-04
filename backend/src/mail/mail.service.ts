import { Injectable, Logger } from '@nestjs/common';
import { canonicalFrontendUrl } from '../config/frontend-origins';

export type MailMessage = {
  to: string;
  subject: string;
  text: string;
};

export type MailProviderName = 'resend' | 'log' | 'disabled';

type MailEnv = {
  MAIL_PROVIDER?: string;
  MAIL_FROM?: string;
  RESEND_API_KEY?: string;
  NODE_ENV?: string;
};

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

// Domains that can never deliver real mail (RFC 2606 / 6761 reserved names).
const RESERVED_SENDER_DOMAIN =
  /(^|\.)(example\.(com|net|org)|example|invalid|test|localhost|local)$/i;

/**
 * Checks MAIL_FROM: either `address@domain` or `Display Name <address@domain>`.
 * Returns the bare address, or null when the value is unusable.
 */
export function parseSender(raw: string | undefined): string | null {
  const from = (raw ?? '').trim();
  // Control characters (CR/LF) would allow header injection.
  // eslint-disable-next-line no-control-regex
  if (!from || /[\u0000-\u001f\u007f]/.test(from)) return null;

  const named = /^([^<>"]*)<([^<>]+)>$/.exec(from);
  const address = (named ? named[2] : from).trim();
  return EMAIL.test(address) ? address : null;
}

/**
 * Chooses the e-mail provider from the environment.
 *
 * - `resend`: sends through the Resend HTTPS API. Needs RESEND_API_KEY and a
 *   verified sender in MAIL_FROM. No SDK: a single fetch call.
 * - `log`: development and test only. The message is written to the server
 *   log (and kept in memory for tests) instead of being sent. Refused when
 *   NODE_ENV=production so reset links can never end up in production logs.
 * - `disabled` (or unset outside production): no e-mail. Features that need
 *   e-mail say so.
 *
 * In production MAIL_PROVIDER must be set explicitly: a forgotten variable
 * must stop the deploy instead of silently turning e-mail off.
 */
export function resolveMailProvider(env: MailEnv): MailProviderName {
  const provider = (env.MAIL_PROVIDER ?? '').trim().toLowerCase();
  const production = env.NODE_ENV === 'production';

  if (provider === 'resend') {
    const key = (env.RESEND_API_KEY ?? '').trim();
    const address = parseSender(env.MAIL_FROM);
    if (!key || !address) {
      throw new Error(
        'MAIL_PROVIDER=resend needs RESEND_API_KEY and a valid MAIL_FROM sender.',
      );
    }
    if (!/^re_[A-Za-z0-9_]+$/.test(key)) {
      throw new Error(
        'RESEND_API_KEY does not look like a Resend API key (it starts with re_).',
      );
    }
    if (production && RESERVED_SENDER_DOMAIN.test(address.split('@')[1])) {
      throw new Error(
        'MAIL_FROM must use your own verified sending domain in production.',
      );
    }
    return 'resend';
  }

  if (provider === 'log') {
    if (production) {
      throw new Error('MAIL_PROVIDER=log is not allowed in production.');
    }
    return 'log';
  }

  if (provider && provider !== 'disabled' && provider !== 'none') {
    throw new Error('MAIL_PROVIDER must be resend, log or disabled.');
  }

  if (!provider && production) {
    throw new Error(
      'MAIL_PROVIDER must be set in production: resend (or disabled to run without e-mail on purpose).',
    );
  }

  return 'disabled';
}

@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  readonly provider: MailProviderName;
  /** Messages captured by the `log` provider (tests read the latest ones). */
  readonly outbox: MailMessage[] = [];

  constructor() {
    this.provider = resolveMailProvider(process.env);
    if (process.env.NODE_ENV === 'test') return;
    if (this.provider === 'disabled') {
      this.logger.warn(
        'E-mail is disabled: password reset and order e-mails will not be sent.',
      );
    } else {
      this.logger.log(`E-mail provider: ${this.provider}`);
    }
  }

  isConfigured(): boolean {
    return this.provider !== 'disabled';
  }

  /**
   * Sends one message. Returns false instead of throwing, so a mail outage
   * never breaks an order or a password request. Errors are logged without
   * the message body.
   */
  async send(message: MailMessage): Promise<boolean> {
    if (!EMAIL.test(message.to)) return false;

    try {
      if (this.provider === 'log') {
        this.outbox.push(message);
        if (this.outbox.length > 50) this.outbox.shift();
        if (process.env.NODE_ENV !== 'test') {
          this.logger.log(
            `[dev mail] to=${message.to} subject="${message.subject}"\n${message.text}`,
          );
        }
        return true;
      }

      if (this.provider === 'resend') {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: process.env.MAIL_FROM,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!response.ok) {
          this.logger.warn(`E-mail provider answered ${response.status}.`);
          return false;
        }
        return true;
      }

      return false;
    } catch (error) {
      this.logger.warn(
        `E-mail could not be sent: ${error instanceof Error ? error.name : 'error'}`,
      );
      return false;
    }
  }
}

/** Storefront base URL for links in e-mails (first FRONTEND_URL origin). */
export function frontendBaseUrl(
  env: { NODE_ENV?: string; FRONTEND_URL?: string } = process.env,
) {
  return canonicalFrontendUrl(env);
}
