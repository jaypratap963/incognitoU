import './_env';
import { serverEnv } from '../src/lib/config/env';
import { hashEmail, normalizeEmail } from '../src/lib/crypto/emailHash';
import { createAdminClient } from '../src/lib/supabase/admin';
import { createMember, findMember, type SeedProfile } from '../src/lib/auth/provision';

export const SEED_PASSWORD = 'Seed-Pass-12345'; // dev only; the script refuses to run in production
const SEEDS: { key: string; profile: SeedProfile }[] = [
  { key: 'f1', profile: { gender: 'f', intent: 'chat', interests: ['music', 'bollywood'] } },
  { key: 'f2', profile: { gender: 'f', intent: 'friends', interests: ['books', 'travel'] } },
  { key: 'm1', profile: { gender: 'm', intent: 'chat', interests: ['music', 'gaming'] } },
  { key: 'n1', profile: { gender: 'other', intent: 'open', interests: ['series', 'travel'] } },
];

async function main() {
  const env = serverEnv();
  if (env.APP_ENV === 'production') {
    console.error('Refusing to seed: APP_ENV=production. Fake users must never exist in production.');
    process.exit(1);
  }
  const admin = createAdminClient();
  const domain = env.ALLOWED_EMAIL_DOMAIN[0]!;
  console.log('Seeding FAKE test users (flagged is_test=true)\n');
  for (const s of SEEDS) {
    const email = `test.${s.key}@${domain}`;
    const emailHash = hashEmail(email, env.EMAIL_PEPPER);
    const existing = await findMember(admin, emailHash);
    if (existing) {
      console.log(`  exists   ${email}`);
      continue;
    }
    await createMember(admin, { emailHash, email: normalizeEmail(email), domain: env.AUTH_SYNTHETIC_DOMAIN, password: SEED_PASSWORD, seed: s.profile });
    console.log(`  created  ${email}  (${s.profile.gender})`);
  }
  console.log(`\nLog in at /login with any email above and password: ${SEED_PASSWORD}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
