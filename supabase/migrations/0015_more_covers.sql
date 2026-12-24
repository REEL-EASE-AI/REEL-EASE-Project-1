-- Profile cover: four more gradients.
-- The cover picker now offers eight gradients (dawn, ocean, aurora, sunset, blossom, meadow, midnight, ember) and no solid colours.
-- The database still accepts the old solid ids ('blue', 'graphite', 'forest'), so a profile that saved one keeps working: the app shows the
-- default cover for it. Only the list of accepted ids changes; no row is touched.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.user_settings'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%cover_style%'
  loop
    execute format('alter table public.user_settings drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.user_settings
  add constraint user_settings_cover_style_check
  check (cover_style is null or cover_style in (
    'dawn', 'ocean', 'aurora', 'sunset', 'blossom', 'meadow', 'midnight', 'ember',
    'blue', 'graphite', 'forest'
  ));
