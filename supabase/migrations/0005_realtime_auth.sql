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
