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
-- Note: RLS is already enabled on realtime.messages by Supabase; we only add a policy.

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
    execute 'drop policy if exists "match members can receive" on realtime.messages';
    execute $p$create policy "match members can receive" on realtime.messages
      for select to authenticated
      using (realtime.messages.extension = 'broadcast' and public.can_listen_match((select realtime.topic())))$p$;
  end if;
end $$;
-- incognitoU Build 3 (schema): passwords/PII vault, referrals + rewards, push, safety, appeals.
-- Run after 0001-0005. Safe on a database that already has Stage 2 data.

create or replace function public.gen_referral_code() returns text language plpgsql as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text := ''; i int;
begin
  for i in 1..6 loop s := s || substr(alphabet, 1 + floor(random() * 32)::int, 1); end loop;
  return s;
end $$;

alter table public.users
  add column email_enc            bytea,                       -- AES-GCM copy of the email, admin-decryptable only
  add column password_set_at      timestamptz,
  add column referral_code        text,
  add column referred_by          uuid references public.users(id) on delete set null,
  add column warning_message      text,
  add column queue_boost_minutes  int not null default 0 check (queue_boost_minutes between 0 and 600),
  add column trusted_credits      int not null default 0 check (trusted_credits >= 0),
  add column badges               text[] not null default '{}',
  add column notif_prefs          jsonb not null default '{"session":true,"match":true,"message":true,"keep":true,"rewards":true}';

create unique index users_referral_code_key on public.users (referral_code);
do $$
declare r record; n int;
begin
  for r in select id from public.users where referral_code is null loop
    for n in 1..10 loop
      begin
        update public.users set referral_code = public.gen_referral_code() where id = r.id;
        exit;
      exception when unique_violation then null;
      end;
    end loop;
  end loop;
end $$;
alter table public.users alter column referral_code set not null;
alter table public.users alter column referral_code set default public.gen_referral_code();

alter table public.otp_challenges drop constraint otp_challenges_purpose_check;
alter table public.otp_challenges add constraint otp_challenges_purpose_check check (purpose in ('user','admin','reset'));

alter table public.session_checkins add column trusted_only boolean not null default false;

alter table public.matches
  add column a_msgs int not null default 0,
  add column b_msgs int not null default 0,
  add column keep_declined boolean not null default false,
  add column reopened_at timestamptz;

alter table public.strikes
  add column action text,
  add column report_id uuid,
  add column created_by uuid;

-- Reports: user reports and automatic flags share one queue. Snapshots are stored ENCRYPTED.
alter table public.reports alter column reporter drop not null;
alter table public.reports drop column snapshot;
alter table public.reports
  add column source       text not null default 'user' check (source in ('user','auto')),
  add column severity     text not null default 'normal' check (severity in ('normal','high')),
  add column details      text check (details is null or char_length(details) <= 500),
  add column snapshot_enc bytea,
  add column resolution   text,
  add column resolved_at  timestamptz,
  add column resolved_by  uuid references auth.users(id);
alter table public.reports add constraint reports_status_check check (status in ('open','dismissed','actioned'));
create unique index reports_auto_dedupe on public.reports (match_id, reason) where source = 'auto' and status = 'open';
create index reports_queue on public.reports (status, severity, created_at);
alter table public.strikes add constraint strikes_report_fk foreign key (report_id) references public.reports(id) on delete set null;

create table public.banned_hashes (
  email_hash text primary key,
  banned_at  timestamptz not null default now(),
  reason     text
);

create table public.appeals (
  id              uuid primary key default gen_random_uuid(),
  email_hash      text not null,
  email_enc       bytea,
  message         text not null check (char_length(message) between 10 and 1000),
  status          text not null default 'open' check (status in ('open','approved','denied')),
  created_at      timestamptz not null default now(),
  resolved_by     uuid references auth.users(id),
  resolved_at     timestamptz,
  resolution_note text
);

