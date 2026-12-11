# Deploying MAAD Fashions on Render — Step-by-Step Guide

> **Status:** preparation only. Nothing in this guide has been done yet.
> Follow it only after the blockers in the deployment report are fixed and
> each step marked **APPROVAL** has been approved.

**Who this is for:** someone deploying to Render for the first time.
**Time needed:** about 2–3 hours, plus DNS propagation (up to 48 hours, usually under 1 hour).

---

## 0. Before you start

### What you will build

| Part | Render service type | Address |
|---|---|---|
| Storefront and admin (Vue) | **Static Site** | `https://maadfashions.com` (main), `https://www.maadfashions.com` (redirects to main) |
| API (NestJS) | **Web Service** (Node) | `https://api.maadfashions.com` |
| Rate-limit store | **Key Value** (Redis) | Internal address only |
| Database | **Existing** PostgreSQL (provider still to be confirmed) | Never created or reset by this guide |

### Things you need

- A GitHub account with access to `rahul955099/MAAD-Fashions`.
- Your **GoDaddy** login. GoDaddy is the registrar and DNS host for `maadfashions.com`.
- A **Cloudinary** account (for images and videos).
- A **Resend** account (for e-mails).
- Access to the **existing production database** dashboard. This is still unknown; see §7.

### Rules for this whole guide

- Never paste a password, API key or database URL into chat, tickets, screenshots or Git.
- Do not click **Create Database** on Render for production. The existing database must be kept.
- Do not set a **Pre-Deploy Command** until the database migration is approved (§7).
- Use `node dist/main` as the start command. (`npm run start:prod` is the same thing; neither runs migrations any more. A unit test keeps it that way.)

---

## 1. Create a Render account

1. Go to <https://render.com> → **Get Started**.
2. Sign up with **GitHub**. This makes step 2 easier.
3. Verify your e-mail address.
4. Add a payment method: **Account Settings → Billing**.
   - Production should not use the Free plan, because free web services go to sleep after 15 minutes without traffic, and free services have no shell access.
   - Choose at least **Starter** for the Web Service.
5. Turn on two-factor authentication: **Account Settings → Security**.

## 2. Connect GitHub

1. Go to **Account Settings → Git Providers → GitHub → Connect**.
2. In the GitHub pop-up, choose **Only select repositories** and select `rahul955099/MAAD-Fashions`.
3. Click **Install & Authorize**.

---

## 3. Create the Redis store (Key Value) — **APPROVAL**

1. In the Render dashboard, click **New + → Key Value**.
2. Fill in:
   - **Name:** `maad-redis`
   - **Region:** the region closest to your database (see §7). All MAAD services must be in the **same region**.
   - **Maxmemory Policy:** `noeviction`. Rate-limit counters must not be silently deleted.
   - **Plan:** Starter, or the smallest paid plan. The free plan has no persistence.
3. Click **Create Key Value**.
4. Open the new service and go to **Connect → Internal**. Use the **Internal Key Value URL** (it starts with `redis://`). Do not copy it anywhere except the Web Service's environment settings (§5).
   - The internal URL stays inside Render's private network and needs no TLS.
   - Do **not** enable external access.

## 4. Create the backend Web Service — **APPROVAL**

1. Click **New + → Web Service**, choose **Git Provider**, then select `MAAD-Fashions`.
2. Fill in:

| Field | Value |
|---|---|
| Name | `maad-api` |
| Language | Node |
| Branch | `feature/maad-vue-backend-migration` |
| Region | Same as Key Value |
| Root Directory | `backend` |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `node dist/main` |
| Instance Type | Starter (or higher) |

3. Open **Advanced** and set:
   - **Health Check Path:** `/health/live` (liveness only; see §11.1 for why not `/health`)
   - **Pre-Deploy Command:** leave **empty** for now (see §7).
   - **Auto-Deploy:** **No**. Otherwise every push to the branch would deploy immediately.
