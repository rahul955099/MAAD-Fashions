// Controlled, backend-only Super Admin bootstrap. There is no public API for
// this. No password is stored in code or environment variables: the command
// prints a ONE-TIME setup link (valid 30 minutes) to the operator's terminal,
// and the owner chooses the password on that page.
//
// Local:       npm run local:bootstrap-super-admin -- --email you@example.com
// Remote:      DATABASE_URL=... FRONTEND_URL=https://your-domain,https://www.your-domain \
//              node scripts/bootstrap-super-admin.cjs --email you@example.com \
//                --allow-remote-database --confirm-database=<database name>
//
// Rules: exactly one SUPER_ADMIN may exist (also enforced by a database
// trigger). Re-running for the same email only issues a new setup link.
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

async function main() {
  const request = checkBootstrapRequest(process.argv.slice(2), process.env);
  if (!request.ok) {
    throw new Error(request.error);
  }
  const { email, confirmDatabase } = request;

  // Loaded only once the request passed its checks, so the pure checks above
  // can be unit tested without native modules.
  const bcrypt = require('bcrypt');
  const { Client } = require('pg');

  // Canonical (first) FRONTEND_URL origin, the same rule as
  // src/config/frontend-origins.ts (this script runs without the TS build).
  const frontend =
    (process.env.FRONTEND_URL || '').split(',')[0].trim().replace(/\/+$/, '') ||
    'http://localhost:5173';
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + SETUP_VALID_MINUTES * 60_000);

  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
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
        'A different Super Admin account already exists. Only one is allowed.',
      );
    }

    const user = await client.query('SELECT id, role FROM "User" WHERE email = $1 FOR UPDATE', [email]);
    let userId;
    let action;
    if (user.rowCount > 0) {
      userId = user.rows[0].id;
      const promoting = user.rows[0].role !== 'SUPER_ADMIN';
      action = promoting ? 'SUPER_ADMIN_BOOTSTRAPPED' : 'SUPER_ADMIN_SETUP_LINK_REISSUED';
      // Promoting an existing account: its old password must not grant
      // Super Admin access. Replace it with an unusable random hash so the
      // one-time setup link is the only way in.
      const passwordHash = promoting
        ? await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12)
        : null;
      await client.query(
        `UPDATE "User"
            SET role = 'SUPER_ADMIN', "isActive" = true, permissions = ARRAY[]::text[],
                "resetPasswordToken" = $2, "resetPasswordExpires" = $3,
                "passwordHash" = COALESCE($4, "passwordHash"),
                "tokenVersion" = "tokenVersion" + 1, "updatedAt" = NOW()
          WHERE id = $1`,
        [userId, tokenHash, expiresAt, passwordHash],
      );
    } else {
      action = 'SUPER_ADMIN_BOOTSTRAPPED';
      // Unusable random password until the setup link is used.
      const unusable = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
      const inserted = await client.query(
        `INSERT INTO "User" (name, email, "passwordHash", role, "isActive",
                             "resetPasswordToken", "resetPasswordExpires", "createdAt", "updatedAt")
         VALUES ('MAAD Super Admin', $1, $2, 'SUPER_ADMIN', true, $3, $4, NOW(), NOW())
         RETURNING id`,
        [email, unusable, tokenHash, expiresAt],
      );
      userId = inserted.rows[0].id;
    }

    await client.query(
      `INSERT INTO "AdminActivityLog" ("actorId", action, "targetType", "targetId", details, "createdAt")
       VALUES (NULL, $1, 'User', $2, $3, NOW())`,
      [action, String(userId), JSON.stringify({ email, via: 'bootstrap-script' })],
    );
    await client.query('COMMIT');

    console.log(`Super Admin: ${email} (${action === 'SUPER_ADMIN_BOOTSTRAPPED' ? 'assigned' : 'setup link reissued'})`);
    console.log('');
    console.log(`ONE-TIME setup link (valid ${SETUP_VALID_MINUTES} minutes). Open it yourself; do not share it:`);
    console.log(`${frontend}/admin/setup-account#token=${token}`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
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

module.exports = { checkBootstrapRequest, checkConnectedDatabase };
