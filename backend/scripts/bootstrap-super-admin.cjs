// Controlled, backend-only Super Admin setup. There is no public API that
// starts this, and no password is stored in code or environment variables.
//
// The command changes NO account. It records a setup request (only the
// SHA-256 hash of a one-time token, valid 30 minutes) and e-mails the link to
// the given address through Resend. The Super Admin role is assigned only when
// that e-mailed link is opened and a password is chosen, which proves the
// owner controls the mailbox. If the address already has a customer account,
// the setup page asks the owner to confirm converting it; it is never
// converted automatically.
//
// Local:       npm run local:bootstrap-super-admin -- --email you@example.com
//              (without e-mail settings the link is printed instead; such a
//              link works only on a server that is not in production)
// Remote:      DATABASE_URL=... FRONTEND_URL=https://your-domain,https://www.your-domain \
//              MAIL_PROVIDER=resend RESEND_API_KEY=... MAIL_FROM="MAAD <no-reply@your-domain>" \
//              node scripts/bootstrap-super-admin.cjs --email you@example.com \
//                --allow-remote-database --confirm-database=<database name>
//
// Rules: exactly one SUPER_ADMIN may exist (also enforced by a database
// trigger). A request for a different e-mail is refused while one exists.
// Running again for the Super Admin's own e-mail sends a link that only sets
// a new password. A new request cancels the previous unused one.
//
// Remote runs refuse, before connecting, unless e-mail delivery is
// configured: a remote link is never printed.
//
// Account claim (--claim-existing-account): for an EXISTING, active customer
// account when e-mail cannot be used. No e-mail is sent, no link or token is
// created or printed, and no account changes. The command opens a claim, valid
// 15 minutes, for that one account id. The owner then signs in to the shop as
// that account, opens /account/super-admin-claim, re-enters the current
// password and chooses a new one; only then does the same account (same id
// and data) become the Super Admin. One wrong password cancels the claim.
// Refused if any Super Admin already exists, or if the account is missing,
// suspended, or not a customer.
//   node scripts/bootstrap-super-admin.cjs --email you@example.com \
//     --claim-existing-account --allow-remote-database --confirm-database=<name>
//
// Target check: a remote database needs --allow-remote-database AND
// --confirm-database=<name>. The name must match, exactly, both the database
// named in DATABASE_URL (checked before connecting) and current_database() on
// the live connection (checked before any write). A local database may pass
// --confirm-database too, and is then held to the same rule. Messages never
// include the host, user, password or full URL.
//
// TLS check: a remote DATABASE_URL must turn on TLS with certificate checks,
// normally by ending in ?sslmode=verify-full. Without an sslmode the pg driver
// connects unencrypted (providers that require TLS then reset the connection:
// "read ECONNRESET"). Options that switch certificate checks off are refused,
// the same rules as src/prisma/database-url.ts. Local databases are unchanged.

const crypto = require('node:crypto');

const SETUP_VALID_MINUTES = 30;
const CLAIM_VALID_MINUTES = 15;
const CLAIM_FLAG = '--claim-existing-account';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const CONFIRM_FLAG = '--confirm-database';
// pg 8 treats these as full verification unless uselibpqcompat=true, where
// they follow libpq and check nothing without an sslrootcert.
const PG8_VERIFIED_ALIASES = new Set(['prefer', 'require', 'verify-ca']);
const ADD_VERIFIED_TLS =
  'Add ?sslmode=verify-full to DATABASE_URL (TLS with certificate checks).';

/**
 * For a remote database: returns an error message unless the URL turns on
 * TLS with certificate checks. Values are compared exactly, as pg reads them.
 */
function remoteTlsProblem(params) {
  const sslmode = params.get('sslmode');
  if (!sslmode || sslmode === 'disable' || sslmode === 'allow') {
    return `The remote database URL does not turn on TLS. ${ADD_VERIFIED_TLS}`;
  }
  if (sslmode === 'no-verify') {
    return `sslmode=no-verify turns off certificate checks. ${ADD_VERIFIED_TLS}`;
  }
  if ((params.get('sslaccept') || '').toLowerCase() === 'accept_invalid_certs') {
    return `sslaccept=accept_invalid_certs turns off certificate checks. ${ADD_VERIFIED_TLS}`;
  }
  if (sslmode === 'verify-full') {
    return undefined;
  }
  if (PG8_VERIFIED_ALIASES.has(sslmode)) {
    const libpqCompat =
      (params.get('uselibpqcompat') || '').toLowerCase() === 'true';
    if (libpqCompat && !params.get('sslrootcert')) {
      return `uselibpqcompat=true with sslmode=${sslmode} does not check the server certificate. ${ADD_VERIFIED_TLS}`;
    }
    return undefined;
  }
  return `Unrecognised sslmode value. ${ADD_VERIFIED_TLS}`;
}
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index > -1 ? argv[index + 1] : undefined;
}

