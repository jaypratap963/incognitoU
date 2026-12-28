# incognitoU: Stage 1 (skeleton) + Stage 2 (chat core)

Mobile-first PWA for anonymous 1-to-1 chats between verified college students.
**Stage 1 delivers:** project setup, env config, email-code sign-up on an allowed domain (only an HMAC hash of the email is stored), 18+ checkbox, random alias ("Quiet Panda"), DB migrations with RLS, fake seed users, RLS tests, a bare MFA-protected admin page, and the brand theme (logo, icons, two brand images).
Chat, queue, matching and safety tools come in Stages 2-4.

Everything below is free: Supabase Free, Vercel Hobby, Resend/Brevo free tiers.


---

# Stage 2: chat core (what's new)

Sessions, check-in, the girls-first queue and quota, matching rounds, realtime 1-to-1 chat, 24-hour expiry and mutual reveal.

## A. Upgrade your Stage 1 deployment
1. **Copy the new files over your repo** (everything in this zip; keep your own `.env.local`). Commit and push.
2. **Database:** Supabase -> SQL Editor. Run these two files **in order** (do NOT re-run `all_in_one.sql`, it is only for brand-new projects):
   - `supabase/migrations/0004_stage2.sql`
   - `supabase/migrations/0005_realtime_auth.sql`
3. **Prove it:** run `supabase/tests/stage2.test.sql` (must end with `ALL STAGE 2 DB TESTS PASSED`) and re-run `supabase/tests/rls.test.sql` (`ALL RLS TESTS PASSED`). Both roll back, nothing is left behind.
4. **Realtime:** Supabase -> Project Settings -> Realtime (or *Realtime -> Settings*): turn **Allow public access OFF**, so only authorised private channels work. Chat still works if Realtime is unavailable (it falls back to polling every 4 seconds).
5. **Env vars** (`.env.local` and Vercel -> Settings -> Environment Variables):
   - `MESSAGE_ENC_KEY` **required now** (from `npm run gen:secrets` in Stage 1; keep a backup, losing it makes stored messages unreadable).
   - Optional: `ROUND_SECONDS` (default 60), `REVEAL_WINDOW_SECONDS` (default 120), `CRON_SECRET`.
6. Redeploy on Vercel.

## B. Try it end to end (two people, two browsers)
You need two real logins on an allowed email domain: use a normal window and a private/incognito window (or two devices). Pick **Girl** for one account and **Boy** for the other when onboarding. Best done on a separate staging project, since gender is self-declared.
1. Sign in as an admin (`/admin/login`, then MFA). On `/admin`, **Open session** (e.g. 60 minutes). This is also how you run test evenings outside Tue/Thu/Sat 8-10 pm IST.
2. Girl account: lobby -> **I'm in tonight**. Boy account: **I'm in tonight**.
   - Boy checks in first: he waits in the queue (`#1`). When the girl checks in he is admitted right away.
3. Wait for the next round (up to `ROUND_SECONDS`) or press **Run matching round now** in admin. Both screens jump to the chat.
4. Chat. Try **Keep going** on both sides (chat extends to 72 hours), **Reveal** on both within 2 minutes (the profile card appears), then **More -> Skip**.

Automated version of the same flow against your real project (uses the seeded fake users, creates and removes its own temporary session, refuses to run in production):
```bash
npm run seed         # once
npm run test:e2e     # check-in -> admission -> round -> encrypted chat -> keep -> reveal -> skip
npm test             # 40 unit tests incl. the scripted-evening ratio simulation
```

## C. How the rules work

**Check-in.** Opens 3 hours before a session and lasts until it ends. Girls and non-binary users are admitted immediately. Boys join a visible queue ("You're #14, next opening in about 10 min"). You can't check in while you have an active chat.

**Girls-first quota.** `boys admitted <= ceil(girls checked in x ratio)` (ratio 1.2 by default). It is enforced twice: by the pure function `computeAdmissions` (unit tested) and again inside the database function `apply_round`, so concurrent requests can never exceed it. If girls leave, nobody already admitted is removed, but no new boys are admitted until the count is back under the cap. Non-binary users don't count in the ratio.

