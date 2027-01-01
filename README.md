# incognitoU

Anonymous 1-to-1 text chats for verified college students. Next.js (App Router) + TypeScript + Tailwind, Supabase (Postgres, Auth, Realtime), Vercel. Everything runs on free tiers.

**Build 3 (this version)** adds: password accounts (code only at sign-up), a redesigned landing page and mobile app shell (Home / Chats / Rewards / Profile), keep-going requests across days (7-day chats), web push notifications, referral codes with scratch cards, perks and UPI payouts, and the safety layer (chat filters, report/flag, review queue, strikes, appeals, audit log, 72-hour purge). Admin login is now email + password (no MFA).

---

## 1. Upgrading your running Stage 2 deployment

1. **Copy the new files over your repo** (keep `.env.local`). `package.json` changed, so run `npm install`.
2. **Database.** Supabase -> SQL Editor. Run these in order, one at a time (not `all_in_one.sql`):
   `0006_build3_schema.sql`, `0007_build3_functions.sql`, `0008_filter_seed.sql` (all in `supabase/migrations/`).
   Then run the three tests in `supabase/tests/`: `rls.test.sql`, `stage2.test.sql`, `build3.test.sql`. Each must end in `PASSED` and leaves no data behind.
3. **Environment variables** (`.env.local` and Vercel -> Settings -> Environment Variables). Generate secrets with `npm run gen:secrets` (prints `PII_ENC_KEY`) and `npm run gen:vapid`:
   | Variable | Purpose |
   |---|---|
   | `PII_ENC_KEY` | **new, required.** Encrypts emails, UPI IDs and report snapshots. Back it up; losing it makes those unreadable. |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | push notifications (from `npm run gen:vapid`) |
   | `APP_URL` | your site URL (push contact), e.g. `https://yourapp.vercel.app` |
   | `CRON_SECRET` | random 16+ characters; protects the scheduled endpoints (Vercel Cron sends it automatically) |
   | `NEXT_PUBLIC_CAMPUS_NAME` | e.g. `GLA University`; used on the landing page and Terms |
   | `NEXT_PUBLIC_CONTACT_EMAIL` | optional, footer and /contact |
   | `ALLOWED_EMAIL_DOMAIN` | comma-separated list, e.g. `gmail.com` for testing, later `gmail.com,college-domain` or just the college domain |
4. **Redeploy** on Vercel. `vercel.json` adds one daily job (`/api/cron/housekeeping`: purge + reward cards). Vercel Hobby allows daily cron only, so see step 5 for the frequent jobs.
5. **Optional but recommended: frequent jobs with `pg_cron`.** Supabase -> Database -> Extensions: enable `pg_cron` and `pg_net`. Then in the SQL Editor (replace the URL and secret):
   ```sql
   select cron.schedule('incognitou-notify', '* * * * *', $$
     select net.http_get(url := 'https://YOUR-APP.vercel.app/api/cron/notify',
                         headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')) $$);
   select cron.schedule('incognitou-purge', '*/30 * * * *', $$ select public.purge_expired() $$);
   ```
   `notify` sends "session starts in 30 minutes" and "session is live" (once per session). `purge` deletes messages 72 hours after they were sent, even when nobody is online. Without it, purging still happens daily and whenever the daily job runs.
6. **Supabase Auth settings:** keep "Allow new users to sign up" **off**. Raise the auth rate limit for token verification / sign-ins (Authentication -> Rate Limits): all logins come from your server's IP, so the default 30 per 5 minutes would cap you.

### Existing accounts
Accounts created before this build have no password. They log in once via **Forgot password** (email -> code -> new password). Their encrypted email copy is stored on that login. The old test users (`@example.edu`) can't receive email, so just re-run `npm run seed:purge` and `npm run seed` locally (the seed now gives them the password printed by the script).

### Admin first-time login
1. `npm run admin:hash -- your-admin@email.com` and put the hash in `ADMIN_EMAIL_HASHES` (Vercel + local). Redeploy.
2. Go to `/admin/login` -> **Forgot password or first time?** -> email -> code -> choose a password. You're in.
3. Use a long, unique password. There is no MFA by design, so the password and that inbox are the keys to the whole admin console.

---

## 2. What was built and how it works

