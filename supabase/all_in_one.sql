-- incognitoU Stage 1: schema. Run on a fresh Supabase project (SQL Editor).
-- Identity rule: only an HMAC of the email is stored (users.email_hash). No plaintext email anywhere.

create table public.users (
  id                uuid primary key references auth.users(id) on delete cascade,
  email_hash        text not null unique,
  alias             text not null,
  gender            text check (gender in ('f','m','other')),          -- set once during onboarding, never client-readable
  intent            text not null default 'open' check (intent in ('chat','friends','open')),
  interests         text[] not null default '{}'
                    check (cardinality(interests) <= 5 and length(array_to_string(interests, ',')) <= 200),
  reputation        int  not null default 50 check (reputation between 0 and 100),
  status            text not null default 'active' check (status in ('active','suspended','banned')),
  suspended_until   timestamptz,
  verified_girl     boolean not null default false,
  age_confirmed_at  timestamptz not null,
  terms_version     text not null default '1',
  onboarded_at      timestamptz,
  is_test           boolean not null default false,                    -- seed users; must be 0 rows in production
  created_at        timestamptz not null default now()
);

-- Operator accounts (separate from members). Hash only, MFA enforced in the app.
create table public.admins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email_hash  text not null unique,
  created_at  timestamptz not null default now()
);

-- Email one-time codes (code stored as HMAC only).
create table public.otp_challenges (
  id            uuid primary key default gen_random_uuid(),
  email_hash    text not null,
  purpose       text not null check (purpose in ('user','admin')),
  code_hash     text not null,
  age_confirmed boolean not null default false,
  expires_at    timestamptz not null,
  consumed_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index otp_challenges_lookup on public.otp_challenges (email_hash, purpose, created_at desc);

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  count        int not null default 0,
  primary key (key, window_start)
);

-- Tables below are used from Stage 2 on. Created now so RLS is deny-by-default from day one.
create table public.sessions (
  id               uuid primary key default gen_random_uuid(),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null check (ends_at > starts_at),
  boy_quota_ratio  numeric not null default 1.2 check (boy_quota_ratio >= 1 and boy_quota_ratio <= 2)
);

create table public.session_checkins (
  session_id    uuid not null references public.sessions(id) on delete cascade,
  user_id       uuid not null references public.users(id) on delete cascade,
  state         text not null default 'waiting' check (state in ('waiting','admitted','in_chat','left')),
  priority      numeric not null default 0,
  checked_in_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

create table public.matches (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references public.sessions(id) on delete cascade,
  user_a      uuid not null references public.users(id) on delete cascade,
  user_b      uuid not null references public.users(id) on delete cascade,
  state       text not null default 'open' check (state in ('open','extended','ended','revealed')),
  expires_at  timestamptz not null,
  a_reveal    boolean not null default false,
  b_reveal    boolean not null default false,
  created_at  timestamptz not null default now(),
  check (user_a <> user_b)
);
create index matches_user_a on public.matches (user_a);
create index matches_user_b on public.matches (user_b);

create table public.messages (
  id           uuid primary key default gen_random_uuid(),
  match_id     uuid not null references public.matches(id) on delete cascade,
  sender_id    uuid not null references public.users(id) on delete cascade,
  body_enc     bytea not null,
  created_at   timestamptz not null default now(),
  purge_after  timestamptz not null default (now() + interval '72 hours')
);
create index messages_match on public.messages (match_id, created_at);
create index messages_purge on public.messages (purge_after);

create table public.blocks (
  blocker     uuid not null references public.users(id) on delete cascade,
  blocked     uuid not null references public.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked),
  check (blocker <> blocked)
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid references public.matches(id) on delete set null,
  reporter    uuid not null references public.users(id) on delete cascade,
  reported    uuid not null references public.users(id) on delete cascade,
  reason      text not null,
  snapshot    jsonb,
  status      text not null default 'open',
  reviewer    uuid references auth.users(id),
  created_at  timestamptz not null default now()
);

create table public.strikes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  reason      text not null,
  severity    smallint not null default 1,
  created_at  timestamptz not null default now()
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor       uuid,
  action      text not null,
  target      text,
  created_at  timestamptz not null default now()
);
-- incognitoU Stage 1: deny-by-default security (RLS + grants).
-- Clients (anon key) can only: read own alias/intent/interests, update own intent/interests, read sessions.
-- Everything else goes through server routes using the service role.

