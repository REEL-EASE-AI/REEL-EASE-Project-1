-- Profile cover.
-- The user picks one of seven built-in covers. Only the template id is stored, and the database
-- accepts only those ids, so the column cannot hold anything else.
alter table public.user_settings
  add column if not exists cover_style text
  check (cover_style is null or cover_style in ('dawn', 'ocean', 'aurora', 'sunset', 'blue', 'graphite', 'forest'));
