-- Retter feil som ble funnet i gjennomgangen 1.1.2027. Kan kjøres flere ganger.

-- ---------- «Annenhver uke» ble avvist av databasen ----------
alter table public.events drop constraint if exists events_recurrence_check;
alter table public.events add constraint events_recurrence_check
  check (recurrence in ('none', 'daily', 'weekly', 'biweekly', 'monthly', 'yearly'));

-- ---------- Kalendere med lenke kunne ikke lagres ----------
-- Indeksen gjaldt bare rader med import_id, og da kan ikke «on conflict (import_id, external_uid)» bruke den.
-- Egne avtaler har ingen import_id, og tomme verdier regnes alltid som ulike.
drop index if exists public.events_import_external_uid;
create unique index events_import_external_uid on public.events (import_id, external_uid);
-- Når lenken sist ble prøvd, også når det gikk galt. Tidsplanen bruker den til å ta kalenderne på omgang.
alter table public.calendar_imports add column if not exists provd_at timestamptz;

-- ---------- Avtalen og hvem den gjelder, lagres samlet ----------
-- Før ble de lagret hver for seg. Gikk bare den første bra, gjaldt avtalen plutselig hele familien.
-- Kjører med rettighetene til den som er logget inn, så de vanlige tilgangsreglene gjelder.
create or replace function public.lagre_avtale(
  p_household_id uuid, p_title text, p_start timestamptz, p_end timestamptz, p_all_day boolean,
  p_location text, p_recurrence text, p_members uuid[], p_id uuid default null
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_id uuid; v_folk uuid[] := coalesce(p_members, '{}');
begin
  if exists (select 1 from unnest(v_folk) f where not exists (select 1 from public.members m where m.id = f and m.household_id = p_household_id)) then
    raise exception 'En av personene er ikke med i familien';
  end if;
  if p_id is null then
    insert into public.events (household_id, title, start_at, end_at, all_day, location, recurrence)
      values (p_household_id, p_title, p_start, p_end, p_all_day, p_location, p_recurrence) returning id into v_id;
  else
    update public.events set title = p_title, start_at = p_start, end_at = p_end, all_day = p_all_day, location = p_location, recurrence = p_recurrence
      where id = p_id and household_id = p_household_id and import_id is null returning id into v_id;
    if v_id is null then raise exception 'Fant ikke avtalen'; end if;
    delete from public.event_members where event_id = v_id and member_id <> all (v_folk);
  end if;
  insert into public.event_members (event_id, member_id) select v_id, f from unnest(v_folk) f on conflict do nothing;
  return v_id;
end; $$;
revoke all on function public.lagre_avtale(uuid, text, timestamptz, timestamptz, boolean, text, text, uuid[], uuid) from public, anon;
grant execute on function public.lagre_avtale(uuid, text, timestamptz, timestamptz, boolean, text, text, uuid[], uuid) to authenticated;

-- ---------- Åpne skjermer får vite at noe er endret ----------
-- Én rad per familie. Appen lytter på den og henter på nytt. Selve innholdet sendes aldri denne veien.
create table if not exists public.endringer (
  household_id uuid primary key references public.households (id) on delete cascade,
  at timestamptz not null default now(),
  tx bigint not null default 0
);
alter table public.endringer enable row level security;
drop policy if exists "Familien ser når noe er endret" on public.endringer;
create policy "Familien ser når noe er endret" on public.endringer for select using (household_id in (select public.my_household_ids()));

create or replace function public.meld_endring() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_rad jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end); v_hus uuid;
begin
  if tg_table_name = 'event_members' then
    select household_id into v_hus from public.events where id = (v_rad ->> 'event_id')::uuid;
  else
    v_hus := (v_rad ->> 'household_id')::uuid;
  end if;
  -- Slettes hele familien, er det ingen å si fra til.
  if not exists (select 1 from public.households where id = v_hus) then return null; end if;
  -- Én melding per lagring, også når en kalender med hundrevis av avtaler hentes inn.
  insert into public.endringer as e (household_id, at, tx) values (v_hus, clock_timestamp(), txid_current())
    on conflict (household_id) do update set at = excluded.at, tx = excluded.tx where e.tx <> excluded.tx;
  return null;
end; $$;
revoke all on function public.meld_endring() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['events', 'event_members', 'meals', 'todos'] loop
    execute format('drop trigger if exists meld_endring on public.%I', t);
    execute format('create trigger meld_endring after insert or update or delete on public.%I for each row execute function public.meld_endring()', t);
  end loop;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'endringer') then
    alter publication supabase_realtime add table public.endringer;
  end if;
end $$;

-- ---------- Gjester ----------
-- En gjest kunne lese ubrukte invitasjonskoder og kalenderlenker, og dermed beholde tilgangen etter å ha blitt fjernet.
drop policy if exists "Medlemmer ser invitasjoner" on public.household_invites;
drop policy if exists "Fullverdige medlemmer ser invitasjoner" on public.household_invites;
create policy "Fullverdige medlemmer ser invitasjoner" on public.household_invites
  for select using (household_id in (select public.my_full_access_household_ids()));

do $$
declare p record;
begin
  for p in select policyname, tablename from pg_policies where schemaname = 'public' and tablename in ('calendar_feeds', 'calendar_imports') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;
create policy "Fullverdige medlemmer styrer kalenderlenker" on public.calendar_feeds
  for all using (household_id in (select public.my_full_access_household_ids())) with check (household_id in (select public.my_full_access_household_ids()));
create policy "Fullverdige medlemmer styrer hentede kalendere" on public.calendar_imports
  for all using (household_id in (select public.my_full_access_household_ids())) with check (household_id in (select public.my_full_access_household_ids()));

-- ---------- Tidsplanen skal også hente kalendere når ingen har slått på varsler ----------
create or replace function public.send_varsler(p_adresse text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where created_at < now() - interval '30 days';
  if not exists (select 1 from public.push_subscriptions) and not exists (select 1 from public.calendar_imports) then return; end if;
  perform net.http_post(
    url := p_adresse || '/api/varsler/send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || public.heim_hemmelighet('heim_utloser', true)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end; $$;
