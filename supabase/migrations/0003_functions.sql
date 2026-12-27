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