4. Add the environment variables from §5 **before** clicking **Create Web Service**.

Notes:

- `--include=dev` is required because the Nest CLI and TypeScript are dev dependencies, and npm skips those when `NODE_ENV=production`.
- `npm ci` runs `postinstall`, which runs `prisma generate`. This only creates code; it does not touch any database.
- Render provides `PORT` automatically. The app already listens on all interfaces (checked: `0.0.0.0` and `::`).

## 5. Environment variables (names only)

Enter them in **Service → Environment → Add Environment Variable**. Use **Add from .env** only with a file that never leaves your computer.

### Backend (`maad-api`)

| Name | Value to enter | Notes |
|---|---|---|
| `NODE_ENV` | `production` | Required. The server refuses to start without it. |
| `NODE_VERSION` | `24` | Same as local development. |
| `DATABASE_URL` | Existing production database URL | Set **only after §7 is approved**. If the provider needs TLS, add `?sslmode=verify-full` (full certificate check). If the provider uses its own certificate authority, see §7.3. The API refuses `sslmode=no-verify` and other settings that switch certificate checks off. |
| `REDIS_URL` | Internal Key Value URL from §3 | Required in production. |
| `JWT_SECRET` | A **new** random value, at least 32 characters | Never reuse an old value: old ones are public in Git history. |
| `FRONTEND_URL` | `https://maadfashions.com,https://www.maadfashions.com` | Comma-separated, `https://` only, no paths. The **first** entry (the apex) is used in e-mail, invitation and Super Admin setup links. The API refuses to start if an entry is invalid. |
| `TRUST_PROXY_HOPS` | **Measured on staging** (§11.2); never guessed | Number of proxies in front of the API (0–3). The API refuses to start in production without it. Never `true`. |
| `MAIL_PROVIDER` | `resend` | **Required.** The API refuses to start in production when it is missing. `disabled` turns e-mail off on purpose (password reset and order e-mails then stop). `log` is refused in production. |
| `RESEND_API_KEY` | From Resend (starts with `re_`) | Checked at startup; the value is never printed. |
| `MAIL_FROM` | For example `MAAD Fashions <orders@maadfashions.com>` | The domain must be verified in Resend (§9). Test domains such as `example.com` are refused. |
| `CLOUDINARY_CLOUD_NAME` | From Cloudinary | **All three are required.** The API refuses to start if one is missing or malformed, and names the variable (never its value). |
| `CLOUDINARY_API_KEY` | From Cloudinary (digits only) | |
| `CLOUDINARY_API_SECRET` | From Cloudinary | |

**Do not set** `PORT`, `MEDIA_STORAGE`, `PUBLIC_API_URL`, `LOCAL_UPLOADS_DIR` or `HUGGINGFACE_TOKEN`. Production refuses `MEDIA_STORAGE=local`.

**How to create a strong `JWT_SECRET` on your own computer** (64 random characters, copied to the clipboard and never shown on screen):

```powershell
node -e "process.stdout.write(require('crypto').randomBytes(48).toString('base64url'))" | Set-Clipboard
```

Paste it straight into Render's value field, then copy something harmless to clear the clipboard. Do not save it anywhere else.

### Frontend (`maad-web`)

| Name | Value |
|---|---|
| `VITE_API_URL` | `https://api.maadfashions.com` |
| `NODE_VERSION` | `24` |

Everything that starts with `VITE_` becomes **public** inside the website's JavaScript. Never put a secret in the frontend.

## 6. Create the frontend Static Site — **APPROVAL**

1. Click **New + → Static Site** and select `MAAD-Fashions`.
2. Fill in:

| Field | Value |
|---|---|
| Name | `maad-web` |
| Branch | `feature/maad-vue-backend-migration` |
| Root Directory | *(leave empty: the repository root)* |
| Build Command | `npm ci --include=dev && npm run build` |
| Publish Directory | `dist` |
| Auto-Deploy | No |

3. Add the two environment variables from §5.
4. After it is created, open **Redirects/Rewrites** and add one rule:

