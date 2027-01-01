// Live acceptance test: signs in as each seeded user against your real Supabase project
// (with the public anon key, exactly like a browser) and proves no cross-user reads.
import './_env';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverEnv, publicEnv } from '../src/lib/config/env';
import { hashEmail } from '../src/lib/crypto/emailHash';
import { createAdminClient } from '../src/lib/supabase/admin';
import { mintLoginTokenHash } from '../src/lib/auth/provision';

const KEYS = ['f1', 'f2', 'm1', 'n1'];
let failures = 0;
const check = (name: string, pass: boolean, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  ${detail}`}`);
  if (!pass) failures++;
};

async function signedIn(admin: SupabaseClient, userId: string): Promise<SupabaseClient> {
  const pub = publicEnv();
  const client = createClient(pub.NEXT_PUBLIC_SUPABASE_URL, pub.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const tokenHash = await mintLoginTokenHash(admin, userId);
  const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'magiclink' });
  if (error) throw new Error(`sign-in failed: ${error.message}`);
  return client;
}

async function main() {
  const env = serverEnv();
  const pub = publicEnv();
  const admin = createAdminClient();
  const domain = env.ALLOWED_EMAIL_DOMAIN[0]!;

  const ids: Record<string, string> = {};
  for (const k of KEYS) {
    const { data } = await admin.from('users').select('id').eq('email_hash', hashEmail(`test.${k}@${domain}`, env.EMAIL_PEPPER)).maybeSingle();
    if (!data) throw new Error(`Seed user ${k} missing. Run: npm run seed`);
    ids[k] = data.id as string;
  }

  for (const k of KEYS) {
    console.log(`\n== as test.${k}@${domain} ==`);
    const c = await signedIn(admin, ids[k]!);

    const own = await c.from('users').select('id,alias');
    check('sees exactly its own row', !own.error && own.data?.length === 1 && own.data[0]?.id === ids[k], JSON.stringify(own));

    for (const other of KEYS.filter((x) => x !== k)) {
      const r = await c.from('users').select('id').eq('id', ids[other]!);
      check(`cannot read ${other}`, !r.error && r.data?.length === 0, JSON.stringify(r));
      const u = await c.from('users').update({ intent: 'chat' }).eq('id', ids[other]!).select('id');
      check(`cannot update ${other}`, !u.error && u.data?.length === 0, JSON.stringify(u));
    }
    for (const col of ['email_hash', 'gender', 'reputation', 'verified_girl', 'email_enc', 'referral_code', 'first_name', 'about', 'badges']) {
      const r = await c.from('users').select(col);
      check(`column ${col} is not selectable`, Boolean(r.error), JSON.stringify(r.data));
    }
    for (const col of ['gender', 'status', 'reputation']) {
      const r = await c.from('users').update({ [col]: col === 'gender' ? 'f' : col === 'status' ? 'active' : 100 }).eq('id', ids[k]!).select('id');
      check(`cannot update own ${col}`, Boolean(r.error), JSON.stringify(r));
    }
    for (const t of ['admins', 'otp_challenges', 'rate_limits', 'session_checkins', 'matches', 'messages', 'blocks', 'reports', 'strikes', 'audit_log', 'filter_terms', 'reward_cards', 'reward_config', 'referrals', 'push_subscriptions', 'appeals', 'banned_hashes']) {
      const r = await c.from(t).select('*');
      check(`table ${t} is closed`, Boolean(r.error) || (r.data?.length ?? 0) === 0, JSON.stringify(r.data));
    }
    const rpc = await c.rpc('rl_hit', { p_key: 'x', p_window_seconds: 60, p_max: 1 });
    check('rl_hit not callable', Boolean(rpc.error));
  }

  console.log('\n== anonymous (no login) ==');
  const anon = createClient(pub.NEXT_PUBLIC_SUPABASE_URL, pub.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const r = await anon.from('users').select('id');
  check('anon sees no users', Boolean(r.error) || (r.data?.length ?? 0) === 0, JSON.stringify(r.data));

  console.log(failures === 0 ? '\nALL LIVE RLS CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
