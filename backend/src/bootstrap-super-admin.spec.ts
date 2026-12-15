// Target checks of scripts/bootstrap-super-admin.cjs. Pure functions only:
// these tests never connect to a database.

type BootstrapCheck =
  | {
      ok: true;
      email: string;
      database: string;
      location: 'local' | 'remote';
      confirmDatabase: string | undefined;
      claim: boolean;
    }
  | { ok: false; error: string };

type DeliveryCheck =
  | { ok: true; mode: 'email' | 'print'; frontend: string }
  | { ok: false; error: string };

const { checkBootstrapRequest, checkConnectedDatabase, checkDelivery } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('../scripts/bootstrap-super-admin.cjs') as {
    checkDelivery: (
      location: 'local' | 'remote',
      env: Record<string, string | undefined>,
    ) => DeliveryCheck;
    checkBootstrapRequest: (
      argv: string[],
      env: Record<string, string | undefined>,
    ) => BootstrapCheck;
    checkConnectedDatabase: (
      connectedDatabase: string | undefined,
      confirmDatabase: string | undefined,
    ) => { ok: true } | { ok: false; error: string };
  };

const stagingUrl =
  'postgresql://staging_user:fake-pass@dpg-fake-a.oregon-postgres.render.com/maad_staging';
const stagingEnv = { DATABASE_URL: `${stagingUrl}?sslmode=verify-full` };
const localEnv = {
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5437/maad_local',
};
const email = ['--email', 'Owner@Example.com'];
const remote = [...email, '--allow-remote-database'];

describe('bootstrap-super-admin: request checks before connecting', () => {
  it('accepts the remote staging database when confirmed exactly', () => {
    expect(
      checkBootstrapRequest(
        [...remote, '--confirm-database=maad_staging'],
        stagingEnv,
      ),
    ).toEqual({
      ok: true,
      email: 'owner@example.com',
      database: 'maad_staging',
      location: 'remote',
      confirmDatabase: 'maad_staging',
      claim: false,
    });
  });

  it.each([
    ['a different name', '--confirm-database=maad_prod'],
    ['a different case', '--confirm-database=MAAD_STAGING'],
    ['a prefix', '--confirm-database=maad'],
    ['extra characters', '--confirm-database=maad_staging2'],
    ['surrounding spaces', '--confirm-database= maad_staging'],
  ])('refuses the staging URL confirmed with %s', (_, flag) => {
    const result = checkBootstrapRequest([...remote, flag], stagingEnv);
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/does not match/);
  });

  it('refuses a URL for another database even when maad_staging is typed', () => {
    const result = checkBootstrapRequest(
      [...remote, '--confirm-database=maad_staging'],
      {
        DATABASE_URL:
          'postgresql://u:fake-pass@containers.railway.example:6543/railway?sslmode=verify-full',
      },
    );
    expect(result.ok).toBe(false);
  });

  it.each([
    ['no confirmation', remote],
    ['a bare flag', [...remote, '--confirm-database']],
    [
      'the space-separated form',
      [...remote, '--confirm-database', 'maad_staging'],
    ],
    ['an empty name', [...remote, '--confirm-database=']],
    [
      'the flag twice',
      [
        ...remote,
        '--confirm-database=maad_staging',
        '--confirm-database=maad_staging',
      ],
    ],
  ])('refuses a remote database with %s', (_, argv) => {
    expect(checkBootstrapRequest(argv, stagingEnv).ok).toBe(false);
  });

  it('still requires --allow-remote-database for a remote database', () => {
    const result = checkBootstrapRequest(
      [...email, '--confirm-database=maad_staging'],
      stagingEnv,
    );
    expect(result).toEqual({
      ok: false,
      error:
        'Refusing to modify a remote database without --allow-remote-database.',
    });
  });

  it.each([
    [
      'no email',
      ['--allow-remote-database', '--confirm-database=maad_staging'],
    ],
    [
      'an invalid email',
      [
        '--email',
        'not-an-email',
        '--allow-remote-database',
        '--confirm-database=maad_staging',
      ],
    ],
  ])('still requires a valid email: %s', (_, argv) => {
    expect(checkBootstrapRequest(argv, stagingEnv)).toEqual({
      ok: false,
      error: 'Provide the Super Admin email with --email.',
    });
  });

  it.each([
    ['no DATABASE_URL', {}],
    ['an invalid URL', { DATABASE_URL: 'not a url' }],
    [
      'a non-PostgreSQL URL',
      { DATABASE_URL: 'mysql://u:p@h:3306/maad_staging' },
    ],
    ['no database name', { DATABASE_URL: 'postgresql://u:p@h.example:5432/' }],
  ])('refuses %s', (_, environment) => {
    expect(
      checkBootstrapRequest(
        [...remote, '--confirm-database=maad_staging'],
        environment,
      ).ok,
    ).toBe(false);
  });

  it('keeps local runs working without a confirmation', () => {
    expect(checkBootstrapRequest(email, localEnv)).toMatchObject({
      ok: true,
      location: 'local',
      database: 'maad_local',
      confirmDatabase: undefined,
      claim: false,
    });
  });

  it('holds a local run to the same rule when a name is confirmed', () => {
    expect(
      checkBootstrapRequest(
        [...email, '--confirm-database=maad_local'],
        localEnv,
      ).ok,
    ).toBe(true);
    expect(
      checkBootstrapRequest(
        [...email, '--confirm-database=maad_staging'],
        localEnv,
      ).ok,
    ).toBe(false);
  });

  it('never echoes the host, user or password in its messages', () => {
    const outcomes = [
      checkBootstrapRequest(
        [...remote, '--confirm-database=maad_staging'],
        stagingEnv,
      ),
      checkBootstrapRequest(
        [...remote, '--confirm-database=other'],
        stagingEnv,
      ),
      checkBootstrapRequest(remote, stagingEnv),
      checkBootstrapRequest(email, stagingEnv),
    ];
    expect(JSON.stringify(outcomes)).not.toMatch(
      /fake-pass|staging_user|dpg-fake|render\.com/,
    );
  });
});

