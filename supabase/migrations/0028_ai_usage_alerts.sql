-- 0028_ai_usage_alerts.sql — per-call AI usage (cap + cost reporting) and outage-alert de-duplication.
-- Both tables are written ONLY by edge functions (service role). No client policy on purpose.
create table if not exists ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  function_name text not null,
  model text,
  input_tokens int,
  output_tokens int,
  cache_read_tokens int,
  cache_creation_tokens int,
  day date not null,
  created_at timestamptz not null default now()
);
create index if not exists ai_usage_user_day_idx on ai_usage (user_id, day);
alter table ai_usage enable row level security;
revoke all on ai_usage from anon, authenticated;

create table if not exists ai_alerts (
  kind text primary key,
  last_sent_at timestamptz not null default 'epoch'
);
insert into ai_alerts (kind) values ('credit'), ('auth'), ('model') on conflict do nothing;
alter table ai_alerts enable row level security;
revoke all on ai_alerts from anon, authenticated;