| Source | Destination | Action |
|---|---|---|
| `/*` | `/index.html` | **Rewrite** |

   - This makes links like `/product/12`, `/admin/orders` or `/orders` work after a page refresh.
   - Render serves real files (JavaScript, images, videos) first and applies the rule only when no file matches.
   - Render does **not** read the Netlify `_redirects` file. It is harmless but ignored.

5. Open **Headers** and add these for path `/*`:

| Header | Value |
|---|---|
| `X-Frame-Options` | `DENY` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` |
| `Content-Security-Policy-Report-Only` | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; font-src 'self' data:; connect-src 'self' https://api.maadfashions.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` |

   Start with **Report-Only**. Check the browser console for a week. Then rename it to `Content-Security-Policy`. Product images can come from any HTTPS host that an admin enters, which is why `img-src` allows `https:`.

---

## 7. The existing production database — **APPROVAL, STOP HERE FIRST**

The database provider is **not yet confirmed**. Railway is only a lead from another developer's commit messages. The full evidence, the backup and restore plan, and the credential rotation plan are in [PRODUCTION_DATABASE_SAFETY.md](PRODUCTION_DATABASE_SAFETY.md). Until the provider is confirmed:

- Do **not** set `DATABASE_URL` on Render.
- Do **not** create a Render PostgreSQL database for production.
- Do **not** run any Prisma command against it.

### 7.1 Why this matters

The new code expects all **16** migrations. The existing database probably has only the first **10**: those 10 are byte-identical to the other developer's repository, which built it. If the new backend runs against a 10-migration database, sign-in and orders will fail, because the code reads new columns such as `User.isActive` and `User.tokenVersion`.

So the database must be migrated **before** the new backend serves real users. That needs its own approval.

### 7.2 Order of work (each step needs approval)

1. **Identify the provider.** Check the dashboards: Railway, then the Netlify site's environment variables or the Netlify DB extension, then Neon. Otherwise ask the previous developer.
2. **Get access to the database in your own name.** If it lives in someone else's account, ask for ownership transfer, or for a backup you can restore into a database you own.
3. **Create a read-only user** in the provider's console. Use it for all checks.
4. **Back up** (see §15). Confirm that the backup restores.
5. **Run the read-only checks** from the deployment report:
   - migration history;
   - checksums;
   - `prisma migrate status` and `prisma migrate diff`;
   - the data checks.
6. **Rehearse.** Restore the backup into a separate, temporary database and apply the 6 new migrations there first.
7. **Production migration window.** Take a fresh backup, then run the guarded migration command **once**, from the Render Shell of `maad-api`:

   ```bash
   npm run db:migrate:deploy -- --confirm-database=<database name> --backup-verified
   ```

   It refuses to run unless the name matches `DATABASE_URL`. Prisma's own output shows the database host: do not paste it into chat or tickets. Never use a Pre-Deploy Command for this, because it would run on every deploy.
8. Only then set `DATABASE_URL` on `maad-api` and deploy.

### 7.3 Connecting Render to an external database

- **SSL:** if the provider requires it, use `?sslmode=verify-full`. With the `pg` driver used by the app (8.x), `require` already means full verification, but `verify-full` says so explicitly and avoids a warning. Prisma's migration command treats `require` as "encrypt, don't verify", so migrations can succeed while the app fails with a certificate error. That happens when the provider uses its own certificate authority. **The fix is the provider's CA certificate, never `no-verify`:** download it from the provider and add it on Render as a **Secret File** (for example `db-ca.pem`, available at `/etc/secrets/db-ca.pem`). Then add `&sslrootcert=/etc/secrets/db-ca.pem` to the URL. Test this on staging first (`/health/ready` must show `database: up`).
- **Allow-list:** if the provider uses an IP allow-list, add the Web Service's outbound IP ranges. In Render, open the service and choose **Connect → Outbound**.
- **Pooling:** use the provider's **direct** (non-pooled) URL for migrations. A pooled URL (PgBouncer) is fine for the app, but never use it for `migrate deploy`.
- **Same region:** put the Render services in the region nearest the database.

