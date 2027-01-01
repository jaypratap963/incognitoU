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
