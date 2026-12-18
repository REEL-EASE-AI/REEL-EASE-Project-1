-- Taskflo AI (ORA) now makes a change as soon as it is asked, and the person has 30 seconds to undo it. An undone change is kept in the
-- activity log as such, so the log never says "saved" for something that was taken back. The list of allowed statuses is a check on the
-- table, so it is widened here.
alter table public.ai_actions drop constraint if exists ai_actions_status_check;
alter table public.ai_actions add constraint ai_actions_status_check check (status in ('proposed', 'applied', 'rejected', 'failed', 'undone'));