---

## 8. Custom domains on Render — **APPROVAL**

1. **Frontend:** open `maad-web` → **Settings → Custom Domains → Add**, then enter `maadfashions.com`.
   - Render also adds `www.maadfashions.com` and redirects it to the main domain.
2. **Backend:** open `maad-api` → **Settings → Custom Domains → Add**, then enter `api.maadfashions.com`.
3. For each domain, Render shows the **exact DNS records** it needs: record type, host and value. Copy them from the dashboard. **Do not guess them.**

## 9. DNS at GoDaddy — **APPROVAL**

Current state, checked with public DNS on 2026-12-03:

| Item | Value |
|---|---|
| Registrar | GoDaddy |
| DNS (nameservers) | GoDaddy (`ns39` / `ns40.domaincontrol.com`) |
| Website | `maadfashions.com` shows a GoDaddy parked page (2 GoDaddy `A` records); `www` points to the apex. |
| E-mail | No MX or TXT records exist. |
| `api.maadfashions.com` | Does not exist yet. |

Steps:

1. Log in to GoDaddy → **My Products → Domains → maadfashions.com → DNS**.
2. Take a screenshot of the current records. That is your rollback.
3. If **Domain Forwarding** or **Parking** is on, turn it off.
4. Replace the 2 parked `@` `A` records with exactly what Render showed in §8.
5. Change `www` to the record Render showed.
6. Add the `api` record Render showed.
7. Leave TTL at the default.
8. Add Resend's records: open **Resend → Domains → Add domain**, enter `maadfashions.com`, and add the SPF, DKIM and (optional) DMARC records it shows. Resend uses a sub-domain such as `send.maadfashions.com`, so nothing existing is affected.
9. Back in Render, click **Verify** next to each domain.

Do **not** change the nameservers. The domain is also locked at the registrar (`client update prohibited`). That does not stop you from editing DNS records.

## 10. Check HTTPS

- Render issues certificates automatically after DNS verifies, usually within minutes.
- In the dashboard, each domain shows **Certificate Issued**.
- In a browser, open `https://maadfashions.com`, `https://www.maadfashions.com` and `https://api.maadfashions.com/health/ready`. Each should show a padlock, and `www` should redirect to the apex.
- `http://` addresses must redirect to `https://`. Render does this automatically.

## 11. Check the API health and the client-IP setting

### 11.1 Health: liveness and readiness

The API has three public health addresses. None of them needs a login, and their answers contain only up/down states, uptime and a timestamp: never hosts, URLs, passwords or error messages.

| Address | Question it answers | Checks | Answers |
|---|---|---|---|
| `/health/live` | **Liveness:** is the process running? | Nothing else | Always **200** while the process runs |
| `/health/ready` | **Readiness:** can it serve real requests? | PostgreSQL; Redis (required in production). Results are reused for 5 seconds, so frequent polling costs at most one database query and one Redis connection per 5 seconds. | **200** when ready, **503** when a required dependency is down |
| `/health` | Same as `/health/ready` (the original address, kept for existing monitors) | Same | Same |

**Why Render uses `/health/live`:** Render restarts or stops routing to an instance whose health check fails. A Redis or database outage is not fixed by restarting the API, and with a readiness check as the health check an outage would also take down browsing, which keeps working while only Redis is down. Liveness only fails when the process itself is stuck.

**The trade-off:** Render no longer checks the database or Redis during a deploy. A missing `DATABASE_URL` still stops the API from starting, but a wrong password or an unreachable database may only show up on the first request. So after **every** deploy:

1. Open `https://api.maadfashions.com/health/ready`. Expected:
   `{"status":"ok","checks":{"database":"up","redis":"up"},...}`.