describe('bootstrap-super-admin: remote databases need verified TLS', () => {
  const confirmed = [...remote, '--confirm-database=maad_staging'];
  const withQuery = (query: string) => ({
    DATABASE_URL: `${stagingUrl}${query}`,
  });

  it('refuses the Render external URL as copied (no sslmode)', () => {
    const result = checkBootstrapRequest(confirmed, withQuery(''));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/sslmode=verify-full/);
  });

  it.each([
    ['sslmode=disable', '?sslmode=disable'],
    ['sslmode=allow', '?sslmode=allow'],
    ['sslmode=no-verify', '?sslmode=no-verify'],
    ['an empty sslmode', '?sslmode='],
    ['an unknown sslmode', '?sslmode=on'],
    ['an upper-case sslmode pg does not recognise', '?sslmode=VERIFY-FULL'],
    [
      'sslaccept=accept_invalid_certs',
      '?sslmode=verify-full&sslaccept=accept_invalid_certs',
    ],
    ['libpq-compatible require', '?uselibpqcompat=true&sslmode=require'],
    ['libpq-compatible prefer', '?uselibpqcompat=true&sslmode=prefer'],
    ['libpq-compatible verify-ca', '?uselibpqcompat=true&sslmode=verify-ca'],
  ])('refuses %s', (_, query) => {
    const result = checkBootstrapRequest(confirmed, withQuery(query));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/sslmode=verify-full/);
  });

  it.each([
    ['sslmode=verify-full', '?sslmode=verify-full'],
    ['sslmode=require (pg 8 verifies fully)', '?sslmode=require'],
    [
      'libpq-compatible require with a CA file',
      '?uselibpqcompat=true&sslmode=require&sslrootcert=/etc/secrets/db-ca.pem',
    ],
    [
      'verify-full after other options',
      '?connect_timeout=10&sslmode=verify-full',
    ],
  ])('accepts %s', (_, query) => {
    expect(checkBootstrapRequest(confirmed, withQuery(query))).toMatchObject({
      ok: true,
      database: 'maad_staging',
      location: 'remote',
    });
  });

  it('checks TLS before the database name, so no remote run skips it', () => {
    const result = checkBootstrapRequest(
      [...remote, '--confirm-database=maad_staging'],
      withQuery('?sslmode=disable'),
    );
    expect(!result.ok && result.error).toMatch(/TLS/);
  });

  it('leaves local databases without sslmode working as before', () => {
    expect(checkBootstrapRequest(email, localEnv)).toMatchObject({ ok: true });
    expect(
      checkBootstrapRequest(email, {
        DATABASE_URL: 'postgresql://u:p@localhost:5437/maad_local',
      }),
    ).toMatchObject({ ok: true, location: 'local' });
  });

  it('never echoes the host, user or password in TLS messages', () => {
    const outcomes = ['', '?sslmode=disable', '?sslmode=no-verify'].map((q) =>
      checkBootstrapRequest(confirmed, withQuery(q)),
    );
    expect(JSON.stringify(outcomes)).not.toMatch(
      /fake-pass|staging_user|dpg-fake|render\.com/,
    );
  });
});

