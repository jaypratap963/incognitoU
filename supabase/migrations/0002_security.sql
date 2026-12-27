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
