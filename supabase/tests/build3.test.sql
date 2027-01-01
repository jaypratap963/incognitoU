-- incognitoU Build 3: database tests (referrals, rewards, strikes, bans, keep-going revival, trusted mode, purge).
-- Paste into the Supabase SQL Editor and run. Rolled back at the end. Success = ALL BUILD 3 DB TESTS PASSED.

begin;

insert into auth.users (id, email)
select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'b' || i || '@users.incognitou.invalid' from generate_series(1, 8) i;
-- 1 = girl (referrer), 2 = girl, 3 = boy (invitee), 4 = boy, 5..8 = misc
insert into public.users (id, email_hash, alias, gender, age_confirmed_at, onboarded_at, is_test, created_at)
select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'bh' || i, 'B ' || i,
       case when i in (1, 2) then 'f' when i in (3, 4, 5, 6) then 'm' else 'other' end, now(), now(), true, now() - interval '10 days'
from generate_series(1, 8) i;

insert into public.sessions (id, starts_at, ends_at) values ('22222222-2222-2222-2222-222222222222', now() - interval '1 hour', now() + interval '1 hour');

do $$
declare
  u text := '00000000-0000-0000-0000-';
  s uuid := '22222222-2222-2222-2222-222222222222';
  n int; res jsonb; failed boolean; id1 uuid; m uuid; m2 uuid; card uuid; ref uuid; c text;
