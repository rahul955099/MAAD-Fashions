// Controlled, backend-only Super Admin bootstrap. There is no public API for
// this. No password is stored in code or environment variables: the command
// prints a ONE-TIME setup link (valid 30 minutes) to the operator's terminal,
// and the owner chooses the password on that page.
//
// Local:       npm run local:bootstrap-super-admin -- --email you@example.com
// Production:  DATABASE_URL=... FRONTEND_URL=https://your-domain,https://www.your-domain \
//              node scripts/bootstrap-super-admin.cjs --email you@example.com --allow-remote-database
//
// Rules: exactly one SUPER_ADMIN may exist (also enforced by a database
// trigger). Re-running for the same email only issues a new setup link.

const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { Client } = require('pg');

const SETUP_VALID_MINUTES = 30;

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index > -1 ? process.argv[index + 1] : undefined;
}

async function main() {
  const email = String(argValue('--email') || process.env.SUPER_ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Provide the Super Admin email with --email.');
  }

  const dbUrl = new URL(process.env.DATABASE_URL || '');
  const isLocal = ['127.0.0.1', 'localhost'].includes(dbUrl.hostname);
  if (!isLocal && !process.argv.includes('--allow-remote-database')) {
    throw new Error(
      'Refusing to modify a remote database without --allow-remote-database.',
    );
  }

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

main().catch((error) => {
  console.error(`Super Admin bootstrap failed: ${error.message}`);
  process.exitCode = 1;
});