alter table public.users            enable row level security;
alter table public.admins           enable row level security;
alter table public.otp_challenges   enable row level security;
alter table public.rate_limits      enable row level security;
alter table public.sessions         enable row level security;
alter table public.session_checkins enable row level security;
alter table public.matches          enable row level security;
alter table public.messages         enable row level security;
alter table public.blocks           enable row level security;
alter table public.reports          enable row level security;
alter table public.strikes          enable row level security;
alter table public.audit_log        enable row level security;

-- Supabase grants broad default privileges to anon/authenticated. Remove them all, then add back the minimum.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Column-level grants: email_hash, gender, reputation, verified_girl, is_test etc. are NEVER readable by clients.
grant select (id, alias, intent, interests, status, onboarded_at, created_at) on public.users to authenticated;
grant update (intent, interests) on public.users to authenticated;
grant select on public.sessions to authenticated;

create policy users_select_own on public.users
  for select to authenticated using (id = (select auth.uid()));

create policy users_update_own on public.users
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy sessions_read on public.sessions
  for select to authenticated using (true);

-- No policies on the remaining tables = no client access at all (service role bypasses RLS).
-- incognitoU Stage 1: server-side helpers (service role only).

create or replace function public.rl_hit(p_key text, p_window_seconds int, p_max int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz;
  v_count  int;
begin
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set count = r.count + 1
  returning r.count into v_count;
  return v_count <= p_max;
end $$;

create or replace function public.housekeeping()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.otp_challenges where expires_at < now() - interval '1 hour';
  delete from public.rate_limits    where window_start < now() - interval '1 day';
end $$;

revoke all on function public.rl_hit(text, int, int) from public, anon, authenticated;
revoke all on function public.housekeeping()         from public, anon, authenticated;
grant execute on function public.rl_hit(text, int, int) to service_role;
grant execute on function public.housekeeping()         to service_role;
-- incognitoU Stage 2: sessions, check-in, girls-first quota, matching rounds, chat state, reveal.
-- Run AFTER 0001-0003 (Stage 1). All functions are SECURITY DEFINER and callable by the service role only.

-- Profile fields shown ONLY after a mutual reveal. Server-only columns (no client grants).
alter table public.users
  add column first_name text check (first_name is null or char_length(first_name) between 1 and 30),
  add column about      text check (about is null or char_length(about) <= 140);

alter table public.sessions add constraint sessions_starts_at_key unique (starts_at);

alter table public.session_checkins
  add column last_seen_at    timestamptz not null default now(),
  add column idle_rounds     int not null default 0,
  add column skipped_streak  int not null default 0;

-- Reveal and keep-going state live on the match. 'revealed' is a timestamp now, not a state.
alter table public.matches drop column a_reveal, drop column b_reveal;
alter table public.matches
  add column a_keep       boolean not null default false,
  add column b_keep       boolean not null default false,
  add column a_reveal_at  timestamptz,
  add column b_reveal_at  timestamptz,
  add column revealed_at  timestamptz,
  add column ended_by     uuid references public.users(id) on delete set null,
  add column end_reason   text check (end_reason in ('skip','leave','block','expired','report')),
  add column ended_at     timestamptz;
alter table public.matches drop constraint matches_state_check;
alter table public.matches add constraint matches_state_check check (state in ('open','extended','ended'));
create index matches_active on public.matches (state, expires_at) where state in ('open','extended');

create table public.round_state (
  session_id   uuid primary key references public.sessions(id) on delete cascade,
  last_run_at  timestamptz not null default 'epoch'
);
alter table public.round_state enable row level security;
revoke all on public.round_state from anon, authenticated;
grant all on public.round_state to service_role;

-- DB-level guarantee: a user is in at most one active chat at a time.
create or replace function public.enforce_one_active_match() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext(least(new.user_a::text, new.user_b::text)));
  perform pg_advisory_xact_lock(hashtext(greatest(new.user_a::text, new.user_b::text)));
  if exists (
    select 1 from public.matches m
    where m.state in ('open','extended') and m.expires_at > now()
      and (m.user_a in (new.user_a, new.user_b) or m.user_b in (new.user_a, new.user_b))
  ) then
    raise exception 'active_match_exists';
  end if;
  return new;
end $$;
create trigger matches_one_active before insert on public.matches
  for each row execute function public.enforce_one_active_match();

