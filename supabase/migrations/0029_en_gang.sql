-- Endre eller avlyse én gang i en fast avtale, eller alle gangene fra en dag. Kan kjøres flere ganger.
--
-- Serien er fortsatt én rad. Dagene under er norske datoer, den dagen gangen skulle begynt:
--   slutter    siste dag serien går. Tom betyr at den går til noen stopper den.
--   unntak     dager som er tatt ut, enten avlyst eller endret.
--   serie_id   på en egen avtale som står i stedet for én gang, sammen med serie_dag.
alter table public.events add column if not exists slutter date;
alter table public.events add column if not exists unntak date[] not null default '{}';
alter table public.events add column if not exists serie_id uuid references public.events (id) on delete cascade;
alter table public.events add column if not exists serie_dag date;
alter table public.events drop constraint if exists events_serie_gang;
alter table public.events add constraint events_serie_gang unique (serie_id, serie_dag) deferrable;   -- sjekkes når hele setningen er ferdig, så flere kan flyttes samtidig

-- Dagen en avlyst eller endret gang får når serien flyttes fra p_fra til p_til.
-- En avlyst tirsdag blir en avlyst søndag i den samme uka, også når serien begynner flere uker senere.
create or replace function public.serie_ny_dag(p_regel text, p_fra date, p_til date, p_dag date)
returns date language sql immutable set search_path = '' as $$
  select case p_regel
    when 'weekly' then p_dag + ukedag
    when 'biweekly' then p_dag + ukedag + 7 * abs(((p_til - p_fra - ukedag) / 7) % 2)
    when 'monthly' then p_dag + (extract(day from p_til) - extract(day from p_fra))::integer
    when 'yearly' then make_date(extract(year from p_dag)::integer, extract(month from p_til)::integer, 1) + extract(day from p_til)::integer - 1
    else p_dag end
  from (select (extract(isodow from p_til) - extract(isodow from p_fra))::integer as ukedag) u;
$$;

