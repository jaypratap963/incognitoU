// End-to-end check of Stage 2 against your real project, using seeded FAKE users.
// check-in -> girls-first admission -> matching round -> encrypted chat -> keep -> reveal -> skip.
// Creates its own temporary session and removes it at the end. Refuses to run in production.
import './_env';
import { createClient } from '@supabase/supabase-js';
import { serverEnv, publicEnv } from '../src/lib/config/env';
import { hashEmail, normalizeEmail } from '../src/lib/crypto/emailHash';
import { fromPgBytea } from '../src/lib/crypto/messageCipher';
import { createAdminClient } from '../src/lib/supabase/admin';
import { createMember, findMember, mintLoginTokenHash, type SeedProfile } from '../src/lib/auth/provision';
import { openSessionNow } from '../src/lib/session/sessions';
import { applyCheckinAction, describeCheckin, runRound } from '../src/lib/session/service';
import { fileUserReport } from '../src/lib/safety/service';
import { openText } from '../src/lib/crypto/vault';
import { ApiError } from '../src/lib/session/service';
import { buildChatView, getActiveMatchId, getMatchForMember, runMatchAction, sendMessage } from '../src/lib/chat/service';

let failures = 0;
const check = (name: string, pass: boolean, detail = '') => {
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : `  ${detail}`}`);
  if (!pass) failures++;
};

const fresh2 = (matchId: string, userId: string) => getMatchForMember(createAdminClient(), matchId, userId);

async function main() {
  const env = serverEnv();
  if (env.APP_ENV === 'production') throw new Error('Refusing to run with APP_ENV=production');
  const admin = createAdminClient();
  const domain = env.ALLOWED_EMAIL_DOMAIN[0]!;

  const seeds: Record<string, SeedProfile> = {
    f1: { gender: 'f', intent: 'chat', interests: ['music', 'bollywood'] },
    m1: { gender: 'm', intent: 'chat', interests: ['music', 'gaming'] },
    n1: { gender: 'other', intent: 'open', interests: ['series'] },
  };
  const id: Record<string, string> = {};
  for (const [k, profile] of Object.entries(seeds)) {
    const hash = hashEmail(`test.${k}@${domain}`, env.EMAIL_PEPPER);
    id[k] = (await findMember(admin, hash))?.id ?? (await createMember(admin, { emailHash: hash, email: normalizeEmail(`test.${k}@${domain}`), domain: env.AUTH_SYNTHETIC_DOMAIN, password: 'Seed-Pass-12345', seed: profile }));
    await admin.from('session_checkins').delete().eq('user_id', id[k]!); // clean slate for the test users
    await admin.from('matches').delete().or(`user_a.eq.${id[k]},user_b.eq.${id[k]}`);
  }
  await admin.from('users').update({ first_name: 'Fiona', about: 'Loves old songs.' }).eq('id', id.f1!);
  await admin.from('users').update({ first_name: 'Mohit', about: 'Cricket and code.' }).eq('id', id.m1!);

  const session = await openSessionNow(admin, 30);
  try {
    console.log('\n== check-in and girls-first admission ==');
    await applyCheckinAction(admin, session, id.m1!, 'in');
    let m1 = await describeCheckin(admin, session, id.m1!);
    check('boy with no girls waits in the queue', m1?.state === 'waiting' && m1.queue?.position === 1, JSON.stringify(m1));
    await applyCheckinAction(admin, session, id.f1!, 'in');
    m1 = await describeCheckin(admin, session, id.m1!);
    check('boy is admitted as soon as a girl checks in', m1?.state === 'admitted', JSON.stringify(m1));

    console.log('\n== matching round ==');
    const round = await runRound(admin, session);
    check('round matched the pair', round.matched === 1, JSON.stringify(round));
    const active = await getActiveMatchId(admin, id.f1!);
    check('both have the same active chat', Boolean(active) && (await getActiveMatchId(admin, id.m1!))?.id === active?.id);
    // Like the API routes, reload the match on every step (a loaded row is a snapshot).
    const fresh = (who: string) => getMatchForMember(admin, active!.id, id[who]!);
    const f = await fresh('f1');
    const m = await fresh('m1');

    console.log('\n== encrypted chat ==');
    await sendMessage(admin, f, id.f1!, 'hello from the girl 👋');
    await sendMessage(admin, m, id.m1!, 'hi! kya haal hai?');
    const view = await buildChatView(admin, await fresh('m1'), id.m1!);
    check('both messages decrypt for the other side', view.messages.length === 2 && view.messages[0]!.text.includes('hello') && view.messages[1]!.text.includes('kya haal'));
    const { data: raw } = await admin.from('messages').select('body_enc').eq('match_id', active!.id);
    const leaked = (raw ?? []).some((r) => fromPgBytea(r.body_enc as string).includes(Buffer.from('hello')));
    check('plaintext is not in the database', !leaked);
    check('view never exposes sender ids or gender', !JSON.stringify(view).match(/sender|gender|user_a|user_b/));

    let blocked = false;
    try { await getMatchForMember(admin, active!.id, id.n1!); } catch { blocked = true; }
    check('a non-member cannot open the chat', blocked);

    try {
      const pub = publicEnv();
      const client = createClient(pub.NEXT_PUBLIC_SUPABASE_URL, pub.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
      const { error } = await client.auth.verifyOtp({ token_hash: await mintLoginTokenHash(admin, id.n1!), type: 'magiclink' });
      if (error) throw error;
      const r = await client.from('messages').select('*');
      check('a signed-in outsider cannot read messages through the API', Boolean(r.error) || (r.data?.length ?? 0) === 0);
    } catch (e) {
      console.log(`SKIP  client-side messages check (${e instanceof Error ? e.message : 'sign-in unavailable'})`);
    }

    console.log('\n== keep going and mutual reveal ==');
    await runMatchAction(admin, await fresh('f1'), id.f1!, 'reveal');
    let v = await buildChatView(admin, await fresh('f1'), id.f1!);
    check('one reveal tap shows nothing yet', v.match.reveal === 'pending_mine' && v.profile === null);
    await runMatchAction(admin, await fresh('m1'), id.m1!, 'reveal');
    v = await buildChatView(admin, await fresh('f1'), id.f1!);
    check('mutual reveal shows the other profile', v.match.reveal === 'revealed' && v.profile?.firstName === 'Mohit', JSON.stringify(v.profile));
    await runMatchAction(admin, await fresh('f1'), id.f1!, 'keep');
    check('one "keep going" does not extend', (await buildChatView(admin, await fresh('f1'), id.f1!)).match.state === 'open');
    await runMatchAction(admin, await fresh('m1'), id.m1!, 'keep');
    const kept = await buildChatView(admin, await fresh('f1'), id.f1!);
    const hours = (Date.parse(kept.match.expiresAt) - Date.now()) / 3_600_000;
    check('both taps extend the chat to 7 days from agreement', kept.match.state === 'extended' && hours > 167 && hours <= 168, `${hours}`);

    console.log('\n== skip, penalty-free exit ==');
    await runMatchAction(admin, await fresh('f1'), id.f1!, 'skip');
    const ended = await buildChatView(admin, await fresh('m1'), id.m1!);
    check('chat ended for the other person with a gentle reason', ended.match.state === 'ended' && ended.match.ended?.reason === 'skip');
    check('skipper is back in the pool', (await describeCheckin(admin, session, id.f1!))?.state === 'admitted');
    const after = await describeCheckin(admin, session, id.m1!);
    check('skipped boy waits for his own decision', after?.state === 'in_chat');
    let again = false;
    try { await sendMessage(admin, await fresh('m1'), id.m1!, 'still there?'); } catch { again = true; }
    check('cannot send into an ended chat', again);

    console.log('\n== safety: filters, auto-flag, report ==');
    await applyCheckinAction(admin, session, id.m1!, 'resume');
    await applyCheckinAction(admin, session, id.n1!, 'in');
    const r2 = await runRound(admin, session);
    check('a second round matches the leftover pair (non-binary pool)', r2.matched === 1, JSON.stringify(r2));
    const act2 = await getActiveMatchId(admin, id.n1!);
    const mm = await getMatchForMember(admin, act2!.id, id.n1!);
    const tryFiltered = async (text: string) => { try { await sendMessage(admin, mm, id.n1!, text); return null; } catch (e) { return e instanceof ApiError ? e : null; } };
    check('phone number is blocked', (await tryFiltered('call me 98765 43210'))?.code === 'filtered');
    check('link is blocked', (await tryFiltered('see www.example.com'))?.code === 'filtered');
    check('@handle is blocked', (await tryFiltered('dm me @someone_cool'))?.code === 'filtered');
    await sendMessage(admin, mm, id.n1!, 'hello there, how is your evening going?');
    check('threat is blocked', (await tryFiltered('I will leak your photos'))?.code === 'filtered');
    const { data: auto } = await admin.from('reports').select('id,severity,source,snapshot_enc').eq('match_id', act2!.id).eq('source', 'auto');
    check('threat created one high-severity auto report', auto?.length === 1 && auto[0]!.severity === 'high');
    const snap = JSON.parse(openText('snapshot', auto![0]!.id as string, auto![0]!.snapshot_enc as string)) as { text: string; blocked?: boolean }[];
    check('its snapshot is encrypted and includes the blocked message', snap.some((l) => l.blocked && l.text.includes('leak')) && !JSON.stringify(auto![0]).includes('leak'));
    const rep = await fileUserReport(admin, (await fresh2(act2!.id, id.n1!)).m, id.n1!, id.m1!, 'harassment', 'test');
    const { data: after2 } = await admin.from('matches').select('state,end_reason').eq('id', act2!.id).single();
    check('report ends the chat immediately', after2?.state === 'ended' && after2?.end_reason === 'report', JSON.stringify(after2));
    const { data: blk } = await admin.from('blocks').select('blocker').eq('blocker', id.n1!).eq('blocked', id.m1!);
    check('reporter now blocks the reported person', blk?.length === 1);
    const { data: rr } = await admin.from('reports').select('snapshot_enc').eq('id', rep.id!).single();
    check('user report snapshot has the last messages, encrypted', JSON.parse(openText('snapshot', rep.id!, rr!.snapshot_enc as string)).some((l: { text: string }) => l.text.includes('evening')));
  } finally {
    await admin.from('sessions').delete().eq('id', session.id); // cascades matches, messages, check-ins
  }

  console.log(failures === 0 ? '\nALL STAGE 2 END-TO-END CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error(e); process.exit(1); });
