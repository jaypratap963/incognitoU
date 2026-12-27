# incognitoU: Stage 1 (skeleton)

Mobile-first PWA for anonymous 1-to-1 chats between verified college students.
**Stage 1 delivers:** project setup, env config, email-code sign-up on an allowed domain (only an HMAC hash of the email is stored), 18+ checkbox, random alias ("Quiet Panda"), DB migrations with RLS, fake seed users, RLS tests, a bare MFA-protected admin page, and the brand theme (logo, icons, two brand images).
Chat, queue, matching and safety tools come in Stages 2-4.

Everything below is free: Supabase Free, Vercel Hobby, Resend/Brevo free tiers.

---

## 0. What is where (backend vs frontend)

It is one Next.js app. Backend and frontend live in the same repo:

| Part | Folder | What it does |
|---|---|---|
| **Backend (HTTP API)** | `src/app/api/**` | `otp/request` (send code), `otp/verify` (check code, create account, start session), `onboarding`, `signout` |
| **Backend (logic)** | `src/lib/**` | env validation (`config`), email hashing + OTP (`crypto`), rate limiting, email sending, user provisioning, admin gate |
| **Database** | `supabase/**` | SQL migrations (schema + RLS + functions), RLS test |
| **Frontend** | `src/app/**/page.tsx`, `src/components/**` | landing, sign-in, onboarding, lobby, admin pages |
| **Scripts** | `scripts/**` | seed, purge, secrets, admin hash, live RLS check |
| **Brand** | `public/images`, `public/icons`, `src/app/icon.png` | logo, PWA icons, photos |

### How sign-in works (read once, it's the core idea)
Supabase Auth would store the plaintext email, which breaks our "hash only" promise. So:
1. You type your college email. The server checks the domain (`ALLOWED_EMAIL_DOMAIN`) and the 18+ box, rate-limits, and emails a 6-digit code (the code is stored only as an HMAC, expires in 10 min, single use, max 5 tries).
2. The server computes `HMAC-SHA256(EMAIL_PEPPER, normalized email)`. **That hash is the only thing saved.** The plaintext email exists only in memory while the mail is sent.
3. On a correct code, the server creates (or finds) a Supabase Auth user whose login is a synthetic address like `u-<hash>@users.incognitou.invalid`, then exchanges a one-time token for a normal session cookie. Row Level Security (`auth.uid()`) and Realtime then work natively.
4. Banned people can't come back: their `users` row (keyed by email hash) stays with `status='banned'`.

---

## 1. Prerequisites
- Node.js 20 or newer (22 recommended): https://nodejs.org
- Git
- A free Supabase account. Use a throwaway/private email for signing up to services while testing, not anything tied to your name or college.

## 2. Create the free Supabase project (the database)
1. Go to https://supabase.com and click **Start your project**. Sign up with a private email or GitHub.
2. **New project**: pick an organisation, name it `incognitou-dev`, set a strong **database password** (save it in a password manager), choose the region nearest India (e.g. *Mumbai / ap-south-1*), plan **Free**. Wait ~2 minutes.
3. **Turn off public sign-ups** (important): *Authentication → Sign In / Providers* (menus move around slightly between dashboard versions) → under **User Signups** switch **Allow new users to sign up** OFF. Keep the *Email* provider enabled. (Our server creates users through the admin API, which still works.) This stops anyone using Supabase's own sign-up endpoint with a real email.
4. Check **MFA**: *Authentication → Multi Factor* → **TOTP** should be enabled (default). Admin login needs it.
5. Raise the token-verification rate limit: *Authentication → Rate Limits*. The default (about 30 verifications per 5 min per IP) applies to your *server's* IP, so it caps logins. Raise it to e.g. 300 before real launch.

## 3. Create the database tables (import the schema)
1. In Supabase open **SQL Editor → New query**.
2. Open `supabase/all_in_one.sql` from this project, copy everything, paste, click **Run**. You should see "Success. No rows returned".
   - (It is just `migrations/0001_schema.sql`, `0002_security.sql`, `0003_functions.sql` joined. If you use the Supabase CLI instead: `supabase link` then `supabase db push`.)
3. Open **Table Editor**: you should see `users`, `admins`, `otp_challenges`, `rate_limits`, `sessions`, `session_checkins`, `matches`, `messages`, `blocks`, `reports`, `strikes`, `audit_log`, each marked **RLS enabled**.
4. **Run the RLS proof**: new query, paste `supabase/tests/rls.test.sql`, Run. The result must show `ALL RLS TESTS PASSED`. It runs inside a transaction and rolls back, so it leaves no data behind. Any failure shows an error naming the broken rule.

## 4. Get your API keys
*Project Settings → API* (or *API Keys*):
- **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
- **anon / publishable key** -> `NEXT_PUBLIC_SUPABASE_ANON_KEY` (safe for browsers)
- **service_role / secret key** -> `SUPABASE_SERVICE_ROLE_KEY` (**server only: never commit it, never put it in a `NEXT_PUBLIC_` variable**)

## 5. Set up the app locally
```bash
unzip incognitou-stage1.zip && cd incognitou
npm install
cp .env.example .env.local
npm run gen:secrets          # prints EMAIL_PEPPER and MESSAGE_ENC_KEY: paste both into .env.local
```
Edit `.env.local`: add the three Supabase values from step 4. Leave `ALLOWED_EMAIL_DOMAIN=example.edu` and `EMAIL_DRIVER=console` for now.

