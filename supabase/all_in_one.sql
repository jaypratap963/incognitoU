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
