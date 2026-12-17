-- ORA's settings that follow the account: permission level and per-action rules, language, reply style and length,
-- retention choices and the pause switch. Kept as one small JSON object in the user's own settings row, which row level
-- security already limits to its owner.
--
-- The ai-assistant function reads this object from the database (never from the request) to decide whether a change may be
-- applied, so neither the model nor the browser can widen what is allowed. The function validates every field when it reads
-- it, so a value written by hand that does not fit is ignored and the default is used. The database only checks that it is an
-- object of sensible size.
alter table public.user_settings
  add column if not exists ora_settings jsonb
  check (
    ora_settings is null
    or (jsonb_typeof(ora_settings) = 'object' and pg_column_size(ora_settings) <= 20000)
  );