2. A **503** with `"redis":"down"` or `"not-configured"`: `REDIS_URL` is wrong or missing.
3. A **503** with `"database":"down"`: `DATABASE_URL` or the database allow-list is wrong. If it does not recover, roll back (§16).

### 11.2 Client-IP check: measuring `TRUST_PROXY_HOPS` (staging, before go-live)

**Why:** rate limiting, login history and the audit log use the visitor's IP. The API reads it from `X-Forwarded-For`, trusting exactly `TRUST_PROXY_HOPS` proxies counted from the right.

- **If the value is too low,** every visitor shares one IP. Five wrong logins anywhere then block everyone for a minute.
- **If the value is too high,** visitors can fake their IP, escape the limit and write fake IPs into the audit log.

Render does not document how many proxies it uses. Reports suggest Cloudflare plus Render's own proxy, but **do not rely on that: measure it.**

**When to measure:**

- Measure on the address real users will use, `https://api.maadfashions.com`, after DNS is set up.
- The `onrender.com` address may take a different route, so it can need a different value.
- Measure again after any change to DNS, CDN or Render networking.

**Steps:**

1. Find your public IP address (search "what is my IP").
2. Set `TRUST_PROXY_HOPS=1` and deploy.
3. Send one wrong login **with a fake address in the header**:

   ```powershell
   curl.exe -s -X POST https://api.maadfashions.com/auth/login -H "content-type: application/json" -H "X-Forwarded-For: 1.2.3.4" --data '{"email":"nobody@example.com","password":"Wrong12345"}'
   ```

4. Open **Admin → Login history** and look at the newest entry for `nobody@example.com`:

   | It shows | Meaning | Action |
   |---|---|---|
   | **Your** public IP | Correct | Keep this value. |
   | A Render or Cloudflare address (often `10.x`, or one that changes between requests) | Too low | Increase by 1 and repeat from step 3. |
   | `1.2.3.4` | **Too high: spoofable** | Decrease by 1 and repeat. Never go live like this. |

5. The correct value is the **only** one that shows your real IP while the fake `1.2.3.4` is in the header.
6. Write the measured value and the date in your deployment notes.

**If Redis becomes unavailable:** sign-in, registration, password reset and the contact form answer **503** ("temporarily unavailable") until Redis is back, instead of running without rate limiting. Browsing and checkout of signed-in users keep working. The log shows one "Rate-limit store unavailable" line and one "reconnected" line, never the Redis address.

**Deploys and restarts:** on SIGTERM the API stops accepting new connections, finishes requests already in progress, and only then closes the database and Redis connections.

## 12. Test customer registration and login

Use a **new test e-mail address** that you own. Never use a real customer's account.

1. `/login` → **Create account** → fill in the form → **Create My Account**.
2. Sign in. A wrong password must show "Invalid email or password".
3. **Forgot password:** you should receive a real e-mail from Resend. The link must start with `https://maadfashions.com/reset-password`.
4. **Account → Addresses:** add one address and make it the default.

## 13. Test products, cart and checkout

1. Browse **Dresses**, **Sarees** and **Kids Wear**. Open a product, then refresh the page; it must still load.
2. Search from the navbar. Change the sorting.
3. Pick a size → **Add to Bag** → **Checkout** → **Place COD Order**.
4. The confirmation page must show the order number, and an "order received" e-mail must arrive.
5. **Account → Orders:** the order is listed.
6. **Cancel** the test order, so stock is restored.
7. Repeat on a phone. Also check a tablet and a laptop.

## 14. Test Admin and Super Admin

### Super Admin — **APPROVAL** (only after §7)

The Super Admin is created **once**, from the Web Service's **Shell** tab (paid plans only):

```bash
node scripts/bootstrap-super-admin.cjs --email <your e-mail> --allow-remote-database
```

- It prints a one-time link. Open it yourself within the time shown and set a strong password.
- Do not share or screenshot the link.
- If your account already exists in the database, it is **promoted**, and its old password stops working until you finish the link.
- If a Super Admin **already exists** in the production database, **stop** and ask first. Only one is allowed.

