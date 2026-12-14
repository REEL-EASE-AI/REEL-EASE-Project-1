-- Profile picture.
-- The app shrinks the chosen picture to a 256 x 256 JPEG in the browser and stores it as a data URL in
-- the user's own settings row. Row level security on user_settings already limits it to its owner.
-- Only a JPEG data URL of a sensible size is accepted, so the column cannot be used to store anything else.
alter table public.user_settings
  add column if not exists avatar_url text
  check (
    avatar_url is null
    or (avatar_url like 'data:image/jpeg;base64,%' and char_length(avatar_url) <= 200000)
  );
