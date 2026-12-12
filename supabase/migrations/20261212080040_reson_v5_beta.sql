begin;

create schema if not exists reson_private;
revoke all on schema reson_private from public, anon, authenticated;
grant usage on schema reson_private to authenticated;

create table public.profiles (
  id uuid primary key references auth.users(id),
  display_name text not null check (char_length(display_name) between 1 and 80),
  date_of_birth date not null check (date_of_birth >= date '1900-01-01' and date_of_birth <= current_date),
  role text not null default 'listener' check (role in ('listener', 'artist', 'admin')),
  accepts_fan_dm boolean not null default false,
  read_receipts boolean not null default false,
  zero_play_destination text not null default 'new_artist_fund'
    check (zero_play_destination in ('new_artist_fund', 'undecided')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.artists (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+([_-][a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  bio text not null default '' check (char_length(bio) <= 2000),
  region text not null,
  genres text[] not null default '{}',
  external_links jsonb not null default '[]' check (jsonb_typeof(external_links) = 'array'),
  image_url text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.artist_members (
  artist_id uuid not null references public.artists(id),
  user_id uuid not null references public.profiles(id),
  member_role text not null check (member_role in ('owner', 'editor')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (artist_id, user_id)
);

create table public.tracks (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id),
  title text not null check (char_length(title) between 1 and 160),
  duration_seconds integer not null check (duration_seconds > 0),
  object_key text not null unique,
  is_ai_generated boolean not null default false,
  rights_status text not null default 'submitted'
    check (rights_status in ('submitted', 'verified', 'held', 'rejected')),
  is_distributable boolean not null default false,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (artist_id, id),
  check (not is_distributable or rights_status = 'verified')
);

create table public.guardian_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id),
  purpose text not null check (purpose in ('track_license', 'support_payout')),
  guardian_email text not null,
  token_hash text not null unique,
  expires_at timestamptz not null,
  approved_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, id),
  check (expires_at > created_at),
  check (approved_at is null or approved_at between created_at and expires_at)
);

create table public.rights_declarations (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references public.tracks(id),
  submitted_by uuid not null references public.profiles(id),
  has_distribution_rights boolean not null,
  has_conflicting_contract boolean not null,
  uses_publishing_administration boolean not null,
  coauthor_and_member_consent boolean not null,
  accepts_change_notification boolean not null,
  accepts_compensation_terms boolean not null,
  guardian_consent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (submitted_by, guardian_consent_id) references public.guardian_consents(user_id, id)
);

create table public.recommendations (
  id uuid primary key default gen_random_uuid(),
  source_artist_id uuid not null references public.artists(id),
  target_artist_id uuid not null references public.artists(id),
  reason text not null check (reason in ('performed_together', 'influenced', 'like')),
  comment text not null default '' check (char_length(comment) <= 140),
  recommended_track_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (target_artist_id, recommended_track_id) references public.tracks(artist_id, id),
  check (source_artist_id <> target_artist_id)
);

create table public.artist_relations (
  id uuid primary key default gen_random_uuid(),
  source_artist_id uuid not null references public.artists(id),
  target_artist_id uuid not null references public.artists(id),
  kind text not null check (kind in ('performed_together', 'influenced', 'want_to_collaborate')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (source_artist_id <> target_artist_id)
);

create table public.scenes (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+([_-][a-z0-9]+)*$'),
  name text not null,
  region text not null,
  genre text,
  description text not null default '',
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.scene_artists (
  scene_id uuid not null references public.scenes(id),
  artist_id uuid not null references public.artists(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (scene_id, artist_id)
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  owner_artist_id uuid not null references public.artists(id),
  title text not null,
  starts_at timestamptz not null,
  venue text not null,
  ticket_url text,
  state text not null default 'scheduled' check (state in ('scheduled', 'postponed', 'cancelled', 'completed')),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.event_artists (
  event_id uuid not null references public.events(id),
  artist_id uuid not null references public.artists(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (event_id, artist_id)
);

create table public.follows (
  user_id uuid not null references public.profiles(id),
  artist_id uuid not null references public.artists(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (user_id, artist_id)
);

create table public.profile_follows (
  follower_id uuid not null references public.profiles(id),
  followed_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id),
  body text not null check (char_length(body) between 1 and 2000),
  visibility text not null default 'private' check (visibility in ('private', 'followers', 'public')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.play_logs (
  id uuid primary key default gen_random_uuid(),
  listener_id uuid not null references public.profiles(id),
  track_id uuid not null references public.tracks(id),
  recommendation_id uuid references public.recommendations(id),
  recommendation_depth integer check (recommendation_depth > 0),
  started_at timestamptz not null,
  listened_seconds integer not null check (listened_seconds >= 0),
  validity text not null default 'pending' check (validity in ('pending', 'valid', 'invalid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (recommendation_depth is null or recommendation_id is not null)
);

create table public.distribution_rules (
  version integer primary key check (version > 0),
  rate_bps integer not null check (rate_bps between 8000 and 10000),
  minimum_seconds integer not null check (minimum_seconds > 0),
  beta_points integer not null check (beta_points >= 0),
  fund_rate_bps integer not null check (fund_rate_bps between 0 and 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.distribution_runs (
  id uuid primary key default gen_random_uuid(),
  month_start date not null check (extract(day from month_start) = 1),
  rule_version integer not null references public.distribution_rules(version),
  unit text not null check (unit in ('point', 'jpy')),
  status text not null default 'draft' check (status in ('draft', 'finalized')),
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((status = 'finalized') = (finalized_at is not null))
);

create table public.distribution_lines (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.distribution_runs(id),
  listener_id uuid not null references public.profiles(id),
  artist_id uuid references public.artists(id),
  held_track_id uuid,
  destination text not null check (destination in ('artist', 'new_artist_fund', 'unassigned')),
  amount integer not null check (amount >= 0),
  valid_seconds bigint not null default 0 check (valid_seconds >= 0),
  status text not null default 'available' check (status in ('available', 'held')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (artist_id, held_track_id) references public.tracks(artist_id, id),
  check ((destination = 'artist') = (artist_id is not null)),
  check ((status = 'held') = (held_track_id is not null)),
  check (held_track_id is null or artist_id is not null)
);

create table public.artist_distribution_totals (
  run_id uuid not null references public.distribution_runs(id),
  artist_id uuid not null references public.artists(id),
  total_amount bigint not null check (total_amount >= 0),
  listener_count integer not null check (listener_count >= 0),
  total_valid_seconds bigint not null check (total_valid_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (run_id, artist_id)
);

create table public.dm_threads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('direct', 'group')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.dm_participants (
  thread_id uuid not null references public.dm_threads(id),
  user_id uuid not null references public.profiles(id),
  state text not null default 'invited' check (state in ('invited', 'active', 'declined', 'left')),
  last_read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (thread_id, user_id)
);

create table public.dm_requests (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.dm_threads(id),
  sender_id uuid not null,
  recipient_id uuid not null,
  request_text text not null check (char_length(request_text) between 1 and 1000),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (thread_id, sender_id) references public.dm_participants(thread_id, user_id),
  foreign key (thread_id, recipient_id) references public.dm_participants(thread_id, user_id),
  check (sender_id <> recipient_id)
);

create table public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references public.dm_threads(id),
  sender_id uuid not null,
  body text not null check (char_length(body) between 1 and 4000),
  moderated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (thread_id, sender_id) references public.dm_participants(thread_id, user_id)
);

create table public.dm_attachments (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.dm_messages(id),
  kind text not null check (kind in ('image', 'link')),
  object_key text,
  url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (
    (kind = 'image' and object_key is not null and url is null)
    or (kind = 'link' and url is not null and object_key is null)
  )
);

create table public.blocks (
  blocker_id uuid not null references public.profiles(id),
  blocked_id uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id),
  message_id uuid references public.dm_messages(id),
  track_id uuid references public.tracks(id),
  artist_id uuid references public.artists(id),
  reason text not null check (char_length(reason) between 1 and 2000),
  involves_minor boolean not null default false,
  status text not null default 'open' check (status in ('open', 'in_review', 'closed')),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (num_nonnulls(message_id, track_id, artist_id) = 1)
);

create table public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id),
  name text not null,
  description text not null default '',
  monthly_price_jpy integer not null check (monthly_price_jpy = 0 or monthly_price_jpy >= 150),
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (artist_id, id)
);

create table public.artist_memberships (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id),
  user_id uuid not null references public.profiles(id),
  plan_id uuid not null,
  status text not null check (status in ('active', 'ended', 'pending')),
  provider_subscription_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (artist_id, plan_id) references public.membership_plans(artist_id, id)
);

create table public.support_payments (
  id uuid primary key default gen_random_uuid(),
  listener_id uuid not null references public.profiles(id),
  artist_id uuid not null references public.artists(id),
  kind text not null check (kind in ('tip', 'membership')),
  amount_jpy integer not null check (amount_jpy > 0),
  platform_fee_jpy integer not null default 0 check (platform_fee_jpy >= 0 and platform_fee_jpy <= amount_jpy),
  processor_fee_jpy integer not null default 0 check (processor_fee_jpy >= 0),
  fee_paid_by_platform boolean not null default true,
  status text not null default 'pending' check (status in ('pending', 'paid', 'refunded', 'disputed', 'failed')),
  provider text not null,
  provider_payment_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (provider, provider_payment_id)
);

create table public.payouts (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.artists(id),
  month_start date not null check (extract(day from month_start) = 1),
  amount_jpy bigint not null check (amount_jpy >= 1000),
  available_at timestamptz not null,
  paid_at timestamptz,
  status text not null default 'pending' check (status in ('pending', 'held', 'paid', 'failed')),
  provider_reference text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((status = 'paid') = (paid_at is not null)),
  check (paid_at is null or paid_at >= available_at)
);

create table public.monthly_financial_reports (
  month_start date primary key check (extract(day from month_start) = 1),
  sales_jpy bigint not null check (sales_jpy >= 0),
  distributed_jpy bigint not null check (distributed_jpy >= 0),
  operating_income_jpy bigint not null check (operating_income_jpy >= 0),
  operating_expenses_jpy bigint not null check (operating_expenses_jpy >= 0),
  costs_by_category jsonb not null default '{}' check (jsonb_typeof(costs_by_category) = 'object'),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index artist_members_user_idx on public.artist_members(user_id, artist_id) where deleted_at is null;
create index tracks_artist_idx on public.tracks(artist_id);
create index rights_declarations_track_idx on public.rights_declarations(track_id);
create unique index recommendations_pair_idx on public.recommendations(source_artist_id, target_artist_id) where deleted_at is null;
create index recommendations_target_idx on public.recommendations(target_artist_id, created_at desc);
create unique index artist_relations_pair_idx on public.artist_relations(source_artist_id, target_artist_id, kind) where deleted_at is null;
create index artist_relations_target_idx on public.artist_relations(target_artist_id);
create index scene_artists_artist_idx on public.scene_artists(artist_id);
create index events_owner_idx on public.events(owner_artist_id, starts_at);
create index event_artists_artist_idx on public.event_artists(artist_id);
create index profile_follows_followed_idx on public.profile_follows(followed_id, follower_id) where deleted_at is null;
create index posts_artist_idx on public.posts(artist_id, created_at desc);
create index play_logs_listener_idx on public.play_logs(listener_id, started_at desc);
create index play_logs_valid_month_idx on public.play_logs(started_at, track_id) where deleted_at is null and validity = 'valid';
create unique index distribution_runs_final_idx on public.distribution_runs(month_start, unit) where deleted_at is null and status = 'finalized';
create unique index distribution_lines_destination_idx on public.distribution_lines(run_id, listener_id, destination, artist_id, held_track_id)
  nulls not distinct where deleted_at is null;
create index distribution_lines_listener_idx on public.distribution_lines(listener_id, run_id);
create index artist_distribution_totals_artist_idx on public.artist_distribution_totals(artist_id, run_id);
create index dm_participants_user_idx on public.dm_participants(user_id, thread_id) where deleted_at is null;
create index dm_requests_thread_idx on public.dm_requests(thread_id, status) where deleted_at is null;
create index dm_messages_thread_idx on public.dm_messages(thread_id, created_at);
create index dm_attachments_message_idx on public.dm_attachments(message_id) where deleted_at is null;
create index blocks_blocked_idx on public.blocks(blocked_id, blocker_id) where deleted_at is null;
create index reports_queue_idx on public.reports(involves_minor desc, created_at) where deleted_at is null and status <> 'closed';
create index memberships_user_idx on public.artist_memberships(user_id, artist_id);
create index support_payments_listener_idx on public.support_payments(listener_id, created_at);
create index payouts_artist_idx on public.payouts(artist_id, month_start);

create function reson_private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end
$$;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'artists', 'artist_members', 'tracks', 'guardian_consents', 'rights_declarations',
    'recommendations', 'artist_relations', 'scenes', 'scene_artists', 'events', 'event_artists',
    'follows', 'profile_follows', 'posts', 'play_logs', 'distribution_rules', 'distribution_runs', 'distribution_lines',
    'artist_distribution_totals', 'dm_threads', 'dm_participants', 'dm_requests', 'dm_messages', 'dm_attachments',
    'blocks', 'reports', 'membership_plans', 'artist_memberships', 'support_payments', 'payouts',
    'monthly_financial_reports'
  ]
  loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated', table_name);
    execute format('grant select, insert, update, delete on table public.%I to service_role', table_name);
    execute format('create trigger touch_updated_at before update on public.%I for each row execute function reson_private.touch_updated_at()', table_name);
  end loop;
end
$$;

revoke all on function reson_private.touch_updated_at() from public, anon, authenticated;

-- These predicates only evaluate the current session and do not return protected rows.
create function reson_private.is_member(target_artist uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.artist_members m
    join public.profiles p on p.id = m.user_id
    where m.artist_id = target_artist and m.user_id = (select auth.uid())
      and m.deleted_at is null and p.deleted_at is null
  )
$$;

create function reson_private.can_see_dm(target_thread uuid, include_invited boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.dm_participants own
    join public.profiles p on p.id = own.user_id
    join public.dm_threads t on t.id = own.thread_id
    where own.thread_id = target_thread and own.user_id = (select auth.uid())
      and own.deleted_at is null and p.deleted_at is null and t.deleted_at is null
      and (own.state = 'active' or (include_invited and own.state = 'invited'))
      and not exists (
        select 1 from public.dm_participants peer
        join public.blocks b on b.deleted_at is null and (
          (b.blocker_id = own.user_id and b.blocked_id = peer.user_id)
          or (b.blocked_id = own.user_id and b.blocker_id = peer.user_id)
        )
        where peer.thread_id = own.thread_id and peer.deleted_at is null
          and peer.state in ('invited', 'active')
      )
  )
$$;

create function reson_private.is_final_run(target_run uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.distribution_runs r
    where r.id = target_run and r.status = 'finalized' and r.deleted_at is null
  )
$$;

revoke all on function reson_private.is_member(uuid), reson_private.can_see_dm(uuid, boolean),
  reson_private.is_final_run(uuid) from public, anon, authenticated;
grant execute on function reson_private.is_member(uuid), reson_private.can_see_dm(uuid, boolean),
  reson_private.is_final_run(uuid) to authenticated;

-- Anonymous and signed-in visitors share the public catalog. Private predicates stay separate.
grant select on public.artists, public.recommendations, public.artist_relations, public.scenes,
  public.scene_artists, public.events, public.event_artists, public.posts, public.membership_plans,
  public.monthly_financial_reports to anon, authenticated;
grant select (id, artist_id, title, duration_seconds, is_ai_generated, rights_status,
  is_distributable, published_at, created_at, updated_at, deleted_at) on public.tracks to anon, authenticated;
grant select on public.profiles, public.artist_members, public.rights_declarations, public.follows, public.profile_follows,
  public.play_logs, public.distribution_lines, public.artist_distribution_totals, public.dm_threads,
  public.dm_participants, public.dm_requests, public.dm_messages, public.blocks, public.reports to authenticated;
grant select (id, artist_id, user_id, plan_id, status, created_at, updated_at, deleted_at)
  on public.artist_memberships to authenticated;
grant select (id, listener_id, artist_id, kind, amount_jpy, status, created_at, updated_at, deleted_at)
  on public.support_payments to authenticated;
grant select (id, artist_id, month_start, amount_jpy, available_at, paid_at, status, created_at, updated_at, deleted_at)
  on public.payouts to authenticated;
grant select (id, month_start, rule_version, unit, status, finalized_at, deleted_at)
  on public.distribution_runs to authenticated;

create policy artists_public on public.artists for select to anon, authenticated
  using (is_public and deleted_at is null);
create policy artists_members on public.artists for select to authenticated
  using (deleted_at is null and reson_private.is_member(id));
create policy tracks_public on public.tracks for select to anon, authenticated using (
  rights_status = 'verified' and published_at <= now() and deleted_at is null
  and exists (select 1 from public.artists a where a.id = artist_id and a.is_public and a.deleted_at is null)
);
create policy tracks_members on public.tracks for select to authenticated
  using (deleted_at is null and reson_private.is_member(artist_id));

create policy recommendations_public on public.recommendations for select to anon, authenticated using (
  deleted_at is null and exists (select 1 from public.artists a where a.id = source_artist_id and a.is_public)
  and exists (select 1 from public.artists a where a.id = target_artist_id and a.is_public)
  and (recommended_track_id is null or exists (
    select 1 from public.tracks t where t.id = recommended_track_id
      and t.rights_status = 'verified' and t.published_at <= now() and t.deleted_at is null
  ))
);
create policy artist_relations_public on public.artist_relations for select to anon, authenticated using (
  deleted_at is null and exists (select 1 from public.artists a where a.id = source_artist_id and a.is_public)
  and exists (select 1 from public.artists a where a.id = target_artist_id and a.is_public)
);
create policy scenes_public on public.scenes for select to anon, authenticated
  using (is_public and deleted_at is null);
create policy scene_artists_public on public.scene_artists for select to anon, authenticated using (
  deleted_at is null and exists (select 1 from public.scenes s where s.id = scene_id and s.is_public)
  and exists (select 1 from public.artists a where a.id = artist_id and a.is_public)
);
create policy events_public on public.events for select to anon, authenticated using (
  is_public and deleted_at is null
  and exists (select 1 from public.artists a where a.id = owner_artist_id and a.is_public)
);
create policy events_members on public.events for select to authenticated
  using (deleted_at is null and reson_private.is_member(owner_artist_id));
create policy event_artists_public on public.event_artists for select to anon, authenticated using (
  deleted_at is null and exists (select 1 from public.events e where e.id = event_id and e.is_public)
  and exists (select 1 from public.artists a where a.id = artist_id and a.is_public)
);
create policy posts_public on public.posts for select to anon, authenticated using (
  deleted_at is null and visibility = 'public'
  and exists (select 1 from public.artists a where a.id = artist_id and a.is_public)
);
create policy posts_followers on public.posts for select to authenticated using (
  deleted_at is null and visibility = 'followers'
  and exists (select 1 from public.follows f where f.artist_id = posts.artist_id
    and f.user_id = (select auth.uid()) and f.deleted_at is null)
  and exists (select 1 from public.artists a where a.id = artist_id and a.is_public)
);
create policy posts_members on public.posts for select to authenticated
  using (deleted_at is null and reson_private.is_member(artist_id));
create policy membership_plans_public on public.membership_plans for select to anon, authenticated using (
  is_public and deleted_at is null
  and exists (select 1 from public.artists a where a.id = artist_id and a.is_public)
);
create policy membership_plans_members on public.membership_plans for select to authenticated
  using (deleted_at is null and reson_private.is_member(artist_id));
create policy monthly_financial_reports_public on public.monthly_financial_reports for select to anon, authenticated
  using (deleted_at is null and published_at <= now());

create policy profiles_self on public.profiles for select to authenticated
  using (id = (select auth.uid()) and deleted_at is null);
create policy artist_members_self on public.artist_members for select to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null);
create policy rights_declarations_self on public.rights_declarations for select to authenticated
  using (submitted_by = (select auth.uid()) and deleted_at is null);
create policy follows_self on public.follows for select to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null);
create policy profile_follows_self on public.profile_follows for select to authenticated
  using (follower_id = (select auth.uid()) and deleted_at is null);
create policy play_logs_self on public.play_logs for select to authenticated
  using (listener_id = (select auth.uid()) and deleted_at is null);
create policy distribution_runs_finalized on public.distribution_runs for select to authenticated
  using (status = 'finalized' and deleted_at is null);
create policy distribution_lines_self on public.distribution_lines for select to authenticated using (
  listener_id = (select auth.uid()) and deleted_at is null and reson_private.is_final_run(run_id)
);
create policy artist_distribution_totals_members on public.artist_distribution_totals for select to authenticated using (
  deleted_at is null and reson_private.is_member(artist_id) and reson_private.is_final_run(run_id)
);
create policy dm_threads_participants on public.dm_threads for select to authenticated
  using (deleted_at is null and reson_private.can_see_dm(id, true));
create policy dm_participants_self on public.dm_participants for select to authenticated using (
  user_id = (select auth.uid()) and deleted_at is null and reson_private.can_see_dm(thread_id, true)
);
create policy dm_requests_participants on public.dm_requests for select to authenticated using (
  deleted_at is null and (sender_id = (select auth.uid()) or recipient_id = (select auth.uid()))
  and reson_private.can_see_dm(thread_id, status = 'pending')
);
create policy dm_messages_participants on public.dm_messages for select to authenticated using (
  deleted_at is null and moderated_at is null and reson_private.can_see_dm(thread_id, false)
);
create policy blocks_self on public.blocks for select to authenticated
  using (blocker_id = (select auth.uid()) and deleted_at is null);
create policy reports_self on public.reports for select to authenticated
  using (reporter_id = (select auth.uid()) and deleted_at is null);
create policy artist_memberships_self on public.artist_memberships for select to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null);
create policy support_payments_self on public.support_payments for select to authenticated
  using (listener_id = (select auth.uid()) and deleted_at is null);
create policy payouts_members on public.payouts for select to authenticated
  using (deleted_at is null and reson_private.is_member(artist_id));

commit;
