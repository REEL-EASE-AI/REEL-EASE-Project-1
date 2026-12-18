-- Taskflo AI (ORA) can now propose more of what the app can do: lists, appointments, reminders and the person's own settings.
-- Each is still only a proposal until the person approves it. The list of allowed kinds is a check on the table, so it is widened here.
alter table public.ai_actions drop constraint if exists ai_actions_kind_check;
alter table public.ai_actions add constraint ai_actions_kind_check check (kind in (
  'create_tasks', 'update_task', 'complete_task', 'reopen_task', 'delete_task', 'create_reminder', 'accept_plan',
  'create_list', 'rename_list', 'delete_list', 'create_event', 'delete_event', 'delete_reminder', 'update_settings'
));
