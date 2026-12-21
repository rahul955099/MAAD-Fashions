# MAAD Fashions: remaining manual actions

Last updated: 15 December 2026.

These are the steps only the owner can do: they need your login, a one-time
code, or a secret that must never be typed into chat or a file. Do them in this
order. Each step says what to check before moving on.

Never paste a key, password, database URL or setup link into chat, e-mail,
Git or a document.

---

## Step 1: Create the Resend sending key (5 minutes)

Resend shows the key **only once**, so have the Render page open first.

1. Open Render, service `maad-api-prod`, then **Environment**. Keep this tab
   open.
2. Open Resend, then **API keys**, then **Create API key**:
   - Name: `maad-api-prod-sending`
   - Permission: **Sending access** (not Full access)
   - Domain: **maadfashions.com**
3. Click **Add**. Copy the key (it starts with `re_`).
4. In Render, click **Add Environment Variable**:
   - Key: `RESEND_API_KEY`
   - Value: paste the key
5. Do not save yet; go to Step 2.

## Step 2: Turn e-mail on in Render (2 minutes)

Same Render Environment page:

| Variable | Value |
|---|---|
| `MAIL_PROVIDER` | change the existing value to `resend` |
| `MAIL_FROM` | `MAAD Fashions <noreply@maadfashions.com>` (add it) |
| `RESEND_API_KEY` | the key from Step 1 |

Click **Save only**. Do **not** click "Save, rebuild and deploy" (that builds
the newest branch commit instead of the approved one).

Check: the list now shows 13 variables, and none of the other 11 changed.

## Step 3: Redeploy the approved version (5 minutes)

Render, `maad-api-prod`, **Manual Deploy**, **Deploy a specific commit**, pick
commit **6422083** (the backend code that is already live; later commits on
the branch only add these documents).

Never use the **Rollback** button: it also restores that deploy's old
environment variables, including the revoked database password.

Check:

- The Events page shows "Deploy live for <commit>".
- https://api.maadfashions.com/health/ready shows database "up" and redis "up".
- If the deploy fails with a MAIL_ error, an e-mail variable is wrong; the
  old version keeps running. Fix the variable and deploy again.

## Step 4: Send yourself one test e-mail

The simplest real test: on https://maadfashions.com use **Forgot password**
with your own e-mail address (the one with a customer account). Then:

- Your inbox (and spam folder) should get "Reset your MAAD Fashions
  password" from noreply@maadfashions.com.
- Resend, **Emails**: the message should show **Delivered**, not only Sent.

## Step 5: Create the Super Admin account

You run the script yourself. It asks for the production database URL and the
Resend key in hidden prompts (nothing is shown on screen or saved).

1. Open PowerShell.
2. Run the prepared script (path given to you in chat; it lives in Claude's
   scratchpad folder, not in the repository).
3. Paste the **direct** (non-pooler) Neon connection string for `maad_prod`
   when asked, then the Resend key, then type `SEND`.
4. Within 30 minutes, open the e-mail "Set up your MAAD Fashions Super Admin
   account" and choose a strong password (the link works once).
5. Log in at https://maadfashions.com/admin.

What the script changes: it adds one setup request (only a hash of the link)
and one activity-log row. No account changes until you use the link. Running
it again cancels the earlier link. Only one Super Admin can ever exist.

## Step 6: Add the catalogue

Production has 4 categories and **0 products** (it has never had any; nothing
was lost). Customers see "coming soon" on every category page. After Step 5,
add products, prices, stock and photos in the admin panel. Customers cannot
order until at least one product is published.

## Step 7: Free-plan delay (decision)

`maad-api-prod` is on Render's free plan: after about 15 minutes without
visitors it sleeps, and the next visitor waits about 50 seconds. For a live
shop, upgrade the instance (Render, Settings, Instance Type). This is a paid
change, so it is your decision.