/**
 * Checks the request before any connection. Returns
 * { ok: true, email, database, location, confirmDatabase } or
 * { ok: false, error }. Pure: no I/O, so it can be unit tested.
 */
function checkBootstrapRequest(argv, env) {
  const email = String(argValue(argv, '--email') || env.SUPER_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  if (!EMAIL_PATTERN.test(email)) {
    return { ok: false, error: 'Provide the Super Admin email with --email.' };
  }

  const raw = (env.DATABASE_URL || '').trim();
  if (!raw) {
    return { ok: false, error: 'DATABASE_URL is not set in this terminal.' };
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: 'DATABASE_URL is not a valid URL.' };
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    return { ok: false, error: 'DATABASE_URL must be a PostgreSQL URL.' };
  }
  let database;
  try {
    database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  } catch {
    return { ok: false, error: 'DATABASE_URL has an invalid database name.' };
  }
  if (!database) {
    return { ok: false, error: 'DATABASE_URL names no database.' };
  }

  const isLocal = LOCAL_HOSTS.has(url.hostname);
  if (!isLocal && !argv.includes('--allow-remote-database')) {
    return {
      ok: false,
      error:
        'Refusing to modify a remote database without --allow-remote-database.',
    };
  }

  // Only the "--confirm-database=<name>" form is accepted; a bare flag or the
  // "--confirm-database <name>" form is refused rather than silently ignored.
  const confirmArgs = argv.filter(
    (arg) => arg === CONFIRM_FLAG || arg.startsWith(`${CONFIRM_FLAG}=`),
  );
  if (confirmArgs.length > 1) {
    return { ok: false, error: `Give ${CONFIRM_FLAG} only once.` };
  }
  const confirmDatabase = confirmArgs.length
    ? confirmArgs[0].slice(CONFIRM_FLAG.length + 1)
    : undefined;
  if (confirmArgs.length && !confirmDatabase) {
    return {
      ok: false,
      error: `Write the flag as ${CONFIRM_FLAG}=<database name>.`,
    };
  }
  if (!isLocal) {
    const tlsProblem = remoteTlsProblem(url.searchParams);
    if (tlsProblem) {
      return { ok: false, error: tlsProblem };
    }
  }
  if (!isLocal && confirmDatabase === undefined) {
    return {
      ok: false,
      error: `Add ${CONFIRM_FLAG}=<database name> to confirm the remote target.`,
    };
  }
  if (confirmDatabase !== undefined && confirmDatabase !== database) {
    return {
      ok: false,
      error: `The ${CONFIRM_FLAG} name does not match the database in DATABASE_URL. Nothing was changed.`,
    };
  }

  return {
    ok: true,
    email,
    database,
    location: isLocal ? 'local' : 'remote',
    confirmDatabase,
    claim: argv.includes(CLAIM_FLAG),
  };
}

/**
 * Checks the database the live connection actually reached (from
 * SELECT current_database()) against the confirmed name. Pure.
 */
function checkConnectedDatabase(connectedDatabase, confirmDatabase) {
  if (confirmDatabase === undefined) {
    return { ok: true };
  }
  if (connectedDatabase !== confirmDatabase) {
    return {
      ok: false,
      error: `The connected database is not "${confirmDatabase}". Nothing was changed.`,
    };
  }
  return { ok: true };
}

const RESEND_KEY_PATTERN = /^re_[A-Za-z0-9_]+$/;
const SENDER_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/**
 * How the link will reach the owner. Pure: no I/O.
 * Returns { ok: true, mode: 'email' | 'print', frontend } or { ok: false, error }.
 * Never includes the API key in a message.
 */
