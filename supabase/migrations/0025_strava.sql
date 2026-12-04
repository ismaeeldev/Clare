-- 0025_strava.sql — Strava integration: one row per imported activity (idempotent re-sync).
create table if not exists strava_activities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_id bigint not null,
  entry_date date not null,
  name text,
  sport_type text,
  duration_seconds int,
  distance_m numeric,
  created_at timestamptz not null default now(),
  unique (user_id, activity_id)
);
create index if not exists strava_activities_user_date_idx on strava_activities (user_id, entry_date);
alter table strava_activities enable row level security;
create policy "strava_select_own" on strava_activities for select using (auth.uid() = user_id);
-- writes: service role only (strava-sync).

-- Token hardening (0026 part): the browser must never be able to read OAuth tokens.
revoke select on integration_connections from anon, authenticated;
grant select (id, user_id, provider, status, last_synced_at, expires_at, created_at, updated_at) on integration_connections to authenticated;
