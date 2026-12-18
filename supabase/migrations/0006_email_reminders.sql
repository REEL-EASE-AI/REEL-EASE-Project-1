-- Email reminders. A reminder that has been emailed is marked here, separately from \`status\`, which the browser's own notification
-- uses: someone who has both turned on gets both, and neither stops the other.
--
-- The marking is also what stops an email being sent twice. The function that sends them claims a reminder by setting this column
-- where it is still empty, in one statement the database makes atomic, and only the caller that got the row sends the email.
alter table public.reminders add column if not exists emailed_at timestamptz;
