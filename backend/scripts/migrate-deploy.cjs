// Applies pending Prisma migrations: a separate, deliberate operation.
// The app's start commands never migrate (see src/deployment-config.spec.ts).
//
// Usage (from backend/, with DATABASE_URL set in this terminal only):
//   npm run db:migrate:deploy -- --confirm-database=<database name> --backup-verified
//
// It refuses to run unless the database name typed matches the one in
// DATABASE_URL and the operator states that a restore-tested backup exists.
// It prints only the database name and whether the host is local or remote:
// never the host, user, password or full URL.

const path = require('node:path');
const { spawnSync } = require('node:child_process');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Checks the request. Returns { ok: true, database, location } or
 * { ok: false, error }. Pure: no I/O, so it can be unit tested.
 */
function checkMigrationRequest(argv, env) {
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

  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database) {
    return { ok: false, error: 'DATABASE_URL names no database.' };
  }

  const confirm = argv
    .find((arg) => arg.startsWith('--confirm-database='))
    ?.slice('--confirm-database='.length);
  if (!confirm) {
    return {
      ok: false,
      error: 'Add --confirm-database=<database name> to confirm the target.',
    };
  }
  if (confirm !== database) {
    return {
      ok: false,
      error:
        'The --confirm-database name does not match DATABASE_URL. Nothing was changed.',
    };
  }

  if (!argv.includes('--backup-verified')) {
    return {
      ok: false,
      error:
        'Add --backup-verified only after a backup was taken and a test restore succeeded (docs/PRODUCTION_DATABASE_SAFETY.md).',
    };
  }

  const location = LOCAL_HOSTS.has(url.hostname) ? 'local' : 'remote';
  return { ok: true, database, location };
}

function main() {
  // Same source of DATABASE_URL as prisma.config.ts (environment, then .env).
  require('dotenv').config({
    path: path.join(__dirname, '..', '.env'),
    quiet: true,
  });

  const result = checkMigrationRequest(process.argv.slice(2), process.env);
  if (!result.ok) {
    console.error(`Refused: ${result.error}`);
    process.exit(1);
  }

  console.log(
    `Applying pending migrations to database "${result.database}" on a ${result.location} host.`,
  );
  const prismaCli = require.resolve('prisma/build/index.js');
  const run = spawnSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
    env: process.env,
  });
  process.exit(run.status ?? 1);
}

if (require.main === module) {
  main();
}

module.exports = { checkMigrationRequest };