create table public.filter_terms (
  id         uuid primary key default gen_random_uuid(),
  term       text not null unique,
  category   text not null check (category in ('abuse','sexual','threat','reveal_pressure','slur')),
  action     text not null default 'block' check (action in ('block','flag')),
  severity   text not null default 'normal' check (severity in ('normal','high')),
  created_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  user_agent  text,
  created_at  timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table public.notification_events (
  session_id uuid not null references public.sessions(id) on delete cascade,
  kind       text not null,
  sent_at    timestamptz not null default now(),
  primary key (session_id, kind)
);

create table public.referrals (
  id           uuid primary key default gen_random_uuid(),
  referrer_id  uuid not null references public.users(id) on delete cascade,
  invitee_id   uuid not null unique references public.users(id) on delete cascade,
  code         text not null,
  created_at   timestamptz not null default now(),
  qualified_at timestamptz,
  card_id      uuid
);
create index referrals_referrer on public.referrals (referrer_id);

create table public.reward_config (
  id                      int primary key default 1 check (id = 1),
  weekly_budget           int not null default 200 check (weekly_budget >= 0),
  max_cash_cards_per_user int not null default 5 check (max_cash_cards_per_user >= 0),
  prize_table             jsonb not null default '[{"amount":5,"weight":52},{"amount":10,"weight":30},{"amount":20,"weight":12},{"amount":40,"weight":5.5},{"amount":100,"weight":0.5}]',
  perk_table              jsonb not null default '{"m":[{"perk":"queue_boost","value":20,"weight":1}],"f":[{"perk":"trusted_mode","value":3,"weight":1}],"other":[{"perk":"badge","value":0,"weight":1}]}',
  updated_at              timestamptz not null default now()
);
insert into public.reward_config default values;

create table public.reward_cards (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.users(id) on delete cascade,
  referral_id uuid references public.referrals(id) on delete set null,
  kind        text not null check (kind in ('cash','perk')),
  amount      int  not null default 0 check (amount >= 0),
  perk        text,
  perk_value  int,
  state       text not null default 'unscratched' check (state in ('unscratched','scratched','claimed','paid')),
  created_at  timestamptz not null default now(),
  scratched_at timestamptz,
  claimed_at  timestamptz,
  paid_at     timestamptz,
  paid_by     uuid references auth.users(id),
  upi_enc     bytea,                  -- deleted as soon as the payout is marked paid
  payout_ref  text
);
create index reward_cards_user on public.reward_cards (user_id);
create index reward_cards_queue on public.reward_cards (state, claimed_at);
alter table public.referrals add constraint referrals_card_fk foreign key (card_id) references public.reward_cards(id) on delete set null;

-- Server-only: RLS on, no policies, no client grants.
do $$
declare t text;
begin
  foreach t in array array['banned_hashes','appeals','filter_terms','push_subscriptions','notification_events',
                           'referrals','reward_config','reward_cards']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- incognitoU Build 3 (functions). All SECURITY DEFINER, service role only.

create or replace function public.has_active_match(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.matches m where m.state in ('open','extended')
                 and m.expires_at > now() and p_user in (m.user_a, m.user_b));
$$;

-- ---------------------------------------------------------------- check-in (adds trusted mode, lazy un-suspend)
drop function if exists public.check_in_user(uuid, uuid);
create or replace function public.check_in_user(p_user uuid, p_session uuid, p_trusted boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare v_gender text; v_status text; v_until timestamptz; v_onb timestamptz; v_credits int;
        v_state text; v_new text; v_trusted boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('session:' || p_session::text));
  select gender, status, suspended_until, onboarded_at, trusted_credits
    into v_gender, v_status, v_until, v_onb, v_credits from public.users where id = p_user;
  if not found or v_onb is null or v_gender is null then raise exception 'not_onboarded'; end if;
  if v_status = 'suspended' and (v_until is null or v_until <= now()) then
    update public.users set status = 'active', suspended_until = null where id = p_user; v_status := 'active';
  end if;
  if v_status <> 'active' then raise exception 'not_active'; end if;
  if public.has_active_match(p_user) then raise exception 'active_chat'; end if;

  select state into v_state from public.session_checkins where session_id = p_session and user_id = p_user;
  if found and v_state <> 'left' then
    update public.session_checkins set last_seen_at = now() where session_id = p_session and user_id = p_user;
    return v_state;
  end if;

  if p_trusted and v_gender = 'f' and v_credits > 0 then
    update public.users set trusted_credits = trusted_credits - 1 where id = p_user;
    v_trusted := true;
  end if;
  v_new := case when v_gender = 'm' then 'waiting' else 'admitted' end;
  insert into public.session_checkins (session_id, user_id, state, checked_in_at, last_seen_at, idle_rounds, skipped_streak, trusted_only)
  values (p_session, p_user, v_new, now(), now(), 0, 0, v_trusted)
  on conflict (session_id, user_id) do update
    set state = excluded.state, checked_in_at = now(), last_seen_at = now(), idle_rounds = 0,
        skipped_streak = 0, trusted_only = excluded.trusted_only;
  return v_new;
end $$;

-- ---------------------------------------------------------------- snapshot / apply (boost, trusted, ids returned)
create or replace function public.snapshot_round(p_session uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with p as (select c.* from public.session_checkins c where c.session_id = p_session and c.state <> 'left')
  select jsonb_build_object(
    'session', (select to_jsonb(s) from public.sessions s where s.id = p_session),
    'now', now(),
    'checkins', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', p.user_id, 'state', p.state, 'gender', u.gender, 'interests', u.interests,
        'intent', u.intent, 'reputation', u.reputation, 'checked_in_at', p.checked_in_at,
        'last_seen_at', p.last_seen_at, 'idle_rounds', p.idle_rounds, 'skipped_streak', p.skipped_streak,
        'trusted_only', p.trusted_only, 'boost_minutes', u.queue_boost_minutes,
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

create or replace function public.apply_round(p_session uuid, p_plan jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ratio numeric; v_girls int; v_boys int; v_max int;
  v_uid uuid; v_pair jsonb; v_a uuid; v_b uuid; r record;
  v_expired int := 0; v_left int := 0; v_admitted int := 0; v_matched int := 0;
  v_pairs jsonb := '[]'::jsonb; v_adm jsonb := '[]'::jsonb;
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
      and not public.has_active_match(c.user_id)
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
    if found then
      v_boys := v_boys + 1; v_admitted := v_admitted + 1; v_adm := v_adm || to_jsonb(v_uid::text);
      update public.users set queue_boost_minutes = 0 where id = v_uid;
    end if;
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
        v_pairs := v_pairs || jsonb_build_array(jsonb_build_array(v_a::text, v_b::text));
      end if;
    exception when raise_exception or unique_violation then
      null;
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
                            'girls', v_girls, 'boys_admitted', v_boys, 'boys_max', v_max,
                            'pairs', v_pairs, 'admitted_ids', v_adm);
end $$;

-- ---------------------------------------------------------------- chat lifecycle
create or replace function public.bump_msgs(p_match uuid, p_side text) returns void
language sql security definer set search_path = public as $$
  update public.matches set a_msgs = a_msgs + (p_side = 'a')::int, b_msgs = b_msgs + (p_side = 'b')::int
  where id = p_match;
$$;

create or replace function public.end_match(p_match uuid, p_actor uuid default null, p_reason text default 'leave') returns boolean
language plpgsql security definer set search_path = public as $$
declare m public.matches; v_other uuid; v_other_gender text;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.state = 'ended' then return false; end if;
  if p_actor is not null and p_actor not in (m.user_a, m.user_b) then raise exception 'not_member'; end if;

  update public.matches set state = 'ended', end_reason = p_reason, ended_by = p_actor, ended_at = now() where id = p_match;

  -- a clean, two-sided conversation builds reputation (used by trusted-only matching)
  if m.a_msgs >= 3 and m.b_msgs >= 3 and p_reason in ('skip','leave','expired') then
    update public.users set reputation = least(100, reputation + 2) where id in (m.user_a, m.user_b);
  end if;

  if p_actor is not null then
    v_other := case when m.user_a = p_actor then m.user_b else m.user_a end;
    if p_reason in ('skip','block','report') then
      update public.session_checkins set state = 'admitted', idle_rounds = 0, last_seen_at = now()
      where session_id = m.session_id and user_id = p_actor and state <> 'left';
    elsif p_reason = 'leave' then
      update public.session_checkins set state = 'left' where session_id = m.session_id and user_id = p_actor;
    end if;
    select gender into v_other_gender from public.users where id = v_other;
    if v_other_gender = 'm' then
      if p_reason in ('skip','block','report') then
        update public.session_checkins set skipped_streak = skipped_streak + 1
        where session_id = m.session_id and user_id = v_other;
      else
        update public.session_checkins set skipped_streak = 0 where session_id = m.session_id and user_id = v_other;
      end if;
    end if;
  end if;
  return true;
end $$;

create or replace function public.keep_going(p_match uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m public.matches; v_newly boolean;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or p_user not in (m.user_a, m.user_b) then raise exception 'not_member'; end if;
  if m.state = 'ended' or m.expires_at <= now() then raise exception 'match_over'; end if;
  v_newly := not (case when p_user = m.user_a then m.a_keep else m.b_keep end);
  if p_user = m.user_a then update public.matches set a_keep = true where id = p_match;
  else update public.matches set b_keep = true where id = p_match; end if;
  -- both agreed: the chat now lasts 7 days from this moment (messages still purge after 72 h)
  update public.matches set state = 'extended', expires_at = now() + interval '7 days'
   where id = p_match and a_keep and b_keep and state = 'open';
  select * into m from public.matches where id = p_match;
  return jsonb_build_object('state', m.state, 'expires_at', m.expires_at, 'a_keep', m.a_keep, 'b_keep', m.b_keep, 'newly', v_newly);
end $$;

create or replace function public.accept_keep(p_match uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare m public.matches; v_other uuid;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or p_user not in (m.user_a, m.user_b) then raise exception 'not_member'; end if;
  v_other := case when m.user_a = p_user then m.user_b else m.user_a end;
  perform pg_advisory_xact_lock(hashtext(least(p_user::text, v_other::text)));
  perform pg_advisory_xact_lock(hashtext(greatest(p_user::text, v_other::text)));
  if m.state <> 'ended' or m.end_reason is distinct from 'expired' or m.keep_declined
     or m.ended_at is null or m.ended_at < now() - interval '48 hours'
     or not ((p_user = m.user_a and m.b_keep and not m.a_keep) or (p_user = m.user_b and m.a_keep and not m.b_keep)) then
    raise exception 'request_unavailable';
  end if;
  if public.has_active_match(p_user) then raise exception 'active_chat'; end if;
  if public.has_active_match(v_other) then raise exception 'other_busy'; end if;
  update public.matches
     set state = 'extended', a_keep = true, b_keep = true, expires_at = now() + interval '7 days',
         ended_at = null, end_reason = null, ended_by = null, reopened_at = now()
   where id = p_match;
  return jsonb_build_object('match_id', p_match, 'other', v_other);
end $$;

create or replace function public.decline_keep(p_match uuid, p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.matches set keep_declined = true where id = p_match and p_user in (user_a, user_b);
end $$;

-- ---------------------------------------------------------------- safety: strikes, bans
create or replace function public.apply_strike(
  p_user uuid, p_action text, p_reason text, p_severity text, p_actor uuid, p_report uuid default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_prior int; v_action text := p_action; v_match uuid; v_hash text;
begin
  if p_action not in ('warn','suspend3','suspend30','ban','auto') then raise exception 'bad_action'; end if;
  perform pg_advisory_xact_lock(hashtext('strike:' || p_user::text));
  select count(*) into v_prior from public.strikes where user_id = p_user and severity = 1;
  if v_action = 'auto' then
    v_action := case v_prior when 0 then 'warn' when 1 then 'suspend3' when 2 then 'suspend30' else 'ban' end;
  end if;

  insert into public.strikes (user_id, reason, severity, action, report_id, created_by)
  values (p_user, p_reason, case when p_severity = 'high' then 3 else 1 end, v_action, p_report, p_actor);

  update public.users set reputation = greatest(0, reputation - case v_action when 'warn' then 10 when 'ban' then 40 else 20 end)
   where id = p_user;

  if v_action = 'warn' then
    update public.users set warning_message = 'A reviewer issued a warning: ' || left(p_reason, 200)
                            || '. Further reports can lead to suspension.' where id = p_user;
  else
    if v_action in ('suspend3','suspend30') then
      update public.users set status = 'suspended',
             suspended_until = now() + case v_action when 'suspend3' then interval '3 days' else interval '30 days' end
       where id = p_user;
    else
      update public.users set status = 'banned', suspended_until = null where id = p_user returning email_hash into v_hash;
      insert into public.banned_hashes (email_hash, reason) values (v_hash, left(p_reason, 200)) on conflict do nothing;
    end if;
    for v_match in select id from public.matches where state in ('open','extended') and p_user in (user_a, user_b) loop
      perform public.end_match(v_match, null, 'report');
    end loop;
    update public.session_checkins set state = 'left' where user_id = p_user and state <> 'left';
  end if;

  insert into public.audit_log (actor, action, target) values (p_actor, 'strike.' || v_action, p_user::text);
  return jsonb_build_object('action', v_action, 'prior_strikes', v_prior);
end $$;

create or replace function public.unban_user(p_user uuid, p_actor uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_hash text;
begin
  update public.users set status = 'active', suspended_until = null where id = p_user returning email_hash into v_hash;
  delete from public.banned_hashes where email_hash = v_hash;
  insert into public.audit_log (actor, action, target) values (p_actor, 'user.restore', p_user::text);
end $$;

-- ---------------------------------------------------------------- referrals and rewards
create or replace function public.qualify_referrals(p_referrer uuid default null)
returns table (referral_id uuid, referrer_id uuid)
language plpgsql security definer set search_path = public as $$
begin
  update public.referrals r set qualified_at = now()
   where r.qualified_at is null
     and (p_referrer is null or r.referrer_id = p_referrer)
     and exists (select 1 from public.users u where u.id = r.invitee_id and u.status = 'active'
                 and u.created_at <= now() - interval '7 days')
     and not exists (select 1 from public.reports rp where rp.reported = r.invitee_id and rp.status in ('open','actioned'))
     and (select count(*) from public.matches m
           where r.invitee_id in (m.user_a, m.user_b) and m.a_msgs >= 3 and m.b_msgs >= 3
             and coalesce(m.end_reason, '') <> 'report') >= 2;
  return query select r.id, r.referrer_id from public.referrals r
   where r.qualified_at is not null and r.card_id is null and (p_referrer is null or r.referrer_id = p_referrer);
end $$;

-- Budget and per-user caps are enforced here, atomically. TS supplies the random draw.
create or replace function public.issue_card(p_user uuid, p_referral uuid, p_cash int, p_perk text, p_perk_value int) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_budget int; v_max int; v_week timestamptz; v_spent int; v_user_cash int; v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('rewards'));
  if p_referral is not null and exists (select 1 from public.referrals where id = p_referral and card_id is not null) then
    return null;
  end if;
  select weekly_budget, max_cash_cards_per_user into v_budget, v_max from public.reward_config where id = 1;
  v_week := date_trunc('week', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  select coalesce(sum(amount), 0) into v_spent from public.reward_cards where kind = 'cash' and created_at >= v_week;
  select count(*) into v_user_cash from public.reward_cards where user_id = p_user and kind = 'cash';

  if p_cash > 0 and v_spent + p_cash <= v_budget and v_user_cash < v_max then
    insert into public.reward_cards (user_id, referral_id, kind, amount) values (p_user, p_referral, 'cash', p_cash) returning id into v_id;
  else
    insert into public.reward_cards (user_id, referral_id, kind, perk, perk_value) values (p_user, p_referral, 'perk', p_perk, p_perk_value) returning id into v_id;
  end if;
  if p_referral is not null then update public.referrals set card_id = v_id where id = p_referral; end if;
  return v_id;
end $$;

create or replace function public.scratch_card(p_card uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.reward_cards;
begin
  select * into c from public.reward_cards where id = p_card and user_id = p_user for update;
  if not found then raise exception 'not_found'; end if;
  if c.state = 'unscratched' then
    update public.reward_cards set state = 'scratched', scratched_at = now() where id = p_card;
    if c.kind = 'perk' then
      if c.perk = 'queue_boost' then
        update public.users set queue_boost_minutes = least(600, queue_boost_minutes + coalesce(c.perk_value, 0)) where id = p_user;
      elsif c.perk = 'trusted_mode' then
        update public.users set trusted_credits = trusted_credits + coalesce(c.perk_value, 0) where id = p_user;
      elsif c.perk = 'badge' then
        update public.users set badges = array(select distinct unnest(badges || array['supporter'])) where id = p_user;
      end if;
    end if;
  end if;
  return jsonb_build_object('kind', c.kind, 'amount', c.amount, 'perk', c.perk, 'perk_value', c.perk_value);
end $$;

create or replace function public.claim_card(p_card uuid, p_user uuid, p_upi_enc bytea) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.reward_cards set state = 'claimed', claimed_at = now(), upi_enc = p_upi_enc
   where id = p_card and user_id = p_user and kind = 'cash' and amount > 0 and state = 'scratched';
  if not found then raise exception 'not_claimable'; end if;
end $$;

create or replace function public.mark_paid(p_card uuid, p_admin uuid, p_ref text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  update public.reward_cards set state = 'paid', paid_at = now(), paid_by = p_admin, payout_ref = left(p_ref, 100), upi_enc = null
   where id = p_card and state = 'claimed' returning user_id into v_user;
  if not found then raise exception 'not_claimed'; end if;
  insert into public.audit_log (actor, action, target) values (p_admin, 'payout.paid', p_card::text);
  return v_user;
end $$;

-- ---------------------------------------------------------------- housekeeping / purge
create or replace function public.purge_expired() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_msgs int; v_snaps int; v_matches int;
begin
  with d as (delete from public.messages where purge_after <= now() returning 1) select count(*) into v_msgs from d;
  with s as (update public.reports set snapshot_enc = null
              where status <> 'open' and resolved_at < now() - interval '30 days' and snapshot_enc is not null returning 1)
    select count(*) into v_snaps from s;
  with mm as (delete from public.matches where state = 'ended' and ended_at < now() - interval '30 days' returning 1)
    select count(*) into v_matches from mm;
  perform public.housekeeping();
  insert into public.audit_log (actor, action, target)
  values (null, 'system.purge', format('messages=%s snapshots=%s matches=%s', v_msgs, v_snaps, v_matches));
  return jsonb_build_object('messages', v_msgs, 'snapshots', v_snaps, 'matches', v_matches);
end $$;

create or replace function public.revoke_user_sessions(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  begin
    execute 'delete from auth.sessions where user_id = $1' using p_user;
  exception when others then null; -- best effort; never block a password reset
  end;
end $$;

-- ---------------------------------------------------------------- grants
do $$
declare f text;
begin
  foreach f in array array[
    'public.has_active_match(uuid)', 'public.check_in_user(uuid,uuid,boolean)', 'public.snapshot_round(uuid)',
    'public.apply_round(uuid,jsonb)', 'public.bump_msgs(uuid,text)', 'public.end_match(uuid,uuid,text)',
    'public.keep_going(uuid,uuid)', 'public.accept_keep(uuid,uuid)', 'public.decline_keep(uuid,uuid)',
    'public.apply_strike(uuid,text,text,text,uuid,uuid)', 'public.unban_user(uuid,uuid)',
    'public.qualify_referrals(uuid)', 'public.issue_card(uuid,uuid,int,text,int)', 'public.scratch_card(uuid,uuid)',
    'public.claim_card(uuid,uuid,bytea)', 'public.mark_paid(uuid,uuid,text)', 'public.purge_expired()',
    'public.revoke_user_sessions(uuid)', 'public.gen_referral_code()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
-- incognitoU Build 3: starter word list for the chat filter (English + Hinglish). Editable in /admin/filters.
-- Matching is case-insensitive, ignores spacing tricks and common letter swaps (0->o, 1->i, @->a, $->s).
-- Contact details (links, phone numbers, @handles, emails) are blocked by code, not by this list.
insert into public.filter_terms (term, category, action, severity) values
  -- abuse and slurs
  ('fuck you', 'abuse', 'block', 'normal'), ('motherfucker', 'abuse', 'block', 'normal'), ('bitch', 'abuse', 'block', 'normal'),
  ('asshole', 'abuse', 'block', 'normal'), ('bastard', 'abuse', 'block', 'normal'), ('slut', 'abuse', 'block', 'normal'),
  ('whore', 'abuse', 'block', 'normal'), ('retard', 'slur', 'block', 'normal'),
  ('madarchod', 'abuse', 'block', 'normal'), ('behenchod', 'abuse', 'block', 'normal'), ('bhenchod', 'abuse', 'block', 'normal'),
  ('chutiya', 'abuse', 'block', 'normal'), ('gandu', 'abuse', 'block', 'normal'), ('gaandu', 'abuse', 'block', 'normal'),
  ('randi', 'abuse', 'block', 'normal'), ('bhosdike', 'abuse', 'block', 'normal'), ('bhosdi', 'abuse', 'block', 'normal'),
  ('harami', 'abuse', 'block', 'normal'), ('lund', 'sexual', 'block', 'normal'), ('lauda', 'sexual', 'block', 'normal'),
  -- sexual content
  ('send nudes', 'sexual', 'block', 'normal'), ('nudes', 'sexual', 'block', 'normal'), ('dick pic', 'sexual', 'block', 'normal'),
  ('sex chat', 'sexual', 'block', 'normal'), ('sexting', 'sexual', 'block', 'normal'), ('horny', 'sexual', 'block', 'normal'),
  ('boobs', 'sexual', 'block', 'normal'), ('blowjob', 'sexual', 'block', 'normal'), ('hookup', 'sexual', 'block', 'normal'),
  ('chudai', 'sexual', 'block', 'normal'), ('sexy pic', 'sexual', 'block', 'normal'),
  -- threats and blackmail: blocked AND reported automatically for same-day review
  ('i will kill you', 'threat', 'block', 'high'), ('i will find you', 'threat', 'block', 'high'),
  ('i know where you live', 'threat', 'block', 'high'), ('i will leak', 'threat', 'block', 'high'),
  ('leak your', 'threat', 'block', 'high'), ('blackmail', 'threat', 'block', 'high'), ('expose you', 'threat', 'block', 'high'),
  ('i will make you viral', 'threat', 'block', 'high'), ('i will tell everyone who you are', 'threat', 'block', 'high'),
  ('mar dunga', 'threat', 'block', 'high'), ('jaan se maar', 'threat', 'block', 'high'), ('dhamki', 'threat', 'block', 'high'),
  -- pressure to reveal identity
  ('send your pic', 'reveal_pressure', 'block', 'normal'), ('send a selfie', 'reveal_pressure', 'block', 'normal'),
  ('show your face', 'reveal_pressure', 'block', 'normal'), ('what is your real name', 'reveal_pressure', 'block', 'normal'),
  ('tell me your name', 'reveal_pressure', 'block', 'normal'), ('which hostel', 'reveal_pressure', 'block', 'normal'),
  ('which branch are you', 'reveal_pressure', 'block', 'normal'), ('your roll number', 'reveal_pressure', 'block', 'normal'),
  ('where do you live', 'reveal_pressure', 'block', 'normal'), ('apna naam batao', 'reveal_pressure', 'block', 'normal'),
  ('photo bhejo', 'reveal_pressure', 'block', 'normal'), ('pic bhejo', 'reveal_pressure', 'block', 'normal'),
  ('tap reveal now', 'reveal_pressure', 'block', 'normal')
on conflict (term) do nothing;