### Admin checks

1. Sign in at `https://maadfashions.com/admin`.
2. Check the **Dashboard**, **Products** (create a test product and upload an image; it must go to Cloudinary), **Inventory**, **Orders** (change your test order's status; the customer receives an e-mail), **Team** (invite a test staff member; copy the invitation link from the screen), **Activity log** and **Login history**.
3. Check that a non-admin account opening `/admin` cannot see data.
4. Delete or deactivate the test product, and cancel the test order.

## 15. Backups and monitoring

- **Database:** use the provider's automatic backups or point-in-time recovery. Also take a manual backup before every migration:

  ```bash
  pg_dump --format=custom --no-owner --no-privileges --file maad-prod-<date>.dump "<URL kept in a local env variable>"
  pg_restore --list maad-prod-<date>.dump   # proves the file is readable
  ```

  Store backups encrypted, outside Git. They contain customer data. Test a restore at least once.
- **Render notifications:** go to **Workspace Settings → Notifications** and turn on e-mail alerts for failed deploys and failed health checks.
- **Uptime monitor:** use an external monitor, for example UptimeRobot (free), on `https://api.maadfashions.com/health/ready` (alerts when the database or Redis is down) and `https://maadfashions.com`.
- **Logs:** `maad-api` → **Logs**. The app never logs passwords or tokens. Production refuses `MAIL_PROVIDER=log`.

## 16. If something goes wrong

| Problem | What to do |
|---|---|
| Deploy fails while building | **Events** → open the failed deploy → read the log. The previous version keeps running. |
| Deploy fails the health check (`/health/live`) | The process did not start or is stuck. Render keeps the old version live. Read the deploy log: usually a missing or invalid setting (see the next rows). |
| Deploy succeeded but `/health/ready` answers 503 | The API runs but cannot reach the database or Redis. Check `DATABASE_URL`, the database allow-list and `REDIS_URL`; roll back if it does not recover. |
| New version is broken | **Events** → previous successful deploy → **Rollback**. Do the same for `maad-web`. |
| CORS errors in the browser | Check `FRONTEND_URL`: exact `https://` origins, comma-separated. Redeploy `maad-api`. |
| API does not start: "TRUST_PROXY_HOPS must be set" or "FRONTEND_URL …" | A required production setting is missing or invalid. Fix it in Environment. These checks are deliberate. |
| API does not start: "MAIL_PROVIDER must be set in production", "RESEND_API_KEY …" or "MAIL_FROM …" | Set the e-mail variables from §5. The sender domain must be your own, verified in Resend. |
| API does not start: "Cloudinary is not configured correctly. Missing or invalid: …" | The message names the variable. Copy it again from the Cloudinary dashboard. |
| API does not start: "DATABASE_URL uses sslmode=no-verify …" | Certificate checks were switched off. Use `sslmode=verify-full`, plus `sslrootcert` for a private CA (§7.3). |
| `/health/ready` shows `database: down` with a certificate error in the log | The provider uses its own certificate authority. Add its CA as a Secret File (§7.3). Do not switch verification off. |
| Sign-in answers 503 "temporarily unavailable" | Redis is unreachable. Check `maad-redis` and `REDIS_URL`. It recovers automatically. |
| Everyone gets "too many attempts" after a few logins | `TRUST_PROXY_HOPS` is too low. Repeat §11.2. |
| Pages show 404 after refresh | The rewrite rule from §6 is missing. |
| Domain not working | Compare GoDaddy's records with Render's. Restore the screenshot from §9 if needed. |
| A migration went wrong | Stop. Do not run more commands. Restore the backup into a **new** database, check it, then point `DATABASE_URL` at it. The rollback SQL is in `docs/DATABASE_SETUP.md`. |
| A secret leaked | Generate a new value, update it on Render, and redeploy. For `JWT_SECRET`, this signs everyone out. |
