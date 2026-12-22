-- Reminders as notifications on a computer or phone, with Taskflo closed (web push).
--
-- A browser that agrees to be told things hands the page an address (an "endpoint") and two keys. They are kept here, one row per
-- browser, so the function that sends reminders can reach it. A subscription is private to the person it belongs to: they can see and
-- remove their own, and nobody can write one directly. Saving goes through `save_push_subscription`, which stamps the caller as the owner
-- (a browser that was last used by somebody else is handed over to whoever is signed in on it now) and keeps at most ten per person.
--
-- `reminders.pushed_at` is to the push what `emailed_at` is to the email: set by the sending function, in one statement the database
-- makes atomic, so a reminder is pushed once however many runs overlap.

alter table public.reminders add column if not exists pushed_at timestamptz;

-- The function that sends reminders looks for what is due and not yet sent by one channel or the other, every minute.
create index if not exists reminders_unsent_idx on public.reminders (remind_at)
  where status in ('pending', 'sent') and (emailed_at is null or pushed_at is null);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  endpoint text not null unique check (char_length(endpoint) between 20 and 2000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy push_subscriptions_select_own on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_subscriptions_delete_own on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));

-- Signed-out visitors get nothing, and nobody writes a row directly (see the function below).
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := (select auth.uid());
begin
  if me is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (me, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  -- At most ten browsers per person: the oldest are let go.
  delete from public.push_subscriptions
  where user_id = me
    and id not in (select id from public.push_subscriptions where user_id = me order by created_at desc, id limit 10);
end;
$$;

revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text) to authenticated;
