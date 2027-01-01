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