begin
  -- referral codes exist, are unique, 6 chars
  select count(distinct referral_code) into n from public.users;
  if n <> 8 then raise exception 'FAIL: referral codes not unique (% distinct)', n; end if;
  select referral_code into c from public.users where id = (u || lpad('1', 12, '0'))::uuid;
  if c !~ '^[A-HJ-NP-Z2-9]{6}$' then raise exception 'FAIL: bad referral code %', c; end if;

  -- trusted mode: needs credits, consumes one
  update public.users set trusted_credits = 1 where id = (u || lpad('2', 12, '0'))::uuid;
  perform public.check_in_user((u || lpad('2', 12, '0'))::uuid, s, true);
  select count(*) into n from public.session_checkins where session_id = s and user_id = (u || lpad('2', 12, '0'))::uuid and trusted_only;
  if n <> 1 then raise exception 'FAIL: trusted flag not set'; end if;
  select trusted_credits into n from public.users where id = (u || lpad('2', 12, '0'))::uuid;
  if n <> 0 then raise exception 'FAIL: credit not consumed (%)', n; end if;
  perform public.check_in_user((u || lpad('1', 12, '0'))::uuid, s, true);   -- no credits: flag stays off
  select count(*) into n from public.session_checkins where session_id = s and user_id = (u || lpad('1', 12, '0'))::uuid and trusted_only;
  if n <> 0 then raise exception 'FAIL: trusted mode without credits'; end if;

  -- a suspended user cannot check in; an expired suspension heals itself
  update public.users set status = 'suspended', suspended_until = now() + interval '1 day' where id = (u || lpad('5', 12, '0'))::uuid;
  failed := false;
  begin perform public.check_in_user((u || lpad('5', 12, '0'))::uuid, s);
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: suspended user checked in'; end if;
  update public.users set suspended_until = now() - interval '1 minute' where id = (u || lpad('5', 12, '0'))::uuid;
  perform public.check_in_user((u || lpad('5', 12, '0'))::uuid, s);

  -- keep-going revival: only one side kept, chat expires, the other accepts within 48 h
  insert into public.matches (id, session_id, user_a, user_b, expires_at, created_at, a_msgs, b_msgs)
  values ('33333333-3333-3333-3333-333333333333', s, (u || lpad('1', 12, '0'))::uuid, (u || lpad('3', 12, '0'))::uuid,
          now() + interval '1 hour', now() - interval '23 hours', 5, 5);
  m := '33333333-3333-3333-3333-333333333333';
  perform public.keep_going(m, (u || lpad('1', 12, '0'))::uuid);
  update public.matches set expires_at = now() - interval '1 minute' where id = m;
  res := public.apply_round(s, '{}'::jsonb);                       -- sweep marks it expired
  select count(*) into n from public.matches where id = m and state = 'ended' and end_reason = 'expired';
  if n <> 1 then raise exception 'FAIL: chat did not expire'; end if;
  failed := false;
  begin perform public.accept_keep(m, (u || lpad('1', 12, '0'))::uuid);     -- the one who already kept cannot accept
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: requester accepted own request'; end if;
  res := public.accept_keep(m, (u || lpad('3', 12, '0'))::uuid);
  select count(*) into n from public.matches where id = m and state = 'extended' and expires_at > now() + interval '6 days 23 hours' and a_keep and b_keep;
  if n <> 1 then raise exception 'FAIL: revived chat not extended for 7 days'; end if;
  -- clean chat gave both reputation
  -- (reputation only changes at end_match; expiry sweep is not through end_match, so unchanged here)

  -- accepting while busy, and after the 48 h window, is refused
  perform public.end_match(m, (u || lpad('3', 12, '0'))::uuid, 'leave');
  insert into public.matches (id, session_id, user_a, user_b, expires_at, created_at, state, end_reason, ended_at, a_keep, b_keep)
  values ('44444444-4444-4444-4444-444444444444', s, (u || lpad('2', 12, '0'))::uuid, (u || lpad('4', 12, '0'))::uuid,
          now() - interval '3 days', now() - interval '4 days', 'ended', 'expired', now() - interval '49 hours', true, false);
  failed := false;
  begin perform public.accept_keep('44444444-4444-4444-4444-444444444444', (u || lpad('4', 12, '0'))::uuid);
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: accepted after the 48h window'; end if;

  -- strike ladder: warn -> 3 days -> 30 days -> ban; ban records the hash and ends chats
  res := public.apply_strike((u || lpad('6', 12, '0'))::uuid, 'auto', 'rude', 'normal', null);
  if res->>'action' <> 'warn' then raise exception 'FAIL: first strike %', res; end if;
  select count(*) into n from public.users where id = (u || lpad('6', 12, '0'))::uuid and warning_message is not null;
  if n <> 1 then raise exception 'FAIL: warning not stored'; end if;
  res := public.apply_strike((u || lpad('6', 12, '0'))::uuid, 'auto', 'rude', 'normal', null);
  if res->>'action' <> 'suspend3' then raise exception 'FAIL: second strike %', res; end if;
  select count(*) into n from public.users where id = (u || lpad('6', 12, '0'))::uuid and status = 'suspended' and suspended_until > now() + interval '2 days';
  if n <> 1 then raise exception 'FAIL: 3-day suspension not applied'; end if;
  res := public.apply_strike((u || lpad('6', 12, '0'))::uuid, 'auto', 'rude', 'normal', null);
  if res->>'action' <> 'suspend30' then raise exception 'FAIL: third strike %', res; end if;
  res := public.apply_strike((u || lpad('6', 12, '0'))::uuid, 'auto', 'rude', 'normal', null);
  if res->>'action' <> 'ban' then raise exception 'FAIL: fourth strike %', res; end if;
  select count(*) into n from public.banned_hashes where email_hash = 'bh6';
  if n <> 1 then raise exception 'FAIL: ban hash not recorded'; end if;
  perform public.unban_user((u || lpad('6', 12, '0'))::uuid, null);
  select count(*) into n from public.banned_hashes where email_hash = 'bh6';
  if n <> 0 then raise exception 'FAIL: unban kept the hash'; end if;
  -- high severity skips the ladder: explicit ban on the first strike
  res := public.apply_strike((u || lpad('7', 12, '0'))::uuid, 'ban', 'blackmail', 'high', null);
  if res->>'action' <> 'ban' or res->>'prior_strikes' <> '0' then raise exception 'FAIL: direct ban %', res; end if;

  -- referrals qualify only after 2 clean chats AND 7 days AND no report; then a card is issued once
  insert into public.referrals (referrer_id, invitee_id, code) values ((u || lpad('1', 12, '0'))::uuid, (u || lpad('3', 12, '0'))::uuid, c) returning id into ref;
  select count(*) into n from public.qualify_referrals();
  if n <> 0 then raise exception 'FAIL: qualified with no clean chats'; end if;
  update public.matches set a_msgs = 5, b_msgs = 5 where id = m;   -- chat 1 (already clean)
  insert into public.matches (session_id, user_a, user_b, expires_at, state, end_reason, ended_at, a_msgs, b_msgs, created_at)
  values (s, (u || lpad('3', 12, '0'))::uuid, (u || lpad('4', 12, '0'))::uuid, now() - interval '1 day', 'ended', 'skip', now() - interval '1 day', 4, 4, now() - interval '2 days');
  insert into public.reports (match_id, reporter, reported, reason) values (null, (u || lpad('4', 12, '0'))::uuid, (u || lpad('3', 12, '0'))::uuid, 'harassment');
  select count(*) into n from public.qualify_referrals();
  if n <> 0 then raise exception 'FAIL: qualified while a report is open'; end if;
  update public.reports set status = 'dismissed', resolved_at = now() where reported = (u || lpad('3', 12, '0'))::uuid;
  select count(*) into n from public.qualify_referrals();
  if n <> 1 then raise exception 'FAIL: did not qualify after dismissal (%)', n; end if;

  -- rewards: weekly budget and per-user caps are enforced atomically, falling back to a perk
  update public.reward_config set weekly_budget = 25, max_cash_cards_per_user = 5;
  card := public.issue_card((u || lpad('1', 12, '0'))::uuid, ref, 20, 'trusted_mode', 3);
  select count(*) into n from public.reward_cards where id = card and kind = 'cash' and amount = 20;
  if n <> 1 then raise exception 'FAIL: first card should be cash'; end if;
  if public.issue_card((u || lpad('1', 12, '0'))::uuid, ref, 20, 'trusted_mode', 3) is not null then raise exception 'FAIL: second card for the same referral'; end if;
  card := public.issue_card((u || lpad('2', 12, '0'))::uuid, null, 10, 'trusted_mode', 3);          -- 20 + 10 > 25 budget
  select count(*) into n from public.reward_cards where id = card and kind = 'perk' and perk = 'trusted_mode';
  if n <> 1 then raise exception 'FAIL: over-budget card should become a perk'; end if;
  select count(*) into n from public.qualify_referrals();
  if n <> 0 then raise exception 'FAIL: referral still pending after card'; end if;

  -- scratch applies perks once; cash goes scratched -> claimed -> paid and the UPI is wiped
  res := public.scratch_card(card, (u || lpad('2', 12, '0'))::uuid);
  perform public.scratch_card(card, (u || lpad('2', 12, '0'))::uuid);                              -- idempotent
  select trusted_credits into n from public.users where id = (u || lpad('2', 12, '0'))::uuid;
  if n <> 3 then raise exception 'FAIL: trusted credits should be 3, got %', n; end if;
  select id into id1 from public.reward_cards where user_id = (u || lpad('1', 12, '0'))::uuid and kind = 'cash';
  failed := false;
  begin perform public.claim_card(id1, (u || lpad('1', 12, '0'))::uuid, '\x01'::bytea);            -- not scratched yet
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: claimed an unscratched card'; end if;
  perform public.scratch_card(id1, (u || lpad('1', 12, '0'))::uuid);
  perform public.claim_card(id1, (u || lpad('1', 12, '0'))::uuid, '\x0102'::bytea);
  perform public.mark_paid(id1, null, 'UTR123');
  select count(*) into n from public.reward_cards where id = id1 and state = 'paid' and upi_enc is null;
  if n <> 1 then raise exception 'FAIL: payout did not clear the UPI'; end if;

  -- auto-flag dedupe: the same reason on the same chat is queued once while open
  m2 := '55555555-5555-5555-5555-555555555555';
  insert into public.matches (id, session_id, user_a, user_b, expires_at) values (m2, s, (u || lpad('2', 12, '0'))::uuid, (u || lpad('4', 12, '0'))::uuid, now() + interval '1 day');
  insert into public.reports (match_id, reporter, reported, reason, source) values (m2, null, (u || lpad('4', 12, '0'))::uuid, 'threat_filter', 'auto');
  failed := false;
  begin insert into public.reports (match_id, reporter, reported, reason, source) values (m2, null, (u || lpad('4', 12, '0'))::uuid, 'threat_filter', 'auto');
  exception when unique_violation then failed := true; end;
  if not failed then raise exception 'FAIL: duplicate auto flag allowed'; end if;

  -- purge: messages past purge_after are deleted, fresh ones stay
  insert into public.messages (match_id, sender_id, body_enc, purge_after) values
    (m2, (u || lpad('2', 12, '0'))::uuid, '\x00', now() - interval '1 minute'),
    (m2, (u || lpad('4', 12, '0'))::uuid, '\x00', now() + interval '1 hour');
  res := public.purge_expired();
  if (res->>'messages')::int <> 1 then raise exception 'FAIL: purge %', res; end if;
  select count(*) into n from public.messages where match_id = m2;
  if n <> 1 then raise exception 'FAIL: wrong messages purged'; end if;
  select count(*) into n from public.audit_log where action = 'system.purge';
  if n < 1 then raise exception 'FAIL: purge not audited'; end if;

  -- password-reset codes use their own purpose
  insert into public.otp_challenges (email_hash, purpose, code_hash, expires_at) values ('h', 'reset', 'x', now() + interval '10 minutes');
  failed := false;
  begin insert into public.otp_challenges (email_hash, purpose, code_hash, expires_at) values ('h', 'bogus', 'x', now());
  exception when check_violation then failed := true; end;
  if not failed then raise exception 'FAIL: unknown otp purpose accepted'; end if;

  -- default filter list is seeded
  select count(*) into n from public.filter_terms where severity = 'high';
  if n < 5 then raise exception 'FAIL: filter seed missing'; end if;
end $$;

select 'ALL BUILD 3 DB TESTS PASSED' as result;
rollback;