describe('bootstrap-super-admin: check on the live connection', () => {
  it('accepts a connection that reached maad_staging', () => {
    expect(checkConnectedDatabase('maad_staging', 'maad_staging')).toEqual({
      ok: true,
    });
  });

  it.each([['maad_prod'], ['railway'], ['MAAD_STAGING'], [''], [undefined]])(
    'refuses a connection that reached %p',
    (connected) => {
      expect(checkConnectedDatabase(connected, 'maad_staging')).toEqual({
        ok: false,
        error:
          'The connected database is not "maad_staging". Nothing was changed.',
      });
    },
  );

  it('skips the live check only when no name was confirmed (local runs)', () => {
    expect(checkConnectedDatabase('maad_local', undefined)).toEqual({
      ok: true,
    });
  });
});

describe('bootstrap-super-admin: script order', () => {
  // The live-database check must run before the transaction that writes.
  it('verifies current_database() before BEGIN', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(
      `${__dirname}/../scripts/bootstrap-super-admin.cjs`,
      'utf8',
    );
    const check = source.indexOf('SELECT current_database()');
    const begin = source.indexOf("client.query('BEGIN')");
    expect(check).toBeGreaterThan(-1);
    expect(begin).toBeGreaterThan(check);
  });
});

describe('bootstrap-super-admin: how the setup link is delivered', () => {
  // Fake values only; nothing is sent by these tests.
  const mail = {
    MAIL_PROVIDER: 'resend',
    RESEND_API_KEY: 're_fake_key_for_tests',
    MAIL_FROM: 'MAAD Fashions <no-reply@maad.example>',
  };

  it('refuses a remote run without e-mail settings, before connecting', () => {
    for (const env of [
      {},
      { ...mail, MAIL_PROVIDER: 'log' },
      { ...mail, RESEND_API_KEY: 'not-a-key' },
      { ...mail, MAIL_FROM: 'no sender' },
    ]) {
      const result = checkDelivery('remote', {
        ...env,
        FRONTEND_URL: 'https://maad.example',
      });
      expect(result).toMatchObject({ ok: false });
      expect(JSON.stringify(result)).toMatch(/must be e-mailed/);
    }
  });

  it('refuses a remote run whose storefront address is not https', () => {
    for (const FRONTEND_URL of [
      undefined,
      'http://maad.example',
      'https://maad.example/path',
    ]) {
      expect(checkDelivery('remote', { ...mail, FRONTEND_URL })).toMatchObject({
        ok: false,
      });
    }
  });

  it('e-mails remote links and never prints them', () => {
    expect(
      checkDelivery('remote', {
        ...mail,
        FRONTEND_URL: 'https://maad.example/,https://www.maad.example',
      }),
    ).toEqual({ ok: true, mode: 'email', frontend: 'https://maad.example' });
  });

  it('prints the link locally only when no e-mail is configured', () => {
    expect(checkDelivery('local', {})).toEqual({
      ok: true,
      mode: 'print',
      frontend: 'http://localhost:5173',
    });
    expect(checkDelivery('local', mail)).toMatchObject({ mode: 'email' });
  });

  it('never echoes the API key', () => {
    const result = checkDelivery('remote', {
      ...mail,
      FRONTEND_URL: 'http://x',
    });
    expect(JSON.stringify(result)).not.toContain(mail.RESEND_API_KEY);
  });
});