-- ---------------------------------------------------------------------------
-- Round throttle: returns true for at most one caller per p_min_seconds.
create or replace function public.try_acquire_round(p_session uuid, p_min_seconds int) returns boolean
language plpgsql security definer set search_path = public as $$
declare ok boolean;
begin
  insert into public.round_state as r (session_id, last_run_at) values (p_session, now())
  on conflict (session_id) do update set last_run_at = now()
    where r.last_run_at <= now() - make_interval(secs => p_min_seconds)
  returning true into ok;
  return coalesce(ok, false);
end $$;

-- Everything the pure planner needs, in one read.
create or replace function public.snapshot_round(p_session uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with p as (
    select c.* from public.session_checkins c where c.session_id = p_session and c.state <> 'left'
  )
  select jsonb_build_object(
    'session', (select to_jsonb(s) from public.sessions s where s.id = p_session),
    'now', now(),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'state', p.state, 'gender', u.gender, 'interests', u.interests,
        'intent', u.intent, 'reputation', u.reputation, 'checked_in_at', p.checked_in_at,
        'last_seen_at', p.last_seen_at, 'idle_rounds', p.idle_rounds, 'skipped_streak', p.skipped_streak,
        'recent_sessions', (
          select count(*) from public.session_checkins c2 join public.sessions s2 on s2.id = c2.session_id
          where c2.user_id = p.user_id and c2.session_id <> p_session and s2.starts_at > now() - interval '7 days'),
        'has_active_match', exists (
          select 1 from public.matches m
          where m.state in ('open','extended') and m.expires_at > now() and p.user_id in (m.user_a, m.user_b))
      )) from p join public.users u on u.id = p.user_id), '[]'::jsonb),
    'blocks', coalesce((
      select jsonb_agg(jsonb_build_array(b.blocker, b.blocked)) from public.blocks b
      where b.blocker in (select user_id from p) and b.blocked in (select user_id from p)), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_array(m.user_a, m.user_b)) from public.matches m
      where m.created_at > now() - interval '14 days'
        and m.user_a in (select user_id from p) and m.user_b in (select user_id from p)), '[]'::jsonb)
  );
$$;

-- Applies a plan computed by the pure TypeScript planner. Atomic. The quota is RE-CHECKED here,
-- so even concurrent callers can never push boys above ceil(girls * ratio).
create or replace function public.apply_round(p_session uuid, p_plan jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ratio numeric; v_girls int; v_boys int; v_max int;
  v_uid uuid; v_pair jsonb; v_a uuid; v_b uuid; r record;
  v_expired int := 0; v_left int := 0; v_admitted int := 0; v_matched int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('session:' || p_session::text));

  with e as (
    update public.matches set state = 'ended', end_reason = 'expired', ended_at = now()
    where state in ('open','extended') and expires_at <= now() returning 1)
  select count(*) into v_expired from e;

  with l as (
    update public.session_checkins c set state = 'left'
    where c.session_id = p_session and c.state in ('waiting','admitted','in_chat')
      and c.user_id in (select x::uuid from jsonb_array_elements_text(coalesce(p_plan->'leave','[]'::jsonb)) x)
      and not exists (select 1 from public.matches m where m.state in ('open','extended')
                      and m.expires_at > now() and c.user_id in (m.user_a, m.user_b))
    returning 1)
  select count(*) into v_left from l;

  select boy_quota_ratio into v_ratio from public.sessions where id = p_session;
  select count(*) filter (where u.gender = 'f'),
         count(*) filter (where u.gender = 'm' and c.state in ('admitted','in_chat'))
    into v_girls, v_boys
  from public.session_checkins c join public.users u on u.id = c.user_id
  where c.session_id = p_session and c.state <> 'left';
  v_max := ceil(v_girls * v_ratio);

  for v_uid in
    select x::uuid from jsonb_array_elements_text(coalesce(p_plan->'admit','[]'::jsonb)) with ordinality t(x, i) order by i
  loop
    exit when v_boys >= v_max;
    update public.session_checkins c set state = 'admitted'
    where c.session_id = p_session and c.user_id = v_uid and c.state = 'waiting'
      and exists (select 1 from public.users u where u.id = v_uid and u.gender = 'm');
    if found then v_boys := v_boys + 1; v_admitted := v_admitted + 1; end if;
  end loop;

  for v_pair in select value from jsonb_array_elements(coalesce(p_plan->'pairs','[]'::jsonb)) loop
    v_a := (v_pair->>0)::uuid; v_b := (v_pair->>1)::uuid;
    begin
      if (select count(*) from public.session_checkins
          where session_id = p_session and user_id in (v_a, v_b) and state = 'admitted') = 2 then
        insert into public.matches (session_id, user_a, user_b, expires_at)
        values (p_session, v_a, v_b, now() + interval '24 hours');
        update public.session_checkins set state = 'in_chat', idle_rounds = 0
        where session_id = p_session and user_id in (v_a, v_b);
        v_matched := v_matched + 1;
      end if;
    exception when raise_exception or unique_violation then
      null; -- stale plan or race: skip this pair, the next round retries
    end;
  end loop;

  update public.session_checkins set idle_rounds = idle_rounds + 1
  where session_id = p_session and state = 'admitted'
    and user_id in (select x::uuid from jsonb_array_elements_text(coalesce(p_plan->'idle_inc','[]'::jsonb)) x);

  for r in select key, value from jsonb_each_text(coalesce(p_plan->'priorities','{}'::jsonb)) loop
    update public.session_checkins set priority = r.value::numeric
    where session_id = p_session and user_id = r.key::uuid;
  end loop;

  return jsonb_build_object('expired', v_expired, 'left', v_left, 'admitted', v_admitted, 'matched', v_matched,
                            'girls', v_girls, 'boys_admitted', v_boys, 'boys_max', v_max);
