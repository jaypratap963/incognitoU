-- incognitoU Stage 2: database-level tests (quota cap, one-active-chat, skip streaks, keep, reveal, throttle).
-- Paste into the Supabase SQL Editor and run. Runs in a transaction that is ROLLED BACK (no data left).
-- Success = last result says ALL STAGE 2 DB TESTS PASSED.

begin;

-- 5 girls, 12 boys, 1 non-binary user, one session with ratio 1.2  => boys cap = ceil(5*1.2) = 6
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 't' || i || '@users.incognitou.invalid'
from generate_series(1, 18) i;

insert into public.users (id, email_hash, alias, gender, age_confirmed_at, onboarded_at, is_test)
select ('00000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid, 'h' || i, 'Test ' || i,
       case when i <= 5 then 'f' when i <= 17 then 'm' else 'other' end, now(), now(), true
from generate_series(1, 18) i;

insert into public.sessions (id, starts_at, ends_at, boy_quota_ratio)
values ('11111111-1111-1111-1111-111111111111', now() - interval '5 minutes', now() + interval '2 hours', 1.2);

do $$
declare
  s uuid := '11111111-1111-1111-1111-111111111111';
  u text := '00000000-0000-0000-0000-';
  i int; n int; st text; res jsonb; failed boolean;
  ids jsonb;
  m1 uuid; m2 uuid;
begin
  -- check-in states: girls/other admitted at once, boys wait
  for i in 1..18 loop perform public.check_in_user((u || lpad(i::text, 12, '0'))::uuid, s); end loop;
  select count(*) into n from public.session_checkins where session_id = s and state = 'waiting';
  if n <> 12 then raise exception 'FAIL: expected 12 waiting boys, got %', n; end if;
  select count(*) into n from public.session_checkins where session_id = s and state = 'admitted';
  if n <> 6 then raise exception 'FAIL: expected 6 admitted (5 girls + 1 other), got %', n; end if;

  -- plan tries to admit ALL 12 boys; DB must stop at ceil(5 * 1.2) = 6
  select jsonb_agg(to_jsonb(('00000000-0000-0000-0000-' || lpad(x::text, 12, '0'))::text)) into ids from generate_series(6, 17) x;
  res := public.apply_round(s, jsonb_build_object('admit', ids));
  if (res->>'admitted')::int <> 6 then raise exception 'FAIL: admitted % boys, cap is 6 (%)', res->>'admitted', res; end if;
  if (res->>'boys_max')::int <> 6 then raise exception 'FAIL: boys_max %', res; end if;
  -- a second attempt admits nobody more
  res := public.apply_round(s, jsonb_build_object('admit', ids));
  if (res->>'admitted')::int <> 0 then raise exception 'FAIL: cap exceeded on retry %', res; end if;

  -- one girl leaves -> cap becomes ceil(4*1.2)=5, boys are NOT evicted but none admitted
  update public.session_checkins set state = 'left' where session_id = s and user_id = (u || lpad('5', 12, '0'))::uuid;
  res := public.apply_round(s, jsonb_build_object('admit', ids));
  if (res->>'admitted')::int <> 0 or (res->>'boys_max')::int <> 5 then raise exception 'FAIL: after girl left %', res; end if;
  update public.session_checkins set state = 'admitted' where session_id = s and user_id = (u || lpad('5', 12, '0'))::uuid;

  -- pairing: girl 1 + boy 6 (both admitted) match; a stale plan pairing girl 1 again is ignored
  res := public.apply_round(s, jsonb_build_object('pairs', jsonb_build_array(jsonb_build_array(u || lpad('1', 12, '0'), u || lpad('6', 12, '0')))));
  if (res->>'matched')::int <> 1 then raise exception 'FAIL: pair not matched %', res; end if;
  res := public.apply_round(s, jsonb_build_object('pairs', jsonb_build_array(jsonb_build_array(u || lpad('1', 12, '0'), u || lpad('7', 12, '0')))));
  if (res->>'matched')::int <> 0 then raise exception 'FAIL: user matched twice %', res; end if;
  select id into m1 from public.matches where user_a = (u || lpad('1', 12, '0'))::uuid;

  -- hard guarantee: direct insert for a user in an active chat is rejected by the trigger
  failed := false;
  begin
    insert into public.matches (session_id, user_a, user_b, expires_at)
    values (s, (u || lpad('2', 12, '0'))::uuid, (u || lpad('6', 12, '0'))::uuid, now() + interval '1 day');
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: trigger allowed a second active match'; end if;

  -- cannot check in while in an active chat
  failed := false;
  begin perform public.check_in_user((u || lpad('1', 12, '0'))::uuid, s);
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: checked in during active chat'; end if;

  -- non-member cannot act on the match
  failed := false;
  begin perform public.end_match(m1, (u || lpad('2', 12, '0'))::uuid, 'skip');
  exception when raise_exception then failed := true; end;
  if not failed then raise exception 'FAIL: non-member ended a match'; end if;

  -- keep going needs BOTH
  res := public.keep_going(m1, (u || lpad('1', 12, '0'))::uuid);
  if res->>'state' <> 'open' then raise exception 'FAIL: one keep extended the chat %', res; end if;
  res := public.keep_going(m1, (u || lpad('6', 12, '0'))::uuid);
  if res->>'state' <> 'extended' then raise exception 'FAIL: both keeps did not extend %', res; end if;
  select count(*) into n from public.matches where id = m1
    and expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 minute';
  if n <> 1 then raise exception 'FAIL: extended chat should last 7 days from agreement'; end if;

  -- reveal: one tap is pending; second inside the window reveals; a stale first tap does not
  res := public.tap_reveal(m1, (u || lpad('1', 12, '0'))::uuid, 120);
  if res->>'status' <> 'pending' then raise exception 'FAIL: first tap %', res; end if;
  res := public.tap_reveal(m1, (u || lpad('6', 12, '0'))::uuid, 0);
  if res->>'status' <> 'pending' then raise exception 'FAIL: tap outside window revealed %', res; end if;
  res := public.tap_reveal(m1, (u || lpad('6', 12, '0'))::uuid, 120);
  if res->>'status' <> 'revealed' then raise exception 'FAIL: mutual taps did not reveal %', res; end if;

  -- skip by a girl: she returns to the pool, the boy's streak goes up, chat is ended
  perform public.end_match(m1, (u || lpad('1', 12, '0'))::uuid, 'skip');
  select state into st from public.session_checkins where session_id = s and user_id = (u || lpad('1', 12, '0'))::uuid;
  if st <> 'admitted' then raise exception 'FAIL: skipper state %', st; end if;
  select skipped_streak into n from public.session_checkins where session_id = s and user_id = (u || lpad('6', 12, '0'))::uuid;
  if n <> 1 then raise exception 'FAIL: skipped_streak %', n; end if;
  select state into st from public.session_checkins where session_id = s and user_id = (u || lpad('6', 12, '0'))::uuid;
  if st <> 'in_chat' then raise exception 'FAIL: skipped boy should await a decision, got %', st; end if;

  -- he taps "find a new match"
  st := public.resume_user((u || lpad('6', 12, '0'))::uuid, s);
  if st <> 'admitted' then raise exception 'FAIL: resume %', st; end if;

  -- leave (no penalty) resets streak and the leaver is out of the session
  res := public.apply_round(s, jsonb_build_object('pairs', jsonb_build_array(jsonb_build_array(u || lpad('2', 12, '0'), u || lpad('6', 12, '0')))));
  select id into m2 from public.matches where user_a = (u || lpad('2', 12, '0'))::uuid;
  perform public.end_match(m2, (u || lpad('2', 12, '0'))::uuid, 'leave');
  select state into st from public.session_checkins where session_id = s and user_id = (u || lpad('2', 12, '0'))::uuid;
  if st <> 'left' then raise exception 'FAIL: leaver state %', st; end if;
  select skipped_streak into n from public.session_checkins where session_id = s and user_id = (u || lpad('6', 12, '0'))::uuid;
  if n <> 0 then raise exception 'FAIL: leave should reset streak, got %', n; end if;

  -- expiry sweep
  insert into public.matches (session_id, user_a, user_b, expires_at, created_at)
  values (s, (u || lpad('3', 12, '0'))::uuid, (u || lpad('7', 12, '0'))::uuid, now() + interval '1 second', now() - interval '1 day');
  update public.matches set expires_at = now() - interval '1 second' where user_a = (u || lpad('3', 12, '0'))::uuid;
  res := public.apply_round(s, '{}'::jsonb);
  if (res->>'expired')::int <> 1 then raise exception 'FAIL: expiry sweep %', res; end if;

  -- throttle: only one caller per window
  if not public.try_acquire_round(s, 60) then raise exception 'FAIL: first acquire'; end if;
  if public.try_acquire_round(s, 60) then raise exception 'FAIL: second acquire inside window'; end if;

  perform set_config('test.match', m1::text, false);

  -- snapshot is well-formed
  res := public.snapshot_round(s);
  if jsonb_array_length(res->'checkins') < 10 then raise exception 'FAIL: snapshot %', res; end if;
end $$;

-- Clients still cannot call any of it.
do $$
declare blocked boolean := false;
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  begin perform public.check_in_user('00000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111');
  exception when insufficient_privilege then blocked := true; end;
  if not blocked then raise exception 'FAIL: client could call check_in_user'; end if;
  blocked := false;
  begin perform public.apply_round('11111111-1111-1111-1111-111111111111', '{}'::jsonb);
  exception when insufficient_privilege then blocked := true; end;
  if not blocked then raise exception 'FAIL: client could call apply_round'; end if;
  blocked := false;
  begin perform count(*) from public.round_state;
  exception when insufficient_privilege then blocked := true; end;
  if not blocked then raise exception 'FAIL: client could read round_state'; end if;
  -- Realtime authorization helper: members may listen to their match topic, outsiders may not.
  if not public.can_listen_match('match:' || current_setting('test.match')) then
    raise exception 'FAIL: member cannot listen to own match channel';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000004', 'role', 'authenticated')::text, true);
  if public.can_listen_match('match:' || current_setting('test.match')) then
    raise exception 'FAIL: outsider can listen to someone else''s match channel';
  end if;
  perform set_config('role', 'postgres', true);
end $$;

select 'ALL STAGE 2 DB TESTS PASSED' as result;
rollback;
