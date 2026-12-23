-- Where an event takes place. Optional: a person can leave it empty, and an empty one is stored as null.
alter table public.schedule_items add column if not exists venue text
  check (venue is null or char_length(btrim(venue)) between 1 and 200);