**Boys' queue order.** `minutes waited + (reputation - 50) / 5 - 10 x sessions attended in the last 7 days (max 3)`. A boy skipped 3 times in a row gets a soft tip and goes after the next boy in the next round.

**Matching rounds (every ~60 s).** Idle admitted girls are paired with idle admitted boys, preferring shared interests and the same intent, never blocked pairs or someone you matched with in the last 14 days. Non-binary users match each other first. Girls and non-binary users who stay unmatched for 3 rounds are paused ("No one's free right now, keep looking?"). Anyone who stops polling for 3 minutes is removed from the session. Rounds run **lazily** whenever someone has the lobby open (no cron needed), and at most once per `ROUND_SECONDS` no matter how many people are online. Optional external trigger: set `CRON_SECRET` and call `GET /api/cron/match` with header `Authorization: Bearer <secret>`.

**Chat.** One active chat per person (also enforced by a database trigger). Messages are AES-256-GCM encrypted by the server before they are stored (key: `MESSAGE_ENC_KEY`), 500 characters max, rate limited. Delivery is a private Realtime channel plus a polling fallback.

**24 hours.** Every chat expires 24 h after it starts unless **both** tap **Keep going**, which extends it to 72 h from the start (matching the 72 h message purge).

**Leaving.** *Skip* ends the chat and puts you straight back in the pool. *Leave* ends it and takes you out of the session. *Block* skips and adds the person to your block list for good. The other person just sees "This chat has ended" or "They've left the chat", with a button for a new match, and no penalty. No reasons are asked or shown.

**Reveal.** Both people must tap **Reveal** within `REVEAL_WINDOW_SECONDS` of each other. Only then do they see each other's optional first name, about line, intent and interests (set on `/profile`). Gender and email are never shown.

## D. What changed in the code
| Area | Files |
|---|---|
| Pure, unit-tested logic | `src/lib/domain/quota.ts`, `matching.ts`, `rounds.ts`, `reveal.ts` |
| Round / check-in service | `src/lib/session/*` |
| Chat service + encryption | `src/lib/chat/service.ts`, `src/lib/crypto/messageCipher.ts` |
| API | `src/app/api/session/*`, `api/chat/[matchId]/*`, `api/profile`, `api/cron/match`, `api/admin/sessions` |
| UI | `LobbyClient`, `ChatClient`, `ProfileForm`, `/chat/[matchId]`, `/profile`, admin session panel |
| Database | `0004_stage2.sql` (state, atomic round/chat functions), `0005_realtime_auth.sql` (who may listen) |
| Tests | `tests/quota|matching|sim|reveal.test.ts`, `supabase/tests/stage2.test.sql`, `scripts/e2e-chat-check.ts` |

## E. Privacy behaviour added in Stage 2 (compare with your public page)
- Messages are encrypted at rest with a key from env and are never selectable by clients (no grants, no policies; the API returns only decrypted text for your own chats). **This is not end-to-end encryption**: the server decrypts, and the plaintext passes through Vercel and Supabase Realtime in transit. Don't claim E2E.
- New stored fields: optional `first_name` and `about`, readable by nobody except the owner's own profile page and, after a mutual reveal, the chat partner. They are server-only columns.
- Chat views never include user ids, gender or email.
- **Not yet in place (Stage 3), so don't launch publicly before it ships:** the text-only filters (links, phone numbers, @handles, abuse words), reports with 30-message snapshots, strikes, and the **72-hour purge job**. `messages.purge_after` is already set on every message, but nothing deletes them yet.
- Block exists now; Report arrives in Stage 3.

## F. Known limits
- Gender is self-declared, so the quota can be gamed until you decide how to verify girls.
- Free-tier polling cost: each open lobby polls every 5-8 s and each chat every 4-20 s. Fine for hundreds of users; watch Vercel function limits if you grow.
- Sessions are created automatically for Tue/Thu/Sat 8-10 pm IST. Use the admin button for extra or test sessions.
- Matching quality is greedy (boys by queue priority pick the best-scoring girl), which is simple and fair enough for now.

## Next
Stage 3 (safety): text-only filters, report with snapshot, strikes ladder, admin review queue, audit log for reviewer access and the 72 h purge job.

---

# Stage 1 setup (still needed for a fresh project)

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


