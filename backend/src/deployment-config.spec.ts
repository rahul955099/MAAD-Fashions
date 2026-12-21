import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type MigrationCheck =
  | { ok: true; database: string; location: 'local' | 'remote' }
  | { ok: false; error: string };

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { checkMigrationRequest } = require('../scripts/migrate-deploy.cjs') as {
  checkMigrationRequest: (
    argv: string[],
    env: Record<string, string | undefined>,
  ) => MigrationCheck;
};

const backendDir = join(__dirname, '..');
const scripts = (
  JSON.parse(readFileSync(join(backendDir, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

// Anything that changes a database schema.
const SCHEMA_CHANGE =
  /migrate\s+(deploy|dev|reset)|db\s+push|migrate-deploy\.cjs/;

describe('deployment configuration: starting the app never migrates', () => {
  // Scripts a host or a developer runs as part of build, install or start,
  // including npm's automatic pre/post hooks around them.
  const ordinary = Object.keys(scripts).filter((name) =>
    /^(pre|post)?(build|install|start(:.*)?)$/.test(name),
  );

  it('covers the start, build and install scripts', () => {
    expect(ordinary).toEqual(
      expect.arrayContaining(['build', 'start', 'start:prod', 'postinstall']),
    );
  });

  it.each(ordinary)('script "%s" contains no migration', (name) => {
    expect(scripts[name]).not.toMatch(SCHEMA_CHANGE);
  });

  it('starts production from the compiled build only', () => {
    expect(scripts['start:prod']).toBe('node dist/main');
  });

  it('applies migrations only through the guarded, explicit command', () => {
    const migrating = Object.keys(scripts).filter((name) =>
      SCHEMA_CHANGE.test(scripts[name]),
    );
    expect(migrating).toEqual(['db:migrate:deploy']);
  });

  it('the Netlify build command does not migrate', () => {
    const toml = readFileSync(join(backendDir, 'netlify.toml'), 'utf8');
    expect(toml).not.toMatch(SCHEMA_CHANGE);
  });
});

describe('guarded migration command (scripts/migrate-deploy.cjs)', () => {
  const env = {
    DATABASE_URL: 'postgresql://user:fake-pass@db.host.example:5432/maad_prod',
  };
  const confirmed = ['--confirm-database=maad_prod', '--backup-verified'];

  it('runs only with a matching database name and a verified backup', () => {
    expect(checkMigrationRequest(confirmed, env)).toEqual({
      ok: true,
      database: 'maad_prod',
      location: 'remote',
    });
  });

  it.each([
    ['no DATABASE_URL', confirmed, {}],
    ['an invalid URL', confirmed, { DATABASE_URL: 'not a url' }],
    [
      'a non-PostgreSQL URL',
      confirmed,
      { DATABASE_URL: 'mysql://u:p@h:3306/maad_prod' },
    ],
    ['no confirmation', ['--backup-verified'], env],
    [
      'a different database name',
      ['--confirm-database=maad_local', '--backup-verified'],
      env,
    ],
    ['no backup statement', ['--confirm-database=maad_prod'], env],
  ])('refuses with %s', (_, argv, environment) => {
    const result = checkMigrationRequest(argv, environment);
    expect(result.ok).toBe(false);
  });

  it('never echoes the host, user or password in its messages', () => {
    const outcomes = [
      checkMigrationRequest(confirmed, env),
      checkMigrationRequest(['--confirm-database=other'], env),
      checkMigrationRequest(['--confirm-database=maad_prod'], env),
    ];
    expect(JSON.stringify(outcomes)).not.toMatch(/fake-pass|user|db\.host/);
  });

  it('labels a local database as local', () => {
    expect(
      checkMigrationRequest(
        ['--confirm-database=maad_local', '--backup-verified'],
        {
          DATABASE_URL: 'postgresql://u:p@127.0.0.1:5437/maad_local',
        },
      ),
    ).toMatchObject({ ok: true, location: 'local' });
  });
});
