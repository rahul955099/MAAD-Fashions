// LOCAL ONLY: seeds disposable records in the explicitly verified local database.
require('dotenv/config');

const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { Client } = require('pg');

const EXPECTED = {
  host: '127.0.0.1',
  port: '5435',
  database: 'maad_fashions_dev',
  username: 'maad_app_user',
};

const USERS = [
  {
    key: 'customer',
    name: 'LOCAL TEST CUSTOMER',
    email: 'local-test-customer@maad-fashions.invalid',
    role: 'CUSTOMER',
  },
  {
    key: 'admin',
    name: 'LOCAL TEST ADMIN',
    email: 'local-test-admin@maad-fashions.invalid',
    role: 'ADMIN',
  },
];

const PRODUCTS = [
  {
    name: 'LOCAL TEST PRODUCT - FESTIVE DRESS',
    description: 'LOCAL TEST DATA ONLY: Phase 5B disposable product 01.',
    price: '1599.00',
    category: 'Dresses',
    subCategory: null,
    stock: 25,
  },
  {
    name: 'LOCAL TEST PRODUCT - SILK SAREE',
    description: 'LOCAL TEST DATA ONLY: Phase 5B disposable product 02.',
    price: '2199.00',
    category: 'Sarees',
    subCategory: null,
    stock: 25,
  },
  {
    name: 'LOCAL TEST PRODUCT - KIDS PARTY DRESS',
    description: 'LOCAL TEST DATA ONLY: Phase 5B disposable product 03.',
    price: '799.00',
    category: 'Kids Wear',
    subCategory: 'Party Wear',
    stock: 25,
  },
  {
    name: 'LOCAL TEST PRODUCT - CUSTOM FROCK',
    description: 'LOCAL TEST DATA ONLY: Phase 5B disposable product 04.',
    price: '1299.00',
    category: 'Customised',
    subCategory: 'Frock',
    stock: 25,
  },
];

function assertExpectedDatabase() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error('DATABASE_URL is unavailable.');
  }

  const url = new URL(rawUrl);
  const actual = {
    host: url.hostname,
    port: url.port || '5432',
    database: decodeURIComponent(url.pathname.replace(/^\/+/, '')),
    username: decodeURIComponent(url.username),
  };

  if (
    url.protocol !== 'postgresql:' ||
    actual.host !== EXPECTED.host ||
    actual.port !== EXPECTED.port ||
    actual.database !== EXPECTED.database ||
    actual.username !== EXPECTED.username
  ) {
    throw new Error('Database target does not match the approved local database.');
  }
}

function getCredentialsPath() {
  const configuredPath = process.env.LOCAL_TEST_CREDENTIALS_FILE;
  if (!configuredPath || !path.isAbsolute(configuredPath)) {
    throw new Error('An absolute external credentials-file path is required.');
  }

  const credentialsPath = path.resolve(configuredPath);
  const repositoryRoot = path.resolve(__dirname, '..', '..');
  const relativePath = path.relative(repositoryRoot, credentialsPath);
  if (
    relativePath === '' ||
    (!path.isAbsolute(relativePath) &&
      relativePath !== '..' &&
      !relativePath.startsWith(`..${path.sep}`))
  ) {
    throw new Error('The credentials file must be outside the repository.');
  }

  return credentialsPath;
}

async function getExistingCounts(client) {
  const result = await client.query(
    `SELECT
       (SELECT COUNT(*) FROM "User" WHERE email = ANY($1::text[])) AS users,
       (SELECT COUNT(*) FROM "Product" WHERE name = ANY($2::text[])) AS products`,
    [
      USERS.map(({ email }) => email),
      PRODUCTS.map(({ name }) => name),
    ],
  );

  return {
    users: Number(result.rows[0].users),
    products: Number(result.rows[0].products),
  };
}

function readCredentials(credentialsPath) {
  const credentials = JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));

  for (const user of USERS) {
    const password = credentials[`${user.key}Password`];
    if (
      credentials[`${user.key}Email`] !== user.email ||
      typeof password !== 'string' ||
      Buffer.byteLength(password, 'utf8') < 8 ||
      Buffer.byteLength(password, 'utf8') > 72 ||
      !/[a-z]/.test(password) ||
      !/[A-Z]/.test(password) ||
      !/\d/.test(password)
    ) {
      throw new Error('The external credentials file is invalid.');
    }
  }

  return credentials;
}

function assertMatchingProduct(existing, expected) {
  if (
    existing.description !== expected.description ||
    Number(existing.price) !== Number(expected.price) ||
    existing.category !== expected.category ||
    existing.subCategory !== expected.subCategory ||
    existing.stock !== expected.stock ||
    existing.isActive !== true
  ) {
    throw new Error('A product name is already in use by non-matching data.');
  }
}