**Accounts.** Sign-up: email + 18+ + optional referral code -> a 6-digit code (the only code email you'll ever get, apart from "forgot password") -> choose a password -> profile. Returning users log in with email + password. Login attempts are rate limited and fail with one generic message. The email is stored encrypted (admin-decryptable) plus a one-way hash used for lookups and bans. Supabase Auth only sees a synthetic address derived from the hash.

**App shell.** Home (session, check-in, queue, matching), Chats (active chat, keep-going requests, recent chats), Rewards (referral code, scratch cards, perks), Profile (details, notification settings, install help, log out).

**Keep going across days.** If one person tapped "Keep going" and the chat then expired, the other sees "X wants to keep going" in Chats for 48 hours. Accepting reopens the same chat for 7 days; declining is silent. If both tap while chatting, it also lasts 7 days. Messages still purge after 72 hours and a kept chat counts as your one active chat.

**Notifications.** Web push (free). Generic text only, never message content. Types: session soon / live, matched, new message (throttled), keep-going request, scratch card ready, payout paid. Per-type toggles on Profile. Browsers do not allow forcing permission, so Home shows a banner on every visit until it is on, and check-in offers it once more. iPhone needs the app added to the Home Screen first.

**Referrals and rewards.** Each user has a 6-character code. An invited friend "qualifies" after 2 chats where each side sent at least 3 messages, 7 days since sign-up, and no open or upheld report. Then the referrer gets one scratch card. The server draws the prize when the card is issued (cash from the editable prize table, or a perk); scratching only reveals it. The weekly budget and a per-person cap on cash cards are enforced inside the database; over budget, the card becomes a perk. Perks: boys get queue priority minutes; girls get trusted-only sessions (matched only with people of reputation 60+); others get a badge. Winners enter their UPI ID twice; the admin **Payouts** page lists claims oldest first with a 24-hour timer and a Mark paid button, which erases the UPI ID. The Terms page prints the live prize chances.

**Safety.**
- *Chat filter:* phone numbers (any 10 digits, spaced, dashed, spelled out or in Devanagari digits), links, emails, `@handles` and "my insta"-style phrases are always blocked. A word list (English + Hinglish, editable at `/admin/filters`) blocks abuse, sexual content, threats and pressure to reveal. Threat terms also create a high-severity review item at once; repeated blocked attempts create one too.
- *Report:* chat menu -> Report. It ends the chat instantly, blocks the person, and stores an **encrypted** snapshot of the last 30 messages. Threats/stalking are marked same-day. The confirmation shows the cybercrime.gov.in / 1930 / Internal Complaints Committee notice.
- *Review:* `/admin/reports`. Opening a report is the only way to read chat content, and it is written to the audit log. Actions: dismiss, warn, 3-day suspension, 30-day suspension, ban, or "next on the ladder". High severity can skip the ladder.
- *Bans* record the email hash in a separate table, so deleting an account never frees a banned email. Suspended users can log in but can't check in. Appeals: `/appeal` -> `/admin/appeals`.
- *Purge:* `purge_expired()` deletes messages 72 hours after sending, deletes resolved report snapshots after 30 days, and writes an audit entry.

**Admin console** (`/admin`): live ratio and session tools; reports queue; user lookup (decrypted email, profile, strikes, who they were matched with; verified tag, badges, moderation); appeals; payouts; reward settings and weekly stats; filter list; paginated audit log.

---

## 3. Try it end to end
Use two browsers (or a normal and a private window) with two real emails on an allowed domain; pick Girl for one and Boy for the other.
1. Admin: **Open session** (60 min).
2. Both accounts: Home -> **I'm in tonight** (the app offers to turn on notifications first).
3. Wait for the next round (or press **Run matching round now**). Chat; try Keep going on both sides, Reveal on both, then a blocked phone number.
4. Report from the chat menu, then open `/admin/reports` to review it.
5. Rewards: sign up a third account with account 1's code. Reward cards unlock only after the real-chat and 7-day rules, so to test quickly run in the SQL editor: `update public.users set created_at = now() - interval '8 days' where alias = 'THE-INVITEE-ALIAS';` and give them two chats with 3+ messages each, then open Rewards on account 1.

Automated checks:
```bash
npm test            # 94 unit tests (quota ratio simulation, matching, filter, passwords, rewards, ciphers)
npm run typecheck
npm run test:e2e    # needs seeded users (npm run seed); full chat, filters, report flow against your project
npm run test:rls    # signs in as seeded users and attacks the API with the public key
```
SQL tests (SQL Editor): `rls.test.sql`, `stage2.test.sql`, `build3.test.sql`.

---

## 4. Things to do before launch
- **Have a lawyer review `/terms` and `/privacy`.** They were drafted from how the app actually behaves, but they are not legal advice. Check the reward rules (chance-based prizes, TDS on winnings) with a CA/lawyer too.
- **Use a separate account for payouts.** UPI shows your name to recipients.
- **Gender is self-declared.** `verified_girl` is set by admins; the quota does not yet treat it differently.
- Notification delivery is best effort; iPhone requires Home Screen install.
- Starter filter words are a baseline, review and extend them at `/admin/filters`.

## 5. Fresh install (new Supabase project)
1. Create a free project at supabase.com; Authentication: turn **off** "Allow new users to sign up".
2. SQL Editor: run `supabase/all_in_one.sql`, then the three tests.
3. Copy the project URL, anon key and service key (Project Settings -> API) into `.env.local` together with the variables in `.env.example`.
4. `npm install`, `npm run gen:secrets`, `npm run gen:vapid`, then `npm run dev`. For local testing the code email prints in the terminal (`EMAIL_DRIVER=console`); production needs `EMAIL_DRIVER=resend` or `brevo`.
5. `npm run seed` creates four FAKE users (`test.f1@…`, password printed by the script); `npm run seed:purge` removes them. Never seed production.

## 6. Troubleshooting
- **`Invalid server environment: …`** a variable is missing or malformed; the message names it.
- **Sign-up or login 500:** check Vercel logs. Usually a missing `PII_ENC_KEY`, or the Supabase rate limit (see 1.6).
- **"createUser failed … email"**: some projects reject the reserved `.invalid` domain; set `AUTH_SYNTHETIC_DOMAIN` to a domain you control (it never receives mail).
- **No notifications:** check the VAPID keys on Vercel, that the site is https, and (iPhone) that it was opened from the Home Screen icon.
- **Chat doesn't update live:** Realtime is optional; chat falls back to polling every 4 seconds. Check migration `0005` ran and Realtime "Allow public access" is off.
- **Scheduled reminders never arrive:** the `pg_cron` job in 1.5 is required (Vercel Hobby cron is daily only).