end $$;

-- ---------------------------------------------------------------------------
create or replace function public.check_in_user(p_user uuid, p_session uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_gender text; v_status text; v_onb timestamptz; v_state text; v_new text;
begin
  perform pg_advisory_xact_lock(hashtext('session:' || p_session::text));
  select gender, status, onboarded_at into v_gender, v_status, v_onb from public.users where id = p_user;
  if not found or v_onb is null or v_gender is null then raise exception 'not_onboarded'; end if;
  if v_status <> 'active' then raise exception 'not_active'; end if;
  if exists (select 1 from public.matches m where m.state in ('open','extended') and m.expires_at > now()
             and p_user in (m.user_a, m.user_b)) then
    raise exception 'active_chat';
  end if;

  select state into v_state from public.session_checkins where session_id = p_session and user_id = p_user;
  if found and v_state <> 'left' then
    update public.session_checkins set last_seen_at = now() where session_id = p_session and user_id = p_user;
    return v_state;
  end if;

  v_new := case when v_gender = 'm' then 'waiting' else 'admitted' end;
  insert into public.session_checkins (session_id, user_id, state, checked_in_at, last_seen_at, idle_rounds, skipped_streak)
  values (p_session, p_user, v_new, now(), now(), 0, 0)
  on conflict (session_id, user_id) do update
    set state = excluded.state, checked_in_at = now(), last_seen_at = now(), idle_rounds = 0, skipped_streak = 0;
  return v_new;
end $$;

create or replace function public.touch_presence(p_user uuid, p_session uuid) returns void
language sql security definer set search_path = public as $$
  update public.session_checkins set last_seen_at = now()
  where session_id = p_session and user_id = p_user and state <> 'left';
$$;

-- "Find a new match" after a chat ended, or "keep looking" after being paused.
create or replace function public.resume_user(p_user uuid, p_session uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_state text;
begin
  if exists (select 1 from public.matches m where m.state in ('open','extended') and m.expires_at > now()
             and p_user in (m.user_a, m.user_b)) then
    raise exception 'active_chat';
  end if;
  update public.session_checkins
     set state = case when state = 'in_chat' then 'admitted' else state end,
         idle_rounds = 0, last_seen_at = now()
   where session_id = p_session and user_id = p_user and state in ('admitted','in_chat')
  returning state into v_state;
  if v_state is null then raise exception 'not_checked_in'; end if;
  return v_state;
end $$;

create or replace function public.end_match(p_match uuid, p_actor uuid default null, p_reason text default 'leave') returns boolean
language plpgsql security definer set search_path = public as $$
declare m public.matches; v_other uuid; v_other_gender text;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.state = 'ended' then return false; end if;
  if p_actor is not null and p_actor not in (m.user_a, m.user_b) then raise exception 'not_member'; end if;

  update public.matches set state = 'ended', end_reason = p_reason, ended_by = p_actor, ended_at = now()
  where id = p_match;

  if p_actor is not null then
    v_other := case when m.user_a = p_actor then m.user_b else m.user_a end;
    if p_reason in ('skip','block') then
      update public.session_checkins set state = 'admitted', idle_rounds = 0, last_seen_at = now()
      where session_id = m.session_id and user_id = p_actor and state <> 'left';
    elsif p_reason = 'leave' then
      update public.session_checkins set state = 'left'
      where session_id = m.session_id and user_id = p_actor;
    end if;
    select gender into v_other_gender from public.users where id = v_other;
    if v_other_gender = 'm' then
      if p_reason in ('skip','block') then
        update public.session_checkins set skipped_streak = skipped_streak + 1
        where session_id = m.session_id and user_id = v_other;
      else
        update public.session_checkins set skipped_streak = 0
        where session_id = m.session_id and user_id = v_other;
      end if;
    end if;
  end if;
  return true;
end $$;

create or replace function public.check_out_user(p_user uuid, p_session uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_match uuid;
begin
  for v_match in select id from public.matches
    where session_id = p_session and state in ('open','extended') and p_user in (user_a, user_b)
  loop
    perform public.end_match(v_match, p_user, 'leave');
  end loop;
  update public.session_checkins set state = 'left' where session_id = p_session and user_id = p_user;
end $$;

create or replace function public.keep_going(p_match uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or p_user not in (m.user_a, m.user_b) then raise exception 'not_member'; end if;
  if m.state = 'ended' or m.expires_at <= now() then raise exception 'match_over'; end if;
  if p_user = m.user_a then update public.matches set a_keep = true where id = p_match;
  else update public.matches set b_keep = true where id = p_match; end if;
  update public.matches
     set state = 'extended', expires_at = greatest(expires_at, created_at + interval '72 hours')
   where id = p_match and a_keep and b_keep and state = 'open';
  select * into m from public.matches where id = p_match;
  return jsonb_build_object('state', m.state, 'expires_at', m.expires_at, 'a_keep', m.a_keep, 'b_keep', m.b_keep);
end $$;

-- Mutual reveal: both must tap within p_window_seconds of each other.
create or replace function public.tap_reveal(p_match uuid, p_user uuid, p_window_seconds int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m public.matches; v_other_at timestamptz;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or p_user not in (m.user_a, m.user_b) then raise exception 'not_member'; end if;
  if m.state = 'ended' or m.expires_at <= now() then raise exception 'match_over'; end if;
  if m.revealed_at is not null then return jsonb_build_object('status', 'revealed'); end if;

  if p_user = m.user_a then
    update public.matches set a_reveal_at = now() where id = p_match; v_other_at := m.b_reveal_at;
  else
    update public.matches set b_reveal_at = now() where id = p_match; v_other_at := m.a_reveal_at;
  end if;

  if v_other_at is not null and v_other_at > now() - make_interval(secs => p_window_seconds) then
    update public.matches set revealed_at = now() where id = p_match;
    return jsonb_build_object('status', 'revealed');
  end if;
  return jsonb_build_object('status', 'pending');
end $$;

-- ---------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.try_acquire_round(uuid,int)', 'public.snapshot_round(uuid)', 'public.apply_round(uuid,jsonb)',
    'public.check_in_user(uuid,uuid)', 'public.touch_presence(uuid,uuid)', 'public.resume_user(uuid,uuid)',
    'public.end_match(uuid,uuid,text)', 'public.check_out_user(uuid,uuid)', 'public.keep_going(uuid,uuid)',
    'public.tap_reveal(uuid,uuid,int)', 'public.enforce_one_active_match()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
-- incognitoU Stage 2: Realtime Authorization for private chat channels.
-- Topic format: match:<match uuid>. Only the two members may RECEIVE; nobody can send from a client.
-- (The server broadcasts via the Realtime REST API with the service role.)

create or replace function public.can_listen_match(p_topic text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.matches m
    where ('match:' || m.id::text) = p_topic
      and (select auth.uid()) in (m.user_a, m.user_b)
  );
$$;
revoke all on function public.can_listen_match(text) from public, anon;
grant execute on function public.can_listen_match(text) to authenticated, service_role;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute 'alter table realtime.messages enable row level security';
    execute 'drop policy if exists "match members can receive" on realtime.messages';
    execute $p$create policy "match members can receive" on realtime.messages
      for select to authenticated
      using (realtime.messages.extension = 'broadcast' and public.can_listen_match((select realtime.topic())))$p$;
  end if;
end $$;
