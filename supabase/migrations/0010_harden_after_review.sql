-- Tightening found by the Supabase security and performance advisors and by reading the live permissions after 0001 to 0009 were applied.
-- Nothing here changes what a signed-in person can do with their own data.

-- The three trigger functions pin their search path, so a schema a caller creates cannot shadow what they use.
alter function public.touch_updated_at() set search_path = '';
alter function public.set_completed_at() set search_path = '';
alter function public.lock_owner() set search_path = '';

-- The row-level rules asked "who is signed in?" again for every row. Wrapping it in a select makes the database ask once per query.
-- The rule itself is unchanged: a person sees and changes only their own rows.
do $$
declare t text;
begin
  foreach t in array array['lists', 'tasks', 'schedule_items', 'reminders', 'user_settings', 'ai_actions']
  loop
    execute format('alter policy %I on public.%I using (user_id = (select auth.uid()))', t || '_select_own', t);
    execute format('alter policy %I on public.%I with check (user_id = (select auth.uid()))', t || '_insert_own', t);
    execute format('alter policy %I on public.%I using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_update_own', t);
    execute format('alter policy %I on public.%I using (user_id = (select auth.uid()))', t || '_delete_own', t);
  end loop;
end $$;
alter policy feedback_insert_own on public.feedback with check (user_id = (select auth.uid()));

-- The open-count view is for signed-in people to read, nothing else. It never leaked (it reads through the protected tables), but a
-- signed-out visitor had every right on it by default.
revoke all on public.list_open_counts from anon;
revoke insert, update, delete, truncate, references, trigger on public.list_open_counts from authenticated;

-- A signed-in person needs to read and write their rows, not to empty a table or attach triggers or references to it.
revoke truncate, references, trigger on public.lists, public.tasks, public.schedule_items, public.reminders, public.user_settings, public.ai_actions from authenticated;

-- Supabase's own helper that switches row-level security on for new tables is for the database to run, not to be offered over the API.
-- It exists only on hosted projects, so this is skipped where it does not.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
