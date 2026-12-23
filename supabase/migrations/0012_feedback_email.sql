-- Feedback is also emailed to the team (the send-reminders function does it, from the same every-minute schedule).
--
-- `emailed_at` marks a message that has been claimed for sending, so each one goes out once. It is the server's mark: a person can still add
-- only the message and the page (the column grant below), so nobody can send feedback that is skipped, or look at one that was sent.
alter table public.feedback add column emailed_at timestamptz;

-- The few that are waiting are all the function ever asks for.
create index feedback_unsent_idx on public.feedback (created_at) where emailed_at is null;

revoke insert on public.feedback from authenticated;
grant insert (message, page) on public.feedback to authenticated;
