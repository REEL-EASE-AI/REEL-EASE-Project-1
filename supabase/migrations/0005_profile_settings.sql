-- Profile settings: a username, a phone number and a few preferences, kept in the person's own settings row (row level security
-- already limits that row to its owner).
--
-- The username is unique whatever its case. The checks here only repeat what the app checks, so a value written by hand that does
-- not fit is refused. The phone number is kept as typed and is never verified or used to send anything.
alter table public.user_settings
  add column if not exists username text,
  add column if not exists phone text,
  add column if not exists preferences jsonb;

alter table public.user_settings
  add constraint user_settings_username_format check (username is null or username ~ '^[a-z0-9_]{3,20}$'),
  add constraint user_settings_phone_format check (phone is null or phone ~ '^[0-9+() .-]{5,30}$'),
  add constraint user_settings_preferences_object check (
    preferences is null
    or (jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) <= 2000)
  );

create unique index if not exists user_settings_username_key on public.user_settings (lower(username)) where username is not null;
