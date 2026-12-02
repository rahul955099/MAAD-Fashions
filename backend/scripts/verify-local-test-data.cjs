// LOCAL ONLY: verifies disposable accounts and products through loopback APIs.
require('dotenv/config');

const fs = require('node:fs');
const path = require('node:path');

const EXPECTED = {
  host: '127.0.0.1',
  port: '5435',
  database: 'maad_fashions_dev',
  username: 'maad_app_user',
};
const API_BASE_URL = 'http://127.0.0.1:3000';
const EXPECTED_PRODUCTS = [
  'LOCAL TEST PRODUCT - FESTIVE DRESS',
  'LOCAL TEST PRODUCT - SILK SAREE',
  'LOCAL TEST PRODUCT - KIDS PARTY DRESS',
  'LOCAL TEST PRODUCT - CUSTOM FROCK',
];

function assertExpectedDatabase() {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    throw new Error('DATABASE_URL is unavailable.');
  }

  const url = new URL(rawUrl);
  if (
    url.protocol !== 'postgresql:' ||
    url.hostname !== EXPECTED.host ||
    (url.port || '5432') !== EXPECTED.port ||
    decodeURIComponent(url.pathname.replace(/^\/+/, '')) !==
      EXPECTED.database ||
    decodeURIComponent(url.username) !== EXPECTED.username
  ) {
    throw new Error('Database target does not match the approved local database.');
  }
}

function readCredentials() {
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

  return JSON.parse(fs.readFileSync(credentialsPath, 'utf8'));
}

async function postLogin(route, email, password, expectedRole) {
  const response = await fetch(`${API_BASE_URL}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    throw new Error(`Local login returned HTTP ${response.status}.`);
  }

  const result = await response.json();
  if (
    typeof result?.accessToken !== 'string' ||
    !result.accessToken ||
    result.user?.role !== expectedRole
  ) {
    throw new Error('Local login returned an unexpected response.');
  }
}

async function main() {
  assertExpectedDatabase();
  const credentials = readCredentials();

  await postLogin(
    '/auth/login',
    credentials.customerEmail,
    credentials.customerPassword,
    'CUSTOMER',
  );
  console.log('Customer login: PASS (CUSTOMER role).');

  await postLogin(
    '/auth/admin-login',
    credentials.adminEmail,
    credentials.adminPassword,
    'ADMIN',
  );
  console.log('Admin login: PASS (ADMIN role).');

  const response = await fetch(`${API_BASE_URL}/products`);
  if (!response.ok) {
    throw new Error(`Local products API returned HTTP ${response.status}.`);
  }

  const products = await response.json();
  if (!Array.isArray(products)) {
    throw new Error('Local products API returned an unexpected response.');
  }

  const matchingProducts = products.filter((product) =>
    EXPECTED_PRODUCTS.includes(product?.name),
  );
  if (
    matchingProducts.length !== EXPECTED_PRODUCTS.length ||
    matchingProducts.some(
      (product) =>
        !Number.isSafeInteger(product.id) ||
        product.id < 1 ||
        product.isActive !== true,
    )
  ) {
    throw new Error('Local products API did not return all active test products.');
  }

  console.log(
    `Public products API: PASS (${matchingProducts.length} active local test products).`,
  );
}

main().catch(() => {
  console.error(
    'Local API verification failed. Credentials, tokens, and response bodies were not logged.',
  );
  process.exitCode = 1;
});
