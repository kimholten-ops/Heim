-- «Lag en lenke» under Familie feilet: funksjonen har tom search_path (riktig, av hensyn til sikkerheten),
-- men kalte gen_random_bytes uten skjema, og den ligger i en utvidelse. gen_random_uuid er innebygd i Postgres.
-- To uuid-er gir 244 tilfeldige bit, så lenken kan fortsatt ikke gjettes.
create or replace function public.create_calendar_feed(p_label text default 'Heim-kalender'::text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid   uuid := (select auth.uid());
  v_hid   uuid;
  v_token text;
begin
  if v_uid is null then raise exception 'Ikke innlogget'; end if;
  select active_household_id into v_hid from public.profiles where id = v_uid;
  if v_hid is null or not public.is_full_member(v_hid) then raise exception 'Ingen aktiv husholdning'; end if;

  v_token := replace(pg_catalog.gen_random_uuid()::text || pg_catalog.gen_random_uuid()::text, '-', '');
  insert into public.calendar_feeds (household_id, label, created_by, token) values (v_hid, p_label, v_uid, v_token);
  return v_token;
end;
$function$;
