-- A short bio on the profile. Optional: a person can leave it empty, and an empty one is stored as null. The check only repeats what the app
-- checks (one paragraph, 1 to 160 characters), so a value written by hand that does not fit is refused. It sits in the person's own settings
-- row, which row level security already limits to its owner.
alter table public.user_settings add column if not exists bio text
  check (bio is null or char_length(btrim(bio)) between 1 and 160);
