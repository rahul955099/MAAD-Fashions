import { Injectable, Logger } from '@nestjs/common';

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

/**
 * Chooses the e-mail provider from the environment.
 *
 * - `resend`: sends through the Resend HTTPS API. Needs RESEND_API_KEY and a
 *   verified sender in MAIL_FROM. No SDK: a single fetch call.
 * - `log`: development and test only. The message is written to the server
 *   log (and kept in memory for tests) instead of being sent. Refused when
 *   NODE_ENV=production so reset links can never end up in production logs.
 * - anything else / unset: disabled. Features that need e-mail say so.
 */
export function resolveMailProvider(env: MailEnv): MailProviderName {
  const provider = (env.MAIL_PROVIDER ?? '').trim().toLowerCase();

  if (provider === 'resend') {
    const key = (env.RESEND_API_KEY ?? '').trim();
    const from = (env.MAIL_FROM ?? '').trim();
    const address = from.match(/<([^>]+)>\s*$/)?.[1] ?? from;
    if (!key || !EMAIL.test(address)) {
      throw new Error(
        'MAIL_PROVIDER=resend needs RESEND_API_KEY and a valid MAIL_FROM sender.',
      );
    }
    return 'resend';
  }

  if (provider === 'log') {
    if (env.NODE_ENV === 'production') {
      throw new Error('MAIL_PROVIDER=log is not allowed in production.');
    }
    return 'log';
  }

  if (provider && provider !== 'disabled' && provider !== 'none') {
    throw new Error('MAIL_PROVIDER must be resend, log or empty.');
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
export function frontendBaseUrl(env: { FRONTEND_URL?: string } = process.env) {
  const first = (env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim();
  return first.replace(/\/+$/, '');
}