-- ---------- Lagre, nå også med siste dag ----------
drop function if exists public.lagre_avtale(uuid, text, timestamptz, timestamptz, boolean, text, text, uuid[], uuid);
create or replace function public.lagre_avtale(
  p_household_id uuid, p_title text, p_start timestamptz, p_end timestamptz, p_all_day boolean,
  p_location text, p_recurrence text, p_members uuid[], p_id uuid default null, p_slutter date default null
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid; v_folk uuid[] := coalesce(p_members, '{}'); v_slutter date := case when p_recurrence <> 'none' then p_slutter end;
  v_dag date := (p_start at time zone 'Europe/Oslo')::date; v_regel text; v_foer date;
begin
  if exists (select 1 from unnest(v_folk) f where not exists (select 1 from public.members m where m.id = f and m.household_id = p_household_id)) then
    raise exception 'En av personene er ikke med i familien';
  end if;
  if v_slutter < v_dag then raise exception 'Siste dag er før den første'; end if;
  if p_id is null then
    insert into public.events (household_id, title, start_at, end_at, all_day, location, recurrence, slutter)
      values (p_household_id, p_title, p_start, p_end, p_all_day, p_location, p_recurrence, v_slutter) returning id into v_id;
  else
    select recurrence, (start_at at time zone 'Europe/Oslo')::date into v_regel, v_foer
      from public.events where id = p_id and household_id = p_household_id for update;
    update public.events set title = p_title, start_at = p_start, end_at = p_end, all_day = p_all_day, location = p_location, recurrence = p_recurrence,
        slutter = v_slutter, unntak = case when p_recurrence = 'none' then '{}' else array(select public.serie_ny_dag(v_regel, v_foer, v_dag, d) from unnest(unntak) d) end
      where id = p_id and household_id = p_household_id and import_id is null returning id into v_id;
    if v_id is null then raise exception 'Fant ikke avtalen'; end if;
    -- Endrede ganger følger serien, og blir borte når serien tar slutt før dem eller ikke gjentas mer.
    update public.events set serie_dag = public.serie_ny_dag(v_regel, v_foer, v_dag, serie_dag) where serie_id = p_id and v_foer <> v_dag;
    delete from public.events where serie_id = p_id and (p_recurrence = 'none' or serie_dag > v_slutter);
    delete from public.event_members where event_id = v_id and member_id <> all (v_folk);
  end if;
  insert into public.event_members (event_id, member_id) select v_id, f from unnest(v_folk) f on conflict do nothing;
  return v_id;
end; $$;

-- ---------- Endre én gang, eller alle fra og med en dag ----------
create or replace function public.endre_gang(
  p_id uuid, p_dag date, p_resten boolean, p_title text, p_start timestamptz, p_end timestamptz, p_all_day boolean,
  p_location text, p_members uuid[], p_recurrence text default 'none', p_slutter date default null
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare s public.events; v_ny uuid; v_dag date := (p_start at time zone 'Europe/Oslo')::date;
begin
  select * into s from public.events where id = p_id and recurrence <> 'none' and import_id is null for update;
  if s.id is null then raise exception 'Fant ikke avtalen'; end if;
  -- To i familien kan ha den samme gangen oppe. Da gjelder det den første lagret.
  if p_dag = any (s.unntak) or p_dag > s.slutter then raise exception 'Denne gangen er alt endret'; end if;

  if not p_resten then
    update public.events set unntak = array_append(unntak, p_dag) where id = p_id;
    v_ny := public.lagre_avtale(s.household_id, p_title, p_start, p_end, p_all_day, p_location, 'none', p_members);
    update public.events set serie_id = p_id, serie_dag = p_dag where id = v_ny;
    return v_ny;
  end if;

  if p_dag <= (s.start_at at time zone 'Europe/Oslo')::date then   -- fra første gang er det samme som alle
    return public.lagre_avtale(s.household_id, p_title, p_start, p_end, p_all_day, p_location, p_recurrence, p_members, p_id, p_slutter);
  end if;
  v_ny := public.lagre_avtale(s.household_id, p_title, p_start, p_end, p_all_day, p_location, p_recurrence, p_members, null, p_slutter);
  if p_recurrence <> 'none' then   -- det som alt er avlyst eller endret framover, følger med til den nye serien
    update public.events set unntak = array(select public.serie_ny_dag(s.recurrence, p_dag, v_dag, d) from unnest(s.unntak) d where d >= p_dag) where id = v_ny;
    update public.events set serie_id = v_ny, serie_dag = public.serie_ny_dag(s.recurrence, p_dag, v_dag, serie_dag) where serie_id = p_id and serie_dag >= p_dag;
    delete from public.events where serie_id = v_ny and serie_dag > p_slutter;
  end if;
  delete from public.events where serie_id = p_id and serie_dag >= p_dag;
  update public.events set slutter = p_dag - 1, unntak = array(select d from unnest(s.unntak) d where d < p_dag) where id = p_id;
  return v_ny;
end; $$;

-- ---------- Avlyse én gang, eller alle fra og med en dag ----------
create or replace function public.avlys_gang(p_id uuid, p_dag date, p_resten boolean)
returns void language plpgsql security invoker set search_path = '' as $$
declare s public.events;
begin
  select * into s from public.events where id = p_id and recurrence <> 'none' and import_id is null for update;
  if s.id is null then raise exception 'Fant ikke avtalen'; end if;
  if not p_resten then
    if p_dag <> all (s.unntak) then update public.events set unntak = array_append(unntak, p_dag) where id = p_id; end if;
  elsif p_dag <= (s.start_at at time zone 'Europe/Oslo')::date then
    delete from public.events where id = p_id;
  else
    delete from public.events where serie_id = p_id and serie_dag >= p_dag;
    update public.events set slutter = least(s.slutter, p_dag - 1), unntak = array(select d from unnest(s.unntak) d where d < p_dag) where id = p_id;
  end if;
end; $$;

-- ---------- Sette opp igjen en avlyst gang ----------
create or replace function public.angre_avlysning(p_id uuid, p_dag date)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.events set unntak = array_remove(unntak, p_dag)
    where id = p_id and not exists (select 1 from public.events e where e.serie_id = p_id and e.serie_dag = p_dag);
  if not found then raise exception 'Fant ikke den avlyste gangen'; end if;
end; $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.lagre_avtale(uuid, text, timestamptz, timestamptz, boolean, text, text, uuid[], uuid, date)',
    'public.endre_gang(uuid, date, boolean, text, timestamptz, timestamptz, boolean, text, uuid[], text, date)',
    'public.avlys_gang(uuid, date, boolean)', 'public.angre_avlysning(uuid, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- ---------- Kalenderen på telefonen skal også vite hva som er avlyst ----------
drop function if exists public.get_feed_events(text);
create or replace function public.get_feed_events(p_token text)
returns table (event_id uuid, title text, location text, notes text, start_at timestamptz, end_at timestamptz, all_day boolean, recurrence text, slutter date, unntak date[])
language plpgsql security definer set search_path = '' as $$
declare v_hid uuid;
begin
  select household_id into v_hid from public.calendar_feeds where token = p_token and revoked_at is null;
  if v_hid is null then return; end if;
  return query
    select e.id, e.title, e.location, e.notes, e.start_at, e.end_at, e.all_day, e.recurrence, e.slutter, e.unntak
    from public.events e where e.household_id = v_hid order by e.start_at;
end; $$;
-- Telefonens kalender er ikke innlogget, og bruker den hemmelige lenken som nøkkel.
grant execute on function public.get_feed_events(text) to anon, authenticated;
