-- Check-ins: the days a person opened Taskflo, and how many times, for the Activity map on their profile.
--
-- One row for each person and each day. A person can read their own rows and cannot write to the table at all: a visit is added by calling
-- check_in(day), which adds one to that day and does nothing else. The day is the person's own calendar day (their time zone decides where
-- a day begins), so it may be a day either side of the server's date, and nothing further out is accepted. The count stops at 1000. The rows
-- belong to the account, so deleting the account deletes them too.
create table public.check_ins (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  visits integer not null default 1 check (visits between 1 and 1000),
  primary key (user_id, day)
);

alter table public.check_ins enable row level security;
create policy check_ins_select_own on public.check_ins for select to authenticated using (user_id = auth.uid());

revoke all on public.check_ins from anon, authenticated;
grant select on public.check_ins to authenticated;

create or replace function public.check_in(p_day date) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_day is null or p_day < current_date - 1 or p_day > current_date + 1 then
    raise exception 'that day is not today' using errcode = '22023';
  end if;
  insert into public.check_ins as c (user_id, day)
  values (auth.uid(), p_day)
  on conflict (user_id, day) do update set visits = least(c.visits + 1, 1000);
end;
$$;

revoke all on function public.check_in(date) from public, anon;
grant execute on function public.check_in(date) to authenticated;