function checkDelivery(location, env) {
  const frontend = (env.FRONTEND_URL || '')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');
  const provider = (env.MAIL_PROVIDER || '').trim().toLowerCase();
  const key = (env.RESEND_API_KEY || '').trim();
  const fromRaw = (env.MAIL_FROM || '').trim();
  // eslint-disable-next-line no-control-regex
  const named = /^([^<>"]*)<([^<>]+)>$/.exec(fromRaw);
  const sender = (named ? named[2] : fromRaw).trim();
  const emailConfigured =
    provider === 'resend' &&
    RESEND_KEY_PATTERN.test(key) &&
    SENDER_PATTERN.test(sender) &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(fromRaw);

  if (location === 'remote') {
    if (!emailConfigured) {
      return {
        ok: false,
        error:
          'A remote setup link must be e-mailed. Set MAIL_PROVIDER=resend, RESEND_API_KEY and MAIL_FROM in this terminal. Nothing was changed.',
      };
    }
    if (!/^https:\/\/[^/]+$/.test(frontend)) {
      return {
        ok: false,
        error:
          'Set FRONTEND_URL to the https storefront address (e.g. https://your-domain). Nothing was changed.',
      };
    }
    return { ok: true, mode: 'email', frontend };
  }
  return {
    ok: true,
    mode: emailConfigured ? 'email' : 'print',
    frontend: frontend || 'http://localhost:5173',
  };
}

async function sendSetupEmail(env, to, link) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.MAIL_FROM.trim(),
      to: [to],
      subject: 'Set up your MAAD Fashions Super Admin account',
      text: [
        'Someone with server access asked to set up the MAAD Fashions Super Admin account for this e-mail address.',
        '',
        `Open this link within ${SETUP_VALID_MINUTES} minutes to choose your password:`,
        link,
        '',
        'The link works once. If you did not expect this e-mail, ignore it: nothing changes unless the link is used.',
      ].join('\n'),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return response.ok;
}

/**
 * Opens an account claim for an existing, active customer account. Changes no
 * account and creates no token: the claim names the account id, and only that
 * account (signed in, re-entering its password) can complete it.
 */
async function openAccountClaim(email, confirmDatabase) {
  const { Client } = require('pg');
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  // UTC session, and times computed in SQL (see main()).
  await client.query("SET TIME ZONE 'UTC'");
  let opened;
  try {
    const connected = await client.query('SELECT current_database() AS name');
    const target = checkConnectedDatabase(
      connected.rows[0]?.name,
      confirmDatabase,
    );
    if (!target.ok) {
      throw new Error(target.error);
    }

    await client.query('BEGIN');
    const existingSuper = await client.query(
      `SELECT id FROM "User" WHERE role = 'SUPER_ADMIN' FOR UPDATE`,
    );
    if (existingSuper.rowCount > 0) {
      throw new Error(
        'A Super Admin account already exists, so no account can be claimed. Nothing was changed.',
      );
    }
    const account = await client.query(
      `SELECT id, role::text AS role, "isActive" FROM "User" WHERE email = $1 FOR UPDATE`,
      [email],
    );
    const user = account.rows[0];
    if (!user) {
      throw new Error(
        'No account uses this e-mail. A claim needs an existing customer account. Nothing was changed.',
      );
    }
    if (user.role !== 'CUSTOMER') {
      throw new Error(
        'Only a customer account can be claimed. Nothing was changed.',
      );
    }
    if (!user.isActive) {
      throw new Error(
        'This account is suspended and cannot be claimed. Nothing was changed.',
      );
    }

    // One waiting request at a time: this replaces any older one.
    await client.query(
      `UPDATE "SuperAdminSetup" SET status = 'CANCELLED', "cancelledAt" = NOW()
        WHERE status = 'PENDING'`,
    );
    const inserted = await client.query(
      `INSERT INTO "SuperAdminSetup" (email, method, "targetUserId", "expiresAt")
       VALUES ($1, 'ACCOUNT_CLAIM', $2, NOW() + make_interval(mins => $3::int))
       RETURNING id, to_char("expiresAt", 'HH24:MI') AS "expiresAtUtc"`,
      [email, user.id, CLAIM_VALID_MINUTES],
    );
    opened = inserted.rows[0];
    await client.query(
      `INSERT INTO "AdminActivityLog" ("actorId", action, "targetType", "targetId", details, "createdAt")
       VALUES (NULL, 'SUPER_ADMIN_SETUP_REQUESTED', 'SuperAdminSetup', $1, $2, NOW())`,
      [
        String(opened.id),
        JSON.stringify({
          email,
          via: 'bootstrap-script',
          delivery: 'account-claim',
          targetUserId: user.id,
          existingAccount: 'customer',
        }),
      ],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }

  console.log(
    `Super Admin claim opened for ${email}. It is valid for ${CLAIM_VALID_MINUTES} minutes (until ${opened.expiresAtUtc} UTC).`,
  );
  console.log(
    'Sign in to the shop as this account, open /account/super-admin-claim, re-enter your current password and choose a new one.',
  );
  console.log('No account changes until you complete the claim there.');
}

async function main() {
  const request = checkBootstrapRequest(process.argv.slice(2), process.env);
  if (!request.ok) {
    throw new Error(request.error);
  }
  const { email, confirmDatabase, location } = request;
  if (request.claim) {
    // No e-mail settings are read and nothing is sent in claim mode.
    return openAccountClaim(email, confirmDatabase);
  }
  const delivery = checkDelivery(location, process.env);
  if (!delivery.ok) {
    throw new Error(delivery.error);
  }

  // Loaded only once the request passed its checks, so the pure checks above
  // can be unit tested without native modules.
  const { Client } = require('pg');

  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const link = `${delivery.frontend}/admin/super-admin-setup#token=${token}`;

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  // Prisma stores every TIMESTAMP(3) column as UTC wall time. Pin this
  // session to UTC so NOW() writes the same, whatever the server default.
  // Times are computed in SQL, never sent as JavaScript Dates: node-pg sends
  // a Date in this machine's local time, which a column without a time zone
  // would store unconverted (an IST machine would add 5 h 30 min).
  await client.query("SET TIME ZONE 'UTC'");
  let setupId;
  try {
    // Read-only check before any write: the server we reached must be serving
    // the confirmed database (not just the name written in the URL).
    const connected = await client.query('SELECT current_database() AS name');
    const target = checkConnectedDatabase(
      connected.rows[0]?.name,
      confirmDatabase,
    );
    if (!target.ok) {
      throw new Error(target.error);
    }

    await client.query('BEGIN');
    const existingSuper = await client.query(
      `SELECT id, email FROM "User" WHERE role = 'SUPER_ADMIN' FOR UPDATE`,
    );
    if (existingSuper.rowCount > 0 && existingSuper.rows[0].email !== email) {
      throw new Error(
        'A different Super Admin account already exists. Only one is allowed. Nothing was changed.',
      );
    }
    const account = await client.query(
      'SELECT role::text AS role FROM "User" WHERE email = $1',
      [email],
    );
    const role = account.rows[0]?.role;
    if (role && role !== 'CUSTOMER' && role !== 'SUPER_ADMIN') {
      throw new Error(
        'This e-mail belongs to a team member. Remove their team access first. Nothing was changed.',
      );
    }

    // One waiting request at a time: the newest link replaces older ones.
    await client.query(
      `UPDATE "SuperAdminSetup" SET status = 'CANCELLED', "cancelledAt" = NOW()
        WHERE status = 'PENDING'`,
    );
    const inserted = await client.query(
      `INSERT INTO "SuperAdminSetup" (email, "tokenHash", "expiresAt")
       VALUES ($1, $2, NOW() + make_interval(mins => $3::int)) RETURNING id`,
      [email, tokenHash, SETUP_VALID_MINUTES],
    );
    setupId = inserted.rows[0].id;
    await client.query(
      `INSERT INTO "AdminActivityLog" ("actorId", action, "targetType", "targetId", details, "createdAt")
       VALUES (NULL, 'SUPER_ADMIN_SETUP_REQUESTED', 'SuperAdminSetup', $1, $2, NOW())`,
      [
        String(setupId),
        JSON.stringify({
          email,
          via: 'bootstrap-script',
          delivery: delivery.mode,
          existingAccount: role ? role.toLowerCase() : null,
        }),
      ],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    await client.end();
    throw error;
  }

  try {
    if (delivery.mode === 'email') {
      let sent = false;
      try {
        sent = await sendSetupEmail(process.env, email, link);
      } catch {
        sent = false;
      }
      if (!sent) {
        // An undeliverable request can never be used: cancel it.
        await client.query(
          `UPDATE "SuperAdminSetup" SET status = 'CANCELLED', "cancelledAt" = NOW()
            WHERE id = $1 AND status = 'PENDING'`,
          [setupId],
        );
        await client.query(
          `INSERT INTO "AdminActivityLog" ("actorId", action, "targetType", "targetId", details, "createdAt")
           VALUES (NULL, 'SUPER_ADMIN_SETUP_EMAIL_FAILED', 'SuperAdminSetup', $1, $2, NOW())`,
          [String(setupId), JSON.stringify({ email })],
        );
        throw new Error(
          'The setup e-mail could not be sent, so the request was cancelled. No account was changed. Check the e-mail settings and try again.',
        );
      }
      await client.query(
        `UPDATE "SuperAdminSetup" SET "deliveredByEmail" = true
          WHERE id = $1 AND "tokenHash" = $2 AND status = 'PENDING'`,
        [setupId, tokenHash],
      );
      console.log(`Setup link e-mailed to ${email}. It works once, for ${SETUP_VALID_MINUTES} minutes.`);
      console.log('No account changes until the link in that e-mail is used.');
    } else {
      console.log(`Super Admin setup requested for ${email} (local: no e-mail settings, link printed).`);
      console.log('');
      console.log(`ONE-TIME setup link (valid ${SETUP_VALID_MINUTES} minutes). Open it yourself; do not share it:`);
      console.log(link);
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`Super Admin bootstrap failed: ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = { checkBootstrapRequest, checkConnectedDatabase, checkDelivery };
