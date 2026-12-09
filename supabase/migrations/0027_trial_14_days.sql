-- 0027_trial_14_days.sql — free trial is 14 days (client decision, 7 Dec 2026). 0024 stays untouched.
create or replace function grant_signup_trial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.subscriptions (user_id, status, current_period_end)
  values (new.id, 'trialing', now() + interval '14 days')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- Existing trials: end = signup + 14 days. Only ever extends; never touches active/past_due/canceled rows.
update public.subscriptions s
   set current_period_end = u.created_at + interval '14 days'
  from auth.users u
 where s.user_id = u.id
   and s.status = 'trialing'
   and (s.current_period_end is null or s.current_period_end < u.created_at + interval '14 days');
