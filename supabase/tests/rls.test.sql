-- incognitoU Stage 1: RLS proof. Paste into the Supabase SQL Editor and run.
-- Everything happens inside a transaction that is ROLLED BACK, so no data is left behind.
-- Success = the last result row says ALL RLS TESTS PASSED. Any failure raises an error with the reason.

begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 't-a@users.incognitou.invalid'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 't-b@users.incognitou.invalid'),
  ('cccccccc-0000-0000-0000-000000000003', 't-c@users.incognitou.invalid'),
  ('dddddddd-0000-0000-0000-000000000004', 't-d@users.incognitou.invalid');

insert into public.users (id, email_hash, alias, gender, age_confirmed_at, onboarded_at, is_test) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'hash-a', 'Quiet Panda',  'f',     now(), now(), true),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'hash-b', 'Sleepy Otter', 'f',     now(), now(), true),
  ('cccccccc-0000-0000-0000-000000000003', 'hash-c', 'Cosmic Fox',   'm',     now(), now(), true),
  ('dddddddd-0000-0000-0000-000000000004', 'hash-d', 'Gentle Owl',   'other', now(), now(), true);

insert into public.sessions (starts_at, ends_at) values (now(), now() + interval '2 hours');

do $$
declare
  uid text;
  other text;
  n int;
  ids text[] := array[
    'aaaaaaaa-0000-0000-0000-000000000001','bbbbbbbb-0000-0000-0000-000000000002',
    'cccccccc-0000-0000-0000-000000000003','dddddddd-0000-0000-0000-000000000004'];
  forbidden_tables text[] := array['banned_hashes','appeals','filter_terms','push_subscriptions','notification_events','referrals','reward_config','reward_cards','admins','otp_challenges','rate_limits','round_state','session_checkins','matches',
    'messages','blocks','reports','strikes','audit_log'];
  t text;
  col text;
  blocked boolean;
begin
  foreach uid in array ids loop
    perform set_config('role', 'authenticated', true);
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);

    -- 1. Sees exactly one users row: their own.
    select count(*) into n from public.users;
    if n <> 1 then raise exception 'FAIL: % sees % users rows (expected 1)', uid, n; end if;

    -- 2. Cannot see any other user, by id.
    foreach other in array ids loop
      if other <> uid then
        select count(*) into n from public.users where id = other::uuid;
        if n <> 0 then raise exception 'FAIL: % can read user %', uid, other; end if;
      end if;
    end loop;

    -- 3. Sensitive columns are not selectable at all (even own row).
    foreach col in array array['email_hash','gender','reputation','verified_girl','is_test','age_confirmed_at','email_enc','referral_code','warning_message','badges','notif_prefs','queue_boost_minutes','trusted_credits','password_set_at','referred_by','first_name','about'] loop
      blocked := false;
      begin
        execute format('select %I from public.users', col);
      exception when insufficient_privilege then blocked := true;
      end;
      if not blocked then raise exception 'FAIL: % could select users.%', uid, col; end if;
    end loop;

    -- 4. Cannot update other users, or privileged columns on self.
    foreach other in array ids loop
      if other <> uid then
        update public.users set intent = 'chat' where id = other::uuid;
        get diagnostics n = row_count;
        if n <> 0 then raise exception 'FAIL: % updated user %', uid, other; end if;
      end if;
    end loop;
    foreach col in array array['gender','status','reputation','alias','email_hash','verified_girl'] loop
      blocked := false;
      begin
        execute format('update public.users set %I = %I where id = %L::uuid', col, col, uid);
      exception when insufficient_privilege then blocked := true;
      end;
      if not blocked then raise exception 'FAIL: % could update users.%', uid, col; end if;
    end loop;

    -- 5. Own intent/interests update works (and only for self).
    update public.users set intent = 'friends', interests = array['music'] where id = uid::uuid;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'FAIL: % could not update own intent/interests', uid; end if;

    -- 6. No client inserts/deletes on users.
    blocked := false;
    begin
      insert into public.users (id, email_hash, alias, age_confirmed_at)
      values (gen_random_uuid(), 'x', 'x', now());
    exception when insufficient_privilege then blocked := true;
    end;
    if not blocked then raise exception 'FAIL: % could insert into users', uid; end if;

    -- 7. Server-only tables are unreachable.
    foreach t in array forbidden_tables loop
      blocked := false;
      begin
        execute format('select count(*) from public.%I', t) into n;
      exception when insufficient_privilege then blocked := true;
      end;
      if not blocked and n <> 0 then raise exception 'FAIL: % can read % rows of %', uid, n, t; end if;
    end loop;

    -- 8. Helper functions are not callable by clients.
    blocked := false;
    begin
      perform public.rl_hit('x', 60, 5);
    exception when insufficient_privilege then blocked := true;
    end;
    if not blocked then raise exception 'FAIL: % can call rl_hit', uid; end if;

    -- 9. Sessions (non-sensitive) are readable.
    select count(*) into n from public.sessions;
    if n < 1 then raise exception 'FAIL: % cannot read sessions', uid; end if;

    perform set_config('role', 'postgres', true);
  end loop;

  -- Anonymous (no login) sees nothing.
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '', true);
  blocked := false;
  begin
    select count(*) into n from public.users;
  exception when insufficient_privilege then blocked := true;
  end;
  if not blocked and n <> 0 then raise exception 'FAIL: anon can read users'; end if;
  perform set_config('role', 'postgres', true);
end $$;

select 'ALL RLS TESTS PASSED' as result;

rollback;
