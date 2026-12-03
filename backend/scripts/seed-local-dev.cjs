// LOCAL DEVELOPMENT ONLY - run through `npm run local:seed`, which verifies
// DATABASE_URL points at the isolated maad_local database before this runs.
//
// Idempotent: creates a local admin account (once) and a small sample
// catalog using MAAD Fashions' own brand images. Existing rows are never
// modified or deleted. The admin password is random, written only to the
// untracked file backend/.local-dev-credentials.json, and never printed.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { Client } = require('pg');

const BACKEND_DIR = path.resolve(__dirname, '..');
const REPO_DIR = path.resolve(BACKEND_DIR, '..');
const CREDENTIALS_FILE = path.join(BACKEND_DIR, '.local-dev-credentials.json');
const UPLOADS_DIR = path.resolve(
  process.env.LOCAL_UPLOADS_DIR || path.join(BACKEND_DIR, 'uploads'),
);

const ADMIN = {
  name: 'Local Admin',
  email: 'local-admin@maad-fashions.invalid',
};

const PRODUCTS = [
  {
    name: 'Rose Anarkali Party Dress',
    description:
      'Flowing anarkali silhouette with a fitted bodice. Local development sample product.',
    price: '1899.00',
    category: 'Dresses',
    subCategory: null,
    stock: 15,
    image: 'src/assets/maad-dress.png',
  },
  {
    name: 'Classic Silk Saree',
    description:
      'Soft silk saree with a contrast border and matching blouse piece. Local development sample product.',
    price: '2499.00',
    category: 'Sarees',
    subCategory: null,
    stock: 10,
    image: 'src/assets/maad-saree.png',
  },
  {
    name: 'Festive Lehenga Set',
    description:
      'Embroidered lehenga with blouse and dupatta for festive occasions. Local development sample product.',
    price: '3299.00',
    category: 'Dresses',
    subCategory: null,
    stock: 6,
    image: 'src/assets/maad-lehanga.png',
  },
  {
    name: 'Kids Festive Frock',
    description:
      'Comfortable festive frock for children. Local development sample product.',
    price: '999.00',
    category: 'Kids Wear',
    subCategory: 'Festive',
    stock: 12,
    image: 'src/assets/fashion.png',
  },
  {
    name: 'Custom Party Wear Stitching',
    description:
      'Party wear stitched to your measurements. Local development sample product.',
    price: '1499.00',
    category: 'Customised',
    subCategory: 'Party Wear',
    stock: 20,
    image: 'public/images/customised/fashion-dresses.png',
  },
  {
    name: 'Everyday Cotton Saree',
    description:
      'Lightweight cotton saree for daily wear. Local development sample product (low stock).',
    price: '1199.00',
    category: 'Sarees',
    subCategory: null,
    stock: 2,
    image: 'src/assets/maad-saree.png',
  },
];

function assertLocalDatabase() {
  const url = new URL(process.env.DATABASE_URL || '');
  if (
    url.hostname !== '127.0.0.1' ||
    url.port !== '5437' ||
    url.pathname !== '/maad_local'
  ) {
    throw new Error('Refusing to seed: not the isolated local database.');
  }
  const apiUrl = new URL(process.env.PUBLIC_API_URL || '');
  if (!['localhost', '127.0.0.1'].includes(apiUrl.hostname)) {
    throw new Error('Refusing to seed: PUBLIC_API_URL must be local.');
  }
  return apiUrl.toString().replace(/\/+$/, '');
}

function randomPassword() {
  // Guarantees upper, lower and digit (the API's password rules).
  return `Md${crypto.randomBytes(15).toString('base64url')}7a`;
}

function copyImage(relativeSource, apiBaseUrl) {
  const source = path.join(REPO_DIR, relativeSource);
  const extension = path.extname(source).toLowerCase().replace('.', '');
  if (!['png', 'jpg', 'jpeg', 'webp'].includes(extension)) {
    throw new Error(`Unsupported seed image: ${relativeSource}`);
  }
  const fileName = `${crypto.randomUUID()}.${extension === 'jpeg' ? 'jpg' : extension}`;
  const directory = path.join(UPLOADS_DIR, 'products');
  fs.mkdirSync(directory, { recursive: true });
  fs.copyFileSync(source, path.join(directory, fileName), fs.constants.COPYFILE_EXCL);
  return {
    url: `${apiBaseUrl}/uploads/products/${fileName}`,
    publicId: `local/products/${fileName}`,
  };
}

async function ensureAdmin(client) {
  const existing = await client.query(
    'SELECT id, role FROM "User" WHERE email = $1',
    [ADMIN.email],
  );
  if (existing.rowCount > 0) {
    if (existing.rows[0].role !== 'ADMIN') {
      throw new Error('Local admin email exists without the ADMIN role.');
    }
    return 'already present (password unchanged)';
  }

  const password = randomPassword();
  const passwordHash = await bcrypt.hash(password, 12);
  await client.query(
    `INSERT INTO "User" (name, email, "passwordHash", role, "createdAt", "updatedAt")
     VALUES ($1, $2, $3, 'ADMIN', NOW(), NOW())`,
    [ADMIN.name, ADMIN.email, passwordHash],
  );
  fs.writeFileSync(
    CREDENTIALS_FILE,
    `${JSON.stringify(
      {
        note: 'LOCAL DEVELOPMENT ONLY. Never commit or reuse elsewhere.',
        adminEmail: ADMIN.email,
        adminPassword: password,
        adminLoginUrl: 'http://localhost:5173/admin',
      },
      null,
      2,
    )}\n`,
    { flag: 'wx', mode: 0o600 },
  );
  return 'created';
}

async function main() {
  const apiBaseUrl = assertLocalDatabase();
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();

  try {
    await client.query('BEGIN');
    const adminResult = await ensureAdmin(client);

    let created = 0;
    for (const product of PRODUCTS) {
      const existing = await client.query(
        'SELECT id FROM "Product" WHERE name = $1',
        [product.name],
      );
      if (existing.rowCount > 0) continue;

      const inserted = await client.query(
        `INSERT INTO "Product"
           (name, description, price, category, "subCategory", stock, "isActive", "createdAt", "updatedAt")
         VALUES ($1, $2, $3, $4, $5, $6, true, NOW(), NOW())
         RETURNING id`,
        [
          product.name,
          product.description,
          product.price,
          product.category,
          product.subCategory,
          product.stock,
        ],
      );
      const image = copyImage(product.image, apiBaseUrl);
      await client.query(
        `INSERT INTO "ProductImage" (url, "publicId", "altText", "productId", "createdAt")
         VALUES ($1, $2, $3, $4, NOW())`,
        [image.url, image.publicId, product.name, inserted.rows[0].id],
      );
      created += 1;
    }

    await client.query('COMMIT');
    console.log(`Local admin account: ${adminResult}.`);
    console.log(
      `Sample products created: ${created} (skipped ${PRODUCTS.length - created} already present).`,
    );
    if (fs.existsSync(CREDENTIALS_FILE)) {
      console.log(
        'Admin login details: backend/.local-dev-credentials.json (untracked; not printed).',
      );
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(`Seed failed: ${error.message}`);
  process.exitCode = 1;
});
