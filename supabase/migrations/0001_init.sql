-- TaskFlow AI schema. Every private table is owned by a user and protected by RLS.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- lists
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- target for the composite foreign key from tasks
  unique (id, user_id)
);
create index lists_user_idx on public.lists (user_id);

-- ---------------------------------------------------------------- tasks
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  text text not null check (char_length(btrim(text)) between 1 and 500),
  is_completed boolean not null default false,
  completed_at timestamptz,
  due_at timestamptz,
  priority text check (priority in ('low', 'medium', 'high')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A task can only point at a list owned by the same user.
  -- Deleting a list deletes its tasks.
  constraint tasks_list_owner_fk
    foreign key (list_id, user_id) references public.lists (id, user_id) on delete cascade
);
create index tasks_user_idx on public.tasks (user_id);
create index tasks_list_idx on public.tasks (list_id);
create index tasks_due_idx on public.tasks (user_id, due_at) where is_completed = false;

-- ------------------------------------------------------- schedule items
create table public.schedule_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  kind text not null default 'appointment' check (kind in ('appointment', 'block')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  task_id uuid references public.tasks (id) on delete set null,
  source text not null default 'user' check (source in ('user', 'ai')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index schedule_user_idx on public.schedule_items (user_id, starts_at);

-- ------------------------------------------------------------ reminders
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  task_id uuid references public.tasks (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 200),
  remind_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'cancelled')),
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index reminders_user_idx on public.reminders (user_id, remind_at);

-- ------------------------------------------------------------- settings
create table public.user_settings (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  display_name text check (display_name is null or char_length(display_name) <= 80),
  browser_notifications boolean not null default false,
  day_start time not null default '09:00',
  day_end time not null default '17:00',
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------- AI proposals and log
-- The assistant never writes task data directly. It records a proposal here;
-- the user approves it; the `apply` function then performs it under the
-- user's own session (so RLS still applies) and marks it applied.
create table public.ai_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null check (kind in (
    'create_tasks', 'update_task', 'complete_task', 'reopen_task',
    'delete_task', 'create_reminder', 'accept_plan'
  )),
  summary text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'proposed' check (status in ('proposed', 'applied', 'rejected', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index ai_actions_user_idx on public.ai_actions (user_id, created_at desc);

-- -------------------------------------------------------------- triggers
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger lists_touch before update on public.lists
  for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.user_settings
  for each row execute function public.touch_updated_at();

create or replace function public.set_completed_at() returns trigger
language plpgsql as $$
begin
  if new.is_completed and (tg_op = 'INSERT' or not old.is_completed) then
    new.completed_at = now();
  elsif not new.is_completed then
    new.completed_at = null;
  end if;
  return new;
end $$;

create trigger tasks_completed_at before insert or update on public.tasks
  for each row execute function public.set_completed_at();

-- Owner and ownership-sensitive columns can never be reassigned.
create or replace function public.lock_owner() returns trigger
language plpgsql as $$
begin
  if new.user_id is distinct from old.user_id then
    raise exception 'user_id cannot be changed';
  end if;
  return new;
end $$;

create trigger lists_lock_owner before update on public.lists
  for each row execute function public.lock_owner();
create trigger tasks_lock_owner before update on public.tasks
  for each row execute function public.lock_owner();

-- ------------------------------------------------------------------ RLS
alter table public.lists enable row level security;
alter table public.tasks enable row level security;
alter table public.schedule_items enable row level security;
alter table public.reminders enable row level security;
alter table public.user_settings enable row level security;
alter table public.ai_actions enable row level security;

do $$
declare t text;
begin
  foreach t in array array['lists', 'tasks', 'schedule_items', 'reminders', 'user_settings', 'ai_actions']
  loop
    execute format('create policy %I on public.%I for select to authenticated using (user_id = auth.uid())', t || '_select_own', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (user_id = auth.uid())', t || '_insert_own', t);
    execute format('create policy %I on public.%I for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t || '_update_own', t);
    execute format('create policy %I on public.%I for delete to authenticated using (user_id = auth.uid())', t || '_delete_own', t);
  end loop;
end $$;

-- Signed-out visitors get nothing.
revoke all on public.lists, public.tasks, public.schedule_items, public.reminders,
  public.user_settings, public.ai_actions from anon;

-- Open-task counts are derived, never stored.
create or replace view public.list_open_counts
with (security_invoker = true) as
select l.id as list_id, count(t.id) filter (where t.is_completed = false) as open_count
from public.lists l
left join public.tasks t on t.list_id = l.id and t.user_id = l.user_id
group by l.id;

grant select on public.list_open_counts to authenticated;
