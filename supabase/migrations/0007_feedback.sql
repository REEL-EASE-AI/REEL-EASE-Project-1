-- Feedback and suggestions sent from the Feedback button in the top bar.
--
-- A person can add feedback and nothing else: there is no select, update or delete policy, so what anyone has sent can be read only
-- by the team, from the Supabase dashboard (Table editor, or the SQL editor) and never by another person or by the sender's own
-- browser. It belongs to the account, so deleting the account deletes it too. Only the message and the page it was sent from (the
-- first two parts of the address, never a list or task id) are kept, with the time.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  message text not null check (char_length(btrim(message)) between 1 and 2000),
  page text check (page is null or char_length(page) <= 100),
  created_at timestamptz not null default now()
);

alter table public.feedback enable row level security;
create policy feedback_insert_own on public.feedback for insert to authenticated with check (user_id = auth.uid());

revoke all on public.feedback from anon, authenticated;
grant insert on public.feedback to authenticated;