describe('bootstrap-super-admin: changes no account', () => {
  it('never writes the User table, so the role is assigned only by the e-mailed link', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { readFileSync } = require('node:fs') as typeof import('node:fs');
    const source = readFileSync(
      `${__dirname}/../scripts/bootstrap-super-admin.cjs`,
      'utf8',
    );
    expect(source).not.toMatch(/(UPDATE|INSERT INTO)\s+"User"/);
    expect(source).not.toMatch(/passwordHash/);
    // The token itself is never stored, only its SHA-256 hash.
    expect(source).toMatch(/createHash\('sha256'\)/);
  });
});

describe('bootstrap-super-admin: account claim (--claim-existing-account)', () => {
  const claimArgs = [
    ...remote,
    '--confirm-database=maad_staging',
    '--claim-existing-account',
  ];
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { readFileSync } = require('node:fs') as typeof import('node:fs');
  const source = readFileSync(
    `${__dirname}/../scripts/bootstrap-super-admin.cjs`,
    'utf8',
  );
  const claimSource = source.slice(
    source.indexOf('async function openAccountClaim'),
    source.indexOf('async function main'),
  );

  it('is off unless the flag is given', () => {
    expect(
      checkBootstrapRequest(
        [...remote, '--confirm-database=maad_staging'],
        stagingEnv,
      ),
    ).toMatchObject({ ok: true, claim: false });
    expect(checkBootstrapRequest(claimArgs, stagingEnv)).toMatchObject({
      ok: true,
      claim: true,
      email: 'owner@example.com',
    });
  });

  it('keeps every remote-target and TLS check', () => {
    // No --allow-remote-database.
    expect(
      checkBootstrapRequest(
        [
          ...email,
          '--confirm-database=maad_staging',
          '--claim-existing-account',
        ],
        stagingEnv,
      ),
    ).toMatchObject({ ok: false });
    // No confirmed name.
    expect(
      checkBootstrapRequest(
        [...remote, '--claim-existing-account'],
        stagingEnv,
      ),
    ).toMatchObject({ ok: false });
    // No verified TLS.
    expect(
      checkBootstrapRequest(claimArgs, { DATABASE_URL: stagingUrl }),
    ).toMatchObject({ ok: false });
  });

  it('sends no e-mail and creates, stores or prints no token', () => {
    expect(claimSource.length).toBeGreaterThan(0);
    expect(claimSource).not.toMatch(/fetch\(|sendSetupEmail|RESEND_API_KEY/);
    expect(claimSource).not.toMatch(/randomBytes|tokenHash|#token=/);
  });

  it('only opens a claim for an existing, active customer and no existing Super Admin', () => {
    expect(claimSource).toMatch(/role = 'SUPER_ADMIN' FOR UPDATE/);
    expect(claimSource).toMatch(/user\.role !== 'CUSTOMER'/);
    expect(claimSource).toMatch(/!user\.isActive/);
    expect(claimSource).toMatch(/'ACCOUNT_CLAIM'/);
    expect(claimSource).toMatch(/SUPER_ADMIN_SETUP_REQUESTED/);
  });

  it('verifies current_database() before every BEGIN', () => {
    const begins = [...source.matchAll(/client\.query\('BEGIN'\)/g)].map(
      (m) => m.index,
    );
    expect(begins.length).toBe(2);
    for (const begin of begins) {
      const check = source.lastIndexOf('SELECT current_database()', begin);
      const previousFn = source.lastIndexOf('async function', begin);
      expect(check).toBeGreaterThan(previousFn);
    }
  });
});
