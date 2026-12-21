# MAAD Fashions: production deployment checklist

Date: 15 December 2026. Status values: PASS, FAIL, BLOCKED, NOT TESTED.

| # | Area | Status | Evidence / what is missing |
|---|---|---|---|
| 1 | Customer website | PASS (code) / BLOCKED (use) | Pages live with no console errors; 330 frontend tests. No products in production, so nothing can be bought yet |
| 2 | Admin panel | PASS (code) / BLOCKED (use) | DB tests cover orders, products, team, permissions. No admin account exists in production yet |
| 3 | Super Admin | BLOCKED | Setup page live; script audited. Needs e-mail on, then the owner runs the script |
| 4 | Backend APIs | PASS | Public routes 200, protected routes 401, 752 unit + 140 DB tests |
| 5 | Production database | PASS | health: database up; 23/23 migrations; counts unchanged |
| 6 | Redis | PASS | health: redis up |
| 7 | Email | BLOCKED | Resend domain Verified. Render lacks MAIL_FROM and RESEND_API_KEY; MAIL_PROVIDER not "resend" |
| 8 | Authentication | PASS | bcrypt 12, token expiry, logout ends sessions; covered by DB tests |
| 9 | Security | PASS | See report; 0 dependency vulnerabilities; security headers live |
| 10 | Domain | PASS | apex 200, www 301 to apex, api 200 |
| 11 | SSL | PASS | Valid to 10 Mar 2027, HSTS on |
| 12 | Netlify | PASS | Live build equals 6422083 |
| 13 | Render | PASS | 6422083 live. Free plan sleeps when idle |
| 14 | Automated tests | PASS | One timeout in a loaded full run passed on re-run; backend lint has style findings only |
| 15 | Git commit and push | PASS | Docs-only commit pushed (no code changes needed) |
| 16 | Production deployment | NOT DONE | A redeploy of 6422083 is needed only after the e-mail variables are saved |

## Deployment steps for e-mail (each needs the owner's approval)

1. Owner creates the Resend key (sending access, maadfashions.com only) and
   adds `RESEND_API_KEY` in Render.
2. Set `MAIL_PROVIDER=resend` and
   `MAIL_FROM=MAAD Fashions <noreply@maadfashions.com>`; click **Save only**.
3. Manual Deploy, **Deploy a specific commit**, `6422083`. Never Rollback.
4. Check: Events "Deploy live for 6422083"; `/health/ready` up; logs show
   "E-mail provider: resend".
5. Test: Forgot password with the owner's own address; Resend shows
   Delivered.

If step 3 fails, the previous instance keeps serving; correct the variable and
deploy again. To switch e-mail off quickly: set `MAIL_PROVIDER=disabled`,
Save only, deploy 6422083.

## After e-mail works

1. Owner runs the Super Admin setup script and sets the password from the
   e-mailed link.
2. Owner adds products in the admin panel.
3. One real end-to-end test by the owner: register a customer account with
   their own address, place a COD order for one product, move it to Shipped in
   admin, check the customer e-mails, then cancel or complete it.