async function seed(client, credentials) {
  const passwordHashes = new Map();
  for (const user of USERS) {
    passwordHashes.set(
      user.key,
      await bcrypt.hash(credentials[`${user.key}Password`], 12),
    );
  }

  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [905215, 5]);

    const existingUsersResult = await client.query(
      `SELECT id, name, email, role, "passwordHash"
       FROM "User"
       WHERE email = ANY($1::text[])
       FOR UPDATE`,
      [USERS.map(({ email }) => email)],
    );
    const existingUsers = new Map(
      existingUsersResult.rows.map((user) => [user.email, user]),
    );

    for (const user of USERS) {
      const existing = existingUsers.get(user.email);
      if (!existing) {
        continue;
      }

      const passwordMatches = await bcrypt.compare(
        credentials[`${user.key}Password`],
        existing.passwordHash,
      );
      if (
        existing.name !== user.name ||
        existing.role !== user.role ||
        !passwordMatches
      ) {
        throw new Error('A test account identifier is already in use.');
      }
    }

    const existingProductsResult = await client.query(
      `SELECT id, name, description, price::text AS price, category,
              "subCategory", stock, "isActive"
       FROM "Product"
       WHERE name = ANY($1::text[])
       ORDER BY id
       FOR UPDATE`,
      [PRODUCTS.map(({ name }) => name)],
    );
    const existingProducts = new Map();

    for (const product of existingProductsResult.rows) {
      if (existingProducts.has(product.name)) {
        throw new Error('Duplicate local test product names already exist.');
      }
      existingProducts.set(product.name, product);
    }

    for (const product of PRODUCTS) {
      const existing = existingProducts.get(product.name);
      if (existing) {
        assertMatchingProduct(existing, product);
      }
    }

    for (const user of USERS) {
      if (existingUsers.has(user.email)) {
        continue;
      }

      await client.query(
        `INSERT INTO "User"
           (name, email, phone, "passwordHash", role, "createdAt", "updatedAt")
         VALUES ($1, $2, NULL, $3, $4::"UserRole", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [user.name, user.email, passwordHashes.get(user.key), user.role],
      );
    }

    for (const product of PRODUCTS) {
      if (existingProducts.has(product.name)) {
        continue;
      }

      await client.query(
        `INSERT INTO "Product"
           (name, description, price, category, "subCategory", stock,
            "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
        [
          product.name,
          product.description,
          product.price,
          product.category,
          product.subCategory,
          product.stock,
        ],
      );
    }

    const verifiedUsers = await client.query(
      `SELECT id, name, email, role
       FROM "User"
       WHERE email = ANY($1::text[])`,
      [USERS.map(({ email }) => email)],
    );
    const verifiedProducts = await client.query(
      `SELECT id, name, description, price::text AS price, category,
              "subCategory", stock, "isActive"
       FROM "Product"
       WHERE name = ANY($1::text[])
       ORDER BY name`,
      [PRODUCTS.map(({ name }) => name)],
    );

    const verifiedUsersByEmail = new Map(
      verifiedUsers.rows.map((user) => [user.email, user]),
    );
    for (const user of USERS) {
      const record = verifiedUsersByEmail.get(user.email);
      if (
        !record ||
        record.name !== user.name ||
        record.role !== user.role
      ) {
        throw new Error('Test account verification failed.');
      }
    }

    const verifiedProductsByName = new Map(
      verifiedProducts.rows.map((product) => [product.name, product]),
    );
    for (const product of PRODUCTS) {
      const record = verifiedProductsByName.get(product.name);
      if (!record) {
        throw new Error('Test product verification failed.');
      }
      assertMatchingProduct(record, product);
    }

    await client.query('COMMIT');

    const createdUsers = USERS.map((user) => ({
      ...user,
      id: verifiedUsersByEmail.get(user.email).id,
      action: existingUsers.has(user.email) ? 'verified-existing' : 'created',
    }));
    const createdProducts = PRODUCTS.map((product) => ({
      id: verifiedProductsByName.get(product.name).id,
      name: product.name,
      category: product.category,
      action: existingProducts.has(product.name) ? 'verified-existing' : 'created',
    }));

    return { users: createdUsers, products: createdProducts };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

async function main() {
  assertExpectedDatabase();
  const credentialsPath = getCredentialsPath();
  const preflight = process.argv.includes('--preflight');
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });

  await client.connect();
  try {
    if (preflight) {
      const counts = await getExistingCounts(client);
      if (
        (counts.users > 0 || counts.products > 0) &&
        !fs.existsSync(credentialsPath)
      ) {
        throw new Error(
          'Matching test records exist but their external credential file is unavailable.',
        );
      }
      console.log(
        `Read-only preflight passed; existing matching records: ${counts.users} account(s), ${counts.products} product(s).`,
      );
      return;
    }

    if (process.argv.length > 2) {
      throw new Error('Unsupported local seed option.');
    }

    const credentials = readCredentials(credentialsPath);
    const result = await seed(client, credentials);

    for (const user of result.users) {
      console.log(
        `${user.name} (${user.email}, ${user.role}): ${user.action}, id ${user.id}`,
      );
    }
    for (const product of result.products) {
      console.log(
        `${product.name} (${product.category}): ${product.action}, id ${product.id}`,
      );
    }
  } finally {
    await client.end();
  }
}

main().catch(() => {
  console.error(
    'Local-only data setup stopped. No credentials or connection details were logged.',
  );
  process.exitCode = 1;
});
