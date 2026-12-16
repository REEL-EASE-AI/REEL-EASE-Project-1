-- Your Twin: the name and picture the user gives their assistant.
-- The name is plain text up to 40 characters. The picture is the same small JPEG data URL as the profile
-- picture. Row level security on user_settings already limits both to their owner.
alter table public.user_settings
  add column if not exists twin_name text
    check (twin_name is null or char_length(twin_name) between 1 and 40),
  add column if not exists twin_avatar_url text
    check (twin_avatar_url is null or (twin_avatar_url like 'data:image/jpeg;base64,%' and char_length(twin_avatar_url) <= 200000));