**Back up `EMAIL_PEPPER`** in a password manager. If you lose or change it, every stored hash stops matching (existing users can't sign in and the ban list is useless).

## 6. Import the seed data (4 FAKE users)
```bash
npm run seed
```
Creates `test.f1@example.edu`, `test.f2@example.edu` (girls), `test.m1@example.edu` (boy), `test.n1@example.edu` (non-binary). All are flagged `is_test = true`. The script refuses to run when `APP_ENV=production`. Remove them any time with `npm run seed:purge`.

## 7. Run it
```bash
npm run dev      # http://localhost:3000
```
1. Open `/sign-in`, enter `test.f1@example.edu`, tick 18+, **Send my code**.
2. In dev (`EMAIL_DRIVER=console`) the code prints in the **terminal** running `npm run dev`. No real email is sent. Enter it.
3. You land in the lobby as e.g. "Quiet Panda". Sign out and repeat for the other three test users.
   Any other `@example.edu` address also works in dev and creates a brand-new account (goes through onboarding).

## 8. Prove "no cross-user reads" on your real project
```bash
npm run test:rls     # signs in as all 4 seeded users with the public anon key and attacks the API
npm test             # unit tests (hashing, OTP, alias, session schedule)
npm run typecheck
```
`test:rls` must end with `ALL LIVE RLS CHECKS PASSED`. This is the Stage 1 acceptance check.

## 9. Admin page (MFA-protected)
1. Compute the hash of **your private admin email** (not a college email, not your real name):
   `npm run admin:hash -- yourprivate@example.com`
2. Put the printed hash in `ADMIN_EMAIL_HASHES` in `.env.local` (comma-separated for several admins), restart `npm run dev`.
3. Visit `/admin/login`, enter that email; in dev the code prints in the terminal.
4. `/admin/mfa`: first time you scan a QR code with an authenticator app (Google Authenticator, Aegis, etc.), then enter the 6-digit code. Next logins ask only for the code.
5. `/admin` shows member counts and the audit log. Every dashboard view writes an `audit_log` row. Without MFA (aal2) the page redirects.

## 10. Real email (when you leave console mode)
Pick one (both free); set `EMAIL_DRIVER`, `EMAIL_FROM_ADDRESS`, and the API key:
- **Resend** (`EMAIL_DRIVER=resend`, `RESEND_API_KEY`): free tier is small (about 100 emails/day, so plan for OTP bursts). Add and verify a domain you own to send to anyone.
- **Brevo** (`EMAIL_DRIVER=brevo`, `BREVO_API_KEY`): free tier is larger (about 300/day) and needs a verified sender. Turn **off** open/click tracking for transactional mail.
Limits change, so check each pricing page. Note the provider keeps delivery logs (including the recipient address) under its own retention policy. Mention that on your privacy page.

## 11. Deploy free on Vercel
1. Push to a **private** GitHub repo. First set a no-reply identity: `git config user.name "incognitoU"` and `git config user.email "<id>+<handle>@users.noreply.github.com"`, and enable GitHub's *Block command line pushes that expose my email*. Check `git log` shows no personal name before pushing.
2. https://vercel.com -> **Add New -> Project** -> import the repo -> add all variables from `.env.local`, plus `APP_ENV=production` and `EMAIL_DRIVER=resend|brevo` (console is blocked in production).
3. Deploy. Note: Vercel Hobby is for non-commercial use; check their terms before launching publicly.
4. Production hygiene: **do not run `npm run seed`**. The admin page shows a red banner if any `is_test` users exist.
5. Optional housekeeping (cleans expired codes and old rate-limit rows): Supabase *Database -> Extensions* -> enable `pg_cron`, then in SQL Editor:
   `select cron.schedule('housekeeping', '*/15 * * * *', 'select public.housekeeping()');`

## Troubleshooting
- **`Invalid server environment: ...`**: a variable in `.env.local` is missing or malformed; the message names it.
- **`permission denied for table users` or `column ... permission denied`**: expected if a client query uses `select('*')` or asks for `email_hash/gender`. Select only the allowed columns (`id, alias, intent, interests, status, onboarded_at, created_at`).
- **createUser / generateLink fails with an email error**: some Supabase projects reject the reserved `.invalid` domain. Set `AUTH_SYNTHETIC_DOMAIN` to a domain you control (it never receives mail), then re-run. Existing synthetic users keep working.
- **`over_request_rate_limit` when many people sign in**: raise the limit in step 2.5.
- **Mail not arriving**: in dev check the terminal; in prod check the provider dashboard, SPF/DKIM status and spam.
- **Admin sees "redirect to /"**: the email hash isn't in `ADMIN_EMAIL_HASHES`, or you haven't restarted the server.

## Privacy behaviour in Stage 1 (compare with your public page)
- Stored about a person: HMAC email hash, alias, self-declared gender, intent, interests, reputation, status, 18+ timestamp. No plaintext email, no IP (only a short HMAC of the IP in rate-limit keys, deleted after a day by housekeeping).
- Clients can never read anyone's `email_hash` or `gender`, even their own, and can't read other users at all (proved by `rls.test.sql` and `npm run test:rls`).
- No third-party scripts, fonts, analytics or trackers (Nunito is self-hosted; CSP is first-party only). The service worker caches nothing.
- Known gap: gender is self-declared, so the girls-first quota can be gamed. `verified_girl` exists but has no verification method yet.
- Chat encryption and the 72-hour purge arrive in Stages 2-3. Encryption at rest is not end-to-end: don't claim E2E.

## Next
Stage 2 (sessions, check-in, girls-first queue and quota as tested pure functions, matching rounds, realtime chat, 24h expiry, mutual reveal) is next. Matching rounds will run from Supabase `pg_cron` (Vercel Hobby cron is daily only).
