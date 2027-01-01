-- Hele databasen til Heim, for et nytt og tomt Supabase-prosjekt. Laget av scripts/lag-ny-database.mjs, ikke rediger for hånd.
-- Skal ikke kjøres mot en database som er i bruk.
begin;

-- ===== 0001_init.sql =====
-- =====================================================================
-- 0001 – grunnskjema: husholdning, medlemmer, lister, sanntid, RLS
-- =====================================================================
create extension if not exists "pgcrypto";

create table if not exists households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  auth_user_id uuid references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#0d9488',
  role text not null default 'adult' check (role in ('adult','child','guest')),
  can_login boolean default true,
  created_at timestamptz default now()
);

create table if not exists lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  type text not null default 'shopping' check (type in ('shopping','custom')),
  created_at timestamptz default now()
);

create table if not exists list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists(id) on delete cascade,
  text text not null,
  done boolean not null default false,
  assignee_id uuid references members(id) on delete set null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create or replace function current_household_id()
returns uuid language sql security definer stable as $$
  select household_id from members where auth_user_id = auth.uid() limit 1;
$$;

create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
declare hh uuid;
begin
  insert into households (name) values ('Min husholdning') returning id into hh;
  insert into members (household_id, auth_user_id, name, color, role)
    values (hh, new.id, coalesce(new.raw_user_meta_data->>'name','Meg'), '#0d9488', 'adult');
  insert into lists (household_id, name, type) values (hh, 'Handleliste', 'shopping');
  return new;
end; $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

alter table households  enable row level security;
alter table members     enable row level security;
alter table lists       enable row level security;
alter table list_items  enable row level security;

drop policy if exists "egen husholdning - households" on households;
create policy "egen husholdning - households" on households
  for all using (id = current_household_id());

drop policy if exists "egen husholdning - members" on members;
create policy "egen husholdning - members" on members
  for all using (household_id = current_household_id());

drop policy if exists "egen husholdning - lists" on lists;
create policy "egen husholdning - lists" on lists
  for all using (household_id = current_household_id());

drop policy if exists "egen husholdning - list_items" on list_items;
create policy "egen husholdning - list_items" on list_items
  for all using (
    list_id in (select id from lists where household_id = current_household_id())
  );

alter publication supabase_realtime add table list_items;

-- ===== 0002_shared_households.sql =====
-- =====================================================================
-- 0002 – delte husholdninger: invitasjonskode, profiler m/ aktiv
--        husholdning, bli-med / bytt-husholdning / legg-til-barn.
--        Trygg å kjøre på toppen av 0001 (idempotent).
-- =====================================================================

-- Invitasjonskode på hver husholdning
alter table households add column if not exists invite_code text unique;

-- Profil pr. innlogget bruker, med peker til aktiv husholdning.
-- (Lar samme person være medlem i flere husholdninger senere.)
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  active_household_id uuid references households(id) on delete set null,
  created_at timestamptz default now()
);

alter table profiles enable row level security;
drop policy if exists "egen profil" on profiles;
create policy "egen profil" on profiles for all using (id = auth.uid());

-- Husholdningene jeg er medlem i (security definer => ingen RLS-rekursjon)
create or replace function my_household_ids()
returns setof uuid language sql security definer stable as $$
  select household_id from members where auth_user_id = auth.uid();
$$;

-- Aktiv husholdning leses nå fra profilen
create or replace function current_household_id()
returns uuid language sql security definer stable as $$
  select active_household_id from profiles where id = auth.uid();
$$;

create or replace function gen_invite_code()
returns text language sql as $$ select upper(substr(md5(random()::text), 1, 6)); $$;

-- Bredere RLS: se data for alle husholdninger jeg er medlem i
drop policy if exists "egen husholdning - households" on households;
drop policy if exists "mine husholdninger - households" on households;
create policy "mine husholdninger - households" on households
  for all using (id in (select my_household_ids()));

drop policy if exists "egen husholdning - members" on members;
drop policy if exists "mine husholdninger - members" on members;
create policy "mine husholdninger - members" on members
  for all using (household_id in (select my_household_ids()));

drop policy if exists "egen husholdning - lists" on lists;
drop policy if exists "mine husholdninger - lists" on lists;
create policy "mine husholdninger - lists" on lists
  for all using (household_id in (select my_household_ids()));

drop policy if exists "egen husholdning - list_items" on list_items;
drop policy if exists "mine husholdninger - list_items" on list_items;
create policy "mine husholdninger - list_items" on list_items
  for all using (
    list_id in (select id from lists where household_id in (select my_household_ids()))
  );

-- Ny bruker: profil + husholdning m/ kode + medlem + handleliste
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
declare hh uuid; nm text;
begin
  nm := coalesce(new.raw_user_meta_data->>'name','Meg');
  insert into households (name, invite_code) values ('Min husholdning', gen_invite_code()) returning id into hh;
  insert into members (household_id, auth_user_id, name, color, role)
    values (hh, new.id, nm, '#0d9488', 'adult');
  insert into lists (household_id, name, type) values (hh, 'Handleliste', 'shopping');
  insert into profiles (id, display_name, active_household_id) values (new.id, nm, hh)
    on conflict (id) do update set active_household_id = excluded.active_household_id;
  return new;
end; $$;

-- Bli med i en husholdning via kode
create or replace function join_household(p_code text)
returns uuid language plpgsql security definer as $$
declare hh uuid; nm text;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  select id into hh from households where invite_code = upper(trim(p_code));
  if hh is null then raise exception 'Ugyldig invitasjonskode'; end if;
  select coalesce(display_name,'Meg') into nm from profiles where id = auth.uid();
  if not exists (select 1 from members where household_id = hh and auth_user_id = auth.uid()) then
    insert into members (household_id, auth_user_id, name, color, role)
      values (hh, auth.uid(), coalesce(nm,'Meg'), '#f59e0b', 'adult');
  end if;
  update profiles set active_household_id = hh where id = auth.uid();
  return hh;
end; $$;

-- Bytt aktiv husholdning (må være medlem)
create or replace function set_active_household(p_hid uuid)
returns void language plpgsql security definer as $$
begin
  if not exists (select 1 from members where household_id = p_hid and auth_user_id = auth.uid()) then
    raise exception 'Du er ikke medlem av denne husholdningen';
  end if;
  update profiles set active_household_id = p_hid where id = auth.uid();
end; $$;

-- Legg til et barn (uten innlogging) i aktiv husholdning
create or replace function add_child(p_name text, p_color text)
returns uuid language plpgsql security definer as $$
declare hh uuid; mid uuid;
begin
  hh := current_household_id();
  if hh is null then raise exception 'Ingen aktiv husholdning'; end if;
  if not exists (select 1 from members where household_id = hh and auth_user_id = auth.uid()) then
    raise exception 'Ikke medlem';
  end if;
  insert into members (household_id, name, color, role, can_login)
    values (hh, p_name, coalesce(nullif(p_color,''),'#9333ea'), 'child', false)
    returning id into mid;
  return mid;
end; $$;

-- ---------- Etterfylling for data laget med 0001 ----------
update households set invite_code = gen_invite_code() where invite_code is null;

insert into profiles (id, display_name, active_household_id)
  select distinct on (m.auth_user_id) m.auth_user_id, m.name, m.household_id
  from members m
  where m.auth_user_id is not null
  order by m.auth_user_id, m.created_at
  on conflict (id) do nothing;

-- ===== 0003_invites_and_membership.sql =====
-- =====================================================================
-- 0003 – sikrere invitasjoner (token m/ utløp + engangsbruk),
--        samt forlat / opprett husholdning og pen håndtering av "ingen
--        aktiv husholdning". Bygger på 0001 + 0002.
-- =====================================================================

-- Lengre, ikke-gjettbar token (32-tegns alfabet uten forvekslbare tegn)
create or replace function gen_invite_token()
returns text language sql as $$
  select string_agg(
    substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (floor(random()*32)::int)+1, 1), ''
  ) from generate_series(1, 8);
$$;

-- Invitasjoner: én rad pr. utstedt invitasjon, med utløp og engangsbruk.
create table if not exists household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  code text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz,
  created_at timestamptz default now()
);

alter table household_invites enable row level security;
drop policy if exists "mine invitasjoner" on household_invites;
create policy "mine invitasjoner" on household_invites
  for all using (household_id in (select my_household_ids()));

-- Lag en invitasjon for aktiv husholdning, returnerer koden.
create or replace function create_invite(p_ttl_hours int default 168)
returns text language plpgsql security definer as $$
declare hh uuid; t text;
begin
  hh := current_household_id();
  if hh is null then raise exception 'Ingen aktiv husholdning'; end if;
  if not exists (select 1 from members where household_id = hh and auth_user_id = auth.uid()) then
    raise exception 'Ikke medlem';
  end if;
  loop
    t := gen_invite_token();
    exit when not exists (select 1 from household_invites where code = t);
  end loop;
  insert into household_invites (household_id, code, created_by, expires_at)
    values (hh, t, auth.uid(), now() + make_interval(hours => p_ttl_hours));
  return t;
end; $$;

-- Bli med via kode: validerer eksistens, utløp og engangsbruk.
create or replace function join_household(p_code text)
returns uuid language plpgsql security definer as $$
declare inv household_invites%rowtype; nm text;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  select * into inv from household_invites where code = upper(trim(p_code));
  if inv.id is null then raise exception 'Ugyldig invitasjonskode'; end if;
  if inv.used_at is not null then raise exception 'Koden er allerede brukt'; end if;
  if inv.expires_at < now() then raise exception 'Koden er utløpt'; end if;

  select coalesce(display_name,'Meg') into nm from profiles where id = auth.uid();
  if not exists (select 1 from members where household_id = inv.household_id and auth_user_id = auth.uid()) then
    insert into members (household_id, auth_user_id, name, color, role)
      values (inv.household_id, auth.uid(), coalesce(nm,'Meg'), '#f59e0b', 'adult');
  end if;

  update household_invites set used_at = now() where id = inv.id;
  update profiles set active_household_id = inv.household_id where id = auth.uid();
  return inv.household_id;
end; $$;

-- Forlat en husholdning. Setter aktiv til en annen jeg er med i (ev. NULL).
create or replace function leave_household(p_hid uuid)
returns uuid language plpgsql security definer as $$
declare nexth uuid;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  delete from members where household_id = p_hid and auth_user_id = auth.uid();
  select household_id into nexth from members
    where auth_user_id = auth.uid() order by created_at limit 1;
  update profiles set active_household_id = nexth where id = auth.uid();
  return nexth;
end; $$;

-- Opprett en ny husholdning (brukes ved tom tilstand / "ny familie").
create or replace function create_household(p_name text)
returns uuid language plpgsql security definer as $$
declare hh uuid; nm text;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  select coalesce(display_name,'Meg') into nm from profiles where id = auth.uid();
  insert into households (name) values (coalesce(nullif(p_name,''),'Min husholdning')) returning id into hh;
  insert into members (household_id, auth_user_id, name, color, role)
    values (hh, auth.uid(), coalesce(nm,'Meg'), '#0d9488', 'adult');
  insert into lists (household_id, name, type) values (hh, 'Handleliste', 'shopping');
  update profiles set active_household_id = hh where id = auth.uid();
  return hh;
end; $$;

-- ===== 0004_sync_remote_schema.sql =====
-- =====================================================================
-- 0004 – synkroniser migrasjonssporet med det faktiske skjemaet i
--        produksjon. Disse endringene er allerede utført direkte i
--        Supabase (utenom migrasjonshistorikken) – denne filen er kun
--        idempotente create/replace-setninger, ingenting destruktivt,
--        slik at 0001→0004 reproduserer dagens skjema fra bunnen av.
--
--        Merk: household_members/invites lever parallelt med
--        members/household_invites fra 0001–0003 (begge brukes –
--        is_member() sjekker begge). Dette er reell drift i
--        produksjon, ikke noe denne migrasjonen prøver å rydde opp i.
-- =====================================================================

-- ---------- Manglende kolonne på eksisterende tabell ----------
alter table households add column if not exists created_by uuid references auth.users(id) on delete set null;

-- ---------- Nye tabeller (i avhengighetsrekkefølge) ----------

create table if not exists household_members (
  household_id uuid not null references households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','member')),
  active_household boolean default false,
  joined_at timestamptz default now(),
  primary key (household_id, user_id)
);

create table if not exists invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references households(id) on delete cascade,
  code text not null unique default substr(md5(random()::text), 1, 8),
  created_by uuid references auth.users(id) on delete set null,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists children (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references households(id) on delete cascade,
  name text not null,
  color text default '#6366f1',
  created_at timestamptz default now()
);

create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title text not null,
  description text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  all_day boolean not null default false,
  color text not null default '#6366f1',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  location text,
  notes text,
  recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly','yearly'))
);

create table if not exists event_members (
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (event_id, user_id)
);

create table if not exists event_children (
  event_id uuid not null references events(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  primary key (event_id, child_id)
);

create table if not exists calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(32), 'hex'),
  label text not null default 'Husholdningskalender',
  member_id uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists todo_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  icon text not null default '✅',
  color text not null default '#6366f1',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists todos (
  id uuid primary key default gen_random_uuid(),
  todo_list_id uuid not null references todo_lists(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  title text not null,
  notes text,
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  assigned_to uuid references auth.users(id) on delete set null,
  completed boolean not null default false,
  completed_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  reward_points integer not null default 0,
  approval_status text not null default 'none' check (approval_status in ('none','pending','approved','rejected')),
  assigned_to_child_id uuid references children(id) on delete set null
);

create table if not exists shopping_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name text not null,
  icon text not null default '🛒',
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists shopping_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references households(id) on delete cascade,
  name text not null,
  checked boolean default false,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  shopping_list_id uuid references shopping_lists(id) on delete cascade
);

create table if not exists recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title text not null,
  body text,
  url text,
  ingredients jsonb not null default '[]',
  times_used integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists meals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  date date not null,
  recipe_id uuid references recipes(id) on delete set null,
  title text,
  cook_id uuid references members(id) on delete set null,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  unique (household_id, date)
);

create table if not exists allowance_accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  member_id uuid references auth.users(id) on delete cascade,
  child_id uuid references children(id) on delete cascade,
  display_name text,
  weekly_base integer not null default 0,
  balance integer not null default 0,
  payday text not null default 'sunday' check (payday in ('monday','tuesday','wednesday','thursday','friday','saturday','sunday')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now(),
  check (member_id is not null or child_id is not null)
);

create table if not exists allowance_transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references allowance_accounts(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  amount integer not null,
  kind text not null check (kind in ('weekly_base','todo_bonus','manual','spend')),
  todo_id uuid references todos(id) on delete set null,
  description text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz default now()
);

create table if not exists savings_goals (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references allowance_accounts(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  title text not null,
  target_amount integer not null,
  saved_amount integer not null default 0,
  completed_at timestamptz,
  created_at timestamptz default now()
);

create table if not exists notifications (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references households(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  type text not null,
  title text not null,
  body text,
  payload jsonb not null default '{}',
  read_at timestamptz,
  created_at timestamptz default now()
);

-- ---------- RLS på de nye tabellene ----------
alter table household_members     enable row level security;
alter table invites               enable row level security;
alter table children              enable row level security;
alter table events                enable row level security;
alter table event_members         enable row level security;
alter table event_children        enable row level security;
alter table calendar_feeds        enable row level security;
alter table todo_lists            enable row level security;
alter table todos                 enable row level security;
alter table shopping_lists        enable row level security;
alter table shopping_items        enable row level security;
alter table recipes               enable row level security;
alter table meals                 enable row level security;
alter table allowance_accounts    enable row level security;
alter table allowance_transactions enable row level security;
alter table savings_goals         enable row level security;
alter table notifications         enable row level security;

-- ---------- Funksjoner (create or replace = trygt å kjøre på nytt) ----------

create or replace function public.add_child(p_name text, p_color text default '#6366f1'::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_household_id uuid;
  v_child_id uuid;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  select household_id into v_household_id
  from public.household_members
  where user_id = v_uid and active_household = true;

  if v_household_id is null then raise exception 'No active household'; end if;

  insert into public.children (household_id, name, color)
  values (v_household_id, p_name, p_color)
  returning id into v_child_id;

  return v_child_id;
end;
$function$;

create or replace function public.approve_todo(p_todo_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_uid  uuid := (SELECT auth.uid());
  v_todo public.todos; v_acct_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO v_todo FROM public.todos WHERE id = p_todo_id;
  IF v_todo.id IS NULL THEN RAISE EXCEPTION 'Todo not found'; END IF;
  IF NOT public.is_member(v_todo.household_id) THEN RAISE EXCEPTION 'Not a member'; END IF;

  UPDATE public.todos SET approval_status = 'approved' WHERE id = p_todo_id;

  IF v_todo.reward_points > 0 AND v_todo.assigned_to IS NOT NULL THEN
    SELECT id INTO v_acct_id FROM public.allowance_accounts
    WHERE member_id = v_todo.assigned_to AND household_id = v_todo.household_id;
    IF v_acct_id IS NOT NULL THEN
      INSERT INTO public.allowance_transactions (account_id, household_id, amount, kind, todo_id, description, created_by)
      VALUES (v_acct_id, v_todo.household_id, v_todo.reward_points, 'todo_bonus', p_todo_id, 'Gjøremål: ' || v_todo.title, v_uid);
      UPDATE public.allowance_accounts SET balance = balance + v_todo.reward_points WHERE id = v_acct_id;
    END IF;
  END IF;
END;
$function$;

create or replace function public.create_calendar_feed(p_label text default 'Heim-kalender'::text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_uid   uuid := (SELECT auth.uid());
  v_hid   uuid;
  v_token text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  -- Heim: read from profiles.active_household_id
  SELECT active_household_id INTO v_hid
  FROM public.profiles WHERE id = v_uid;

  -- Fallback: CC-style
  IF v_hid IS NULL THEN
    SELECT household_id INTO v_hid
    FROM public.household_members
    WHERE user_id = v_uid AND active_household = true;
  END IF;

  IF v_hid IS NULL THEN RAISE EXCEPTION 'Ingen aktiv husholdning'; END IF;

  -- Generate token explicitly (avoid 'base64url' which is unsupported in older PG)
  v_token := encode(gen_random_bytes(32), 'hex');

  INSERT INTO public.calendar_feeds (household_id, label, created_by, token)
  VALUES (v_hid, p_label, v_uid, v_token);

  RETURN v_token;
END;
$function$;

create or replace function public.create_household(p_name text)
 returns uuid
 language plpgsql
 security definer
as $function$
declare hh uuid; nm text;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  select coalesce(display_name,'Meg') into nm from public.profiles where id = auth.uid();
  insert into public.households (name, invite_code)
    values (coalesce(nullif(p_name,''),'Min husholdning'), public.gen_invite_code())
    returning id into hh;
  insert into public.members (household_id, auth_user_id, name, color, role)
    values (hh, auth.uid(), coalesce(nm,'Meg'), '#0d9488', 'adult');
  insert into public.lists (household_id, name, type) values (hh, 'Handleliste', 'shopping');
  update public.profiles set active_household_id = hh where id = auth.uid();
  return hh;
end; $function$;

create or replace function public.create_invite(p_ttl_hours integer default 168)
 returns text
 language plpgsql
 security definer
as $function$
declare hh uuid; t text;
begin
  hh := public.current_household_id();
  if hh is null then raise exception 'Ingen aktiv husholdning'; end if;
  loop
    t := public.gen_invite_token();
    exit when not exists (select 1 from public.household_invites where code = t);
  end loop;
  insert into public.household_invites (household_id, code, created_by, expires_at)
    values (hh, t, auth.uid(), now() + make_interval(hours => p_ttl_hours));
  return t;
end; $function$;

create or replace function public.create_shopping_list(p_name text, p_icon text default '🛒'::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE v_uid uuid := (SELECT auth.uid()); v_hid uuid; v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT household_id INTO v_hid FROM public.household_members WHERE user_id = v_uid AND active_household = true;
  IF v_hid IS NULL THEN RAISE EXCEPTION 'No active household'; END IF;
  INSERT INTO public.shopping_lists (household_id, name, icon, created_by) VALUES (v_hid, p_name, p_icon, v_uid) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

create or replace function public.create_todo_list(p_name text, p_icon text default '✅'::text, p_color text default '#6366f1'::text)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE v_uid uuid := (SELECT auth.uid()); v_hid uuid; v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT household_id INTO v_hid FROM public.household_members WHERE user_id = v_uid AND active_household = true;
  IF v_hid IS NULL THEN RAISE EXCEPTION 'No active household'; END IF;
  INSERT INTO public.todo_lists (household_id, name, icon, color, created_by) VALUES (v_hid, p_name, p_icon, p_color, v_uid) RETURNING id INTO v_id;
  RETURN v_id;
END;
$function$;

create or replace function public.current_household_id()
 returns uuid
 language sql
 stable
 security definer
as $function$
  select active_household_id from public.profiles where id = auth.uid();
$function$;

create or replace function public.gen_invite_code()
 returns text
 language sql
as $function$ select upper(substr(md5(random()::text), 1, 6)); $function$;

create or replace function public.gen_invite_token()
 returns text
 language sql
as $function$
  select string_agg(
    substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', (floor(random()*32)::int)+1, 1), ''
  ) from generate_series(1, 8);
$function$;

create or replace function public.generate_meal_shopping_list(p_week_start date)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_uid uuid := (SELECT auth.uid());
  v_hid uuid; v_list_id uuid; v_ing record; v_count int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT household_id INTO v_hid FROM public.household_members WHERE user_id = v_uid AND active_household = true;
  IF v_hid IS NULL THEN RAISE EXCEPTION 'No active household'; END IF;

  INSERT INTO public.shopping_lists (household_id, name, icon, created_by)
  VALUES (v_hid, 'Middager ' || to_char(p_week_start, 'DD.MM') || '–' || to_char(p_week_start + 6, 'DD.MM'), '🍽️', v_uid)
  RETURNING id INTO v_list_id;

  FOR v_ing IN
    SELECT DISTINCT
      trim(coalesce(ing->>'amount','') || ' ' || coalesce(ing->>'unit','') || ' ' || coalesce(ing->>'name','')) AS item_name
    FROM public.meals m
    JOIN public.recipes r ON r.id = m.recipe_id
    CROSS JOIN jsonb_array_elements(r.ingredients) AS ing
    WHERE m.household_id = v_hid
      AND m.date >= p_week_start
      AND m.date < p_week_start + INTERVAL '7 days'
      AND jsonb_array_length(r.ingredients) > 0
      AND ing->>'name' IS NOT NULL
  LOOP
    INSERT INTO public.shopping_items (household_id, shopping_list_id, name)
    VALUES (v_hid, v_list_id, v_ing.item_name);
    v_count := v_count + 1;
  END LOOP;

  -- If no recipe ingredients, add meal titles as items
  IF v_count = 0 THEN
    FOR v_ing IN
      SELECT coalesce(m.title, r.title) AS item_name
      FROM public.meals m
      LEFT JOIN public.recipes r ON r.id = m.recipe_id
      WHERE m.household_id = v_hid
        AND m.date >= p_week_start AND m.date < p_week_start + INTERVAL '7 days'
        AND coalesce(m.title, r.title) IS NOT NULL
    LOOP
      INSERT INTO public.shopping_items (household_id, shopping_list_id, name)
      VALUES (v_hid, v_list_id, '🍽️ ' || v_ing.item_name);
    END LOOP;
  END IF;

  RETURN v_list_id;
END;
$function$;

create or replace function public.generate_meal_shopping_list_heim(p_week_start date)
 returns uuid
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_uid  uuid := (SELECT auth.uid());
  v_hid  uuid;
  v_list uuid;
  v_ing  record;
  v_cnt  int := 0;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT active_household_id INTO v_hid FROM public.profiles WHERE id = v_uid;
  IF v_hid IS NULL THEN RAISE EXCEPTION 'No active household'; END IF;

  INSERT INTO public.lists (household_id, name, type)
  VALUES (v_hid,
          'Middager ' || to_char(p_week_start,'DD.MM') || '–' || to_char(p_week_start+6,'DD.MM'),
          'shopping')
  RETURNING id INTO v_list;

  FOR v_ing IN
    SELECT DISTINCT
      trim(
        coalesce(nullif(ing->>'amount',''),'') || ' ' ||
        coalesce(nullif(ing->>'unit',''),'')   || ' ' ||
        coalesce(ing->>'name','')
      ) AS item_name
    FROM public.meals m
    JOIN public.recipes r ON r.id = m.recipe_id
    CROSS JOIN jsonb_array_elements(r.ingredients) AS ing
    WHERE m.household_id = v_hid
      AND m.date >= p_week_start
      AND m.date < p_week_start + INTERVAL '7 days'
      AND jsonb_array_length(r.ingredients) > 0
      AND ing->>'name' IS NOT NULL AND ing->>'name' <> ''
  LOOP
    INSERT INTO public.list_items (list_id, text) VALUES (v_list, v_ing.item_name);
    v_cnt := v_cnt + 1;
  END LOOP;

  -- Fallback: add meal titles if no ingredients found
  IF v_cnt = 0 THEN
    FOR v_ing IN
      SELECT coalesce(m.title, r.title) AS item_name
      FROM public.meals m
      LEFT JOIN public.recipes r ON r.id = m.recipe_id
      WHERE m.household_id = v_hid
        AND m.date >= p_week_start
        AND m.date < p_week_start + INTERVAL '7 days'
        AND coalesce(m.title, r.title) IS NOT NULL
    LOOP
      INSERT INTO public.list_items (list_id, text) VALUES (v_list, '🍽️ ' || v_ing.item_name);
    END LOOP;
  END IF;

  RETURN v_list;
END;
$function$;

create or replace function public.get_feed_events(p_token text)
 returns table(event_id uuid, title text, location text, notes text, start_at timestamp with time zone, end_at timestamp with time zone, all_day boolean, recurrence text)
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE v_hid uuid;
BEGIN
  SELECT household_id INTO v_hid
  FROM public.calendar_feeds
  WHERE token = p_token AND revoked_at IS NULL;
  IF v_hid IS NULL THEN RETURN; END IF;
  RETURN QUERY
    SELECT e.id, e.title, e.location, e.notes, e.start_at, e.end_at, e.all_day, e.recurrence
    FROM public.events e WHERE e.household_id = v_hid ORDER BY e.start_at;
END;
$function$;

create or replace function public.handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  insert into public.profiles (id, display_name)
  values (new.id, new.raw_user_meta_data->>'display_name');
  return new;
end;
$function$;

create or replace function public.is_member(p_household_id uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  SELECT EXISTS (
    SELECT 1 FROM public.household_members
    WHERE household_id = p_household_id
      AND user_id = (SELECT auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM public.members
    WHERE household_id = p_household_id
      AND auth_user_id = (SELECT auth.uid())
  );
$function$;

create or replace function public.join_household(p_code text)
 returns uuid
 language plpgsql
 security definer
as $function$
declare inv public.household_invites%rowtype; nm text;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  select * into inv from public.household_invites where code = upper(trim(p_code));
  if inv.id is null then raise exception 'Ugyldig invitasjonskode'; end if;
  if inv.used_at is not null then raise exception 'Koden er allerede brukt'; end if;
  if inv.expires_at < now() then raise exception 'Koden er utløpt'; end if;
  select coalesce(display_name,'Meg') into nm from public.profiles where id = auth.uid();
  if not exists (select 1 from public.members where household_id = inv.household_id and auth_user_id = auth.uid()) then
    insert into public.members (household_id, auth_user_id, name, color, role)
      values (inv.household_id, auth.uid(), coalesce(nm,'Meg'), '#f59e0b', 'adult');
  end if;
  update public.household_invites set used_at = now() where id = inv.id;
  update public.profiles set active_household_id = inv.household_id where id = auth.uid();
  return inv.household_id;
end; $function$;

create or replace function public.leave_household(p_hid uuid)
 returns uuid
 language plpgsql
 security definer
as $function$
declare nexth uuid;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  delete from public.members where household_id = p_hid and auth_user_id = auth.uid();
  select household_id into nexth from public.members
    where auth_user_id = auth.uid() order by created_at limit 1;
  update public.profiles set active_household_id = nexth where id = auth.uid();
  return nexth;
end; $function$;

create or replace function public.my_household_ids()
 returns setof uuid
 language sql
 stable
 security definer
as $function$
  select household_id from public.members where auth_user_id = auth.uid();
$function$;

create or replace function public.set_active_household(p_hid uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  if not exists (
    select 1 from public.household_members
    where household_id = p_hid and user_id = v_uid
  ) then raise exception 'Not a member of this household'; end if;

  update public.household_members
  set active_household = (household_id = p_hid)
  where user_id = v_uid;
end;
$function$;

-- ---------- Policyer for nye tabeller ----------

drop policy if exists "Members can view members list" on household_members;
create policy "Members can view members list" on household_members
  for select using (is_member(household_id) or auth.uid() = user_id);

drop policy if exists "Members can create invites" on invites;
create policy "Members can create invites" on invites
  for insert with check (is_member(household_id));
drop policy if exists "Members can view invites" on invites;
create policy "Members can view invites" on invites
  for select using (is_member(household_id));

drop policy if exists "Members can add children" on children;
create policy "Members can add children" on children
  for insert with check (is_member(household_id));
drop policy if exists "Members can delete children" on children;
create policy "Members can delete children" on children
  for delete using (is_member(household_id));
drop policy if exists "Members can view children" on children;
create policy "Members can view children" on children
  for select using (is_member(household_id));

drop policy if exists "Members delete events" on events;
create policy "Members delete events" on events
  for delete using (is_member(household_id));
drop policy if exists "Members insert events" on events;
create policy "Members insert events" on events
  for insert with check (is_member(household_id));
drop policy if exists "Members update events" on events;
create policy "Members update events" on events
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members view events" on events;
create policy "Members view events" on events
  for select using (is_member(household_id));

drop policy if exists "Members manage event_members" on event_members;
create policy "Members manage event_members" on event_members
  for all
  using (exists (select 1 from events e where e.id = event_members.event_id and is_member(e.household_id)))
  with check (exists (select 1 from events e where e.id = event_members.event_id and is_member(e.household_id)));

drop policy if exists "Members manage event_children" on event_children;
create policy "Members manage event_children" on event_children
  for all
  using (exists (select 1 from events e where e.id = event_children.event_id and is_member(e.household_id)))
  with check (exists (select 1 from events e where e.id = event_children.event_id and is_member(e.household_id)));

drop policy if exists "Members manage calendar feeds" on calendar_feeds;
create policy "Members manage calendar feeds" on calendar_feeds
  for all using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists "Members delete todo lists" on todo_lists;
create policy "Members delete todo lists" on todo_lists
  for delete using (is_member(household_id));
drop policy if exists "Members insert todo lists" on todo_lists;
create policy "Members insert todo lists" on todo_lists
  for insert with check (is_member(household_id));
drop policy if exists "Members update todo lists" on todo_lists;
create policy "Members update todo lists" on todo_lists
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members view todo lists" on todo_lists;
create policy "Members view todo lists" on todo_lists
  for select using (is_member(household_id));

drop policy if exists "Members delete todos" on todos;
create policy "Members delete todos" on todos
  for delete using (is_member(household_id));
drop policy if exists "Members insert todos" on todos;
create policy "Members insert todos" on todos
  for insert with check (is_member(household_id));
drop policy if exists "Members update todos" on todos;
create policy "Members update todos" on todos
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members view todos" on todos;
create policy "Members view todos" on todos
  for select using (is_member(household_id));

drop policy if exists "Members delete shopping lists" on shopping_lists;
create policy "Members delete shopping lists" on shopping_lists
  for delete using (is_member(household_id));
drop policy if exists "Members insert shopping lists" on shopping_lists;
create policy "Members insert shopping lists" on shopping_lists
  for insert with check (is_member(household_id));
drop policy if exists "Members update shopping lists" on shopping_lists;
create policy "Members update shopping lists" on shopping_lists
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members view shopping lists" on shopping_lists;
create policy "Members view shopping lists" on shopping_lists
  for select using (is_member(household_id));

drop policy if exists "Members can add shopping items" on shopping_items;
create policy "Members can add shopping items" on shopping_items
  for insert with check (is_member(household_id));
drop policy if exists "Members can delete shopping items" on shopping_items;
create policy "Members can delete shopping items" on shopping_items
  for delete using (is_member(household_id));
drop policy if exists "Members can update shopping items" on shopping_items;
create policy "Members can update shopping items" on shopping_items
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members can view shopping items" on shopping_items;
create policy "Members can view shopping items" on shopping_items
  for select using (is_member(household_id));

drop policy if exists "Members manage recipes" on recipes;
create policy "Members manage recipes" on recipes
  for all using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists "Members manage meals" on meals;
create policy "Members manage meals" on meals
  for all using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists "Members manage allowance_accounts" on allowance_accounts;
create policy "Members manage allowance_accounts" on allowance_accounts
  for all using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists "Members manage allowance_transactions" on allowance_transactions;
create policy "Members manage allowance_transactions" on allowance_transactions
  for all using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists "Members manage savings_goals" on savings_goals;
create policy "Members manage savings_goals" on savings_goals
  for all using (is_member(household_id)) with check (is_member(household_id));

drop policy if exists "Members create notifications" on notifications;
create policy "Members create notifications" on notifications
  for insert with check (is_member(household_id));
drop policy if exists "Users mark own as read" on notifications;
create policy "Users mark own as read" on notifications
  for update using (auth.uid() = recipient_id) with check (auth.uid() = recipient_id);
drop policy if exists "Users see own notifications" on notifications;
create policy "Users see own notifications" on notifications
  for select using (auth.uid() = recipient_id);

-- ---------- Oppdaterte policyer på eksisterende tabeller (driftet fra 0001–0003) ----------

drop policy if exists "egen husholdning - households" on households;
drop policy if exists "mine husholdninger - households" on households;
drop policy if exists "Members can update household" on households;
drop policy if exists "Members can view household" on households;
create policy "Members can update household" on households
  for update using (is_member(id)) with check (is_member(id));
create policy "Members can view household" on households
  for select using (is_member(id));

drop policy if exists "egen profil" on profiles;
drop policy if exists "Users can update own profile" on profiles;
drop policy if exists "Users can view own profile" on profiles;
create policy "Users can update own profile" on profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
create policy "Users can view own profile" on profiles
  for select using (auth.uid() = id);

-- ---------- Sanntid ----------
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='allowance_accounts') then
    alter publication supabase_realtime add table allowance_accounts;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='allowance_transactions') then
    alter publication supabase_realtime add table allowance_transactions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='event_children') then
    alter publication supabase_realtime add table event_children;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='event_members') then
    alter publication supabase_realtime add table event_members;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='meals') then
    alter publication supabase_realtime add table meals;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    alter publication supabase_realtime add table notifications;
  end if;
end $$;

-- ===== 0005_consolidate_household_model.sql =====
-- =====================================================================
-- 0005 – konsolider de to parallelle husholdningsmodellene til én.
--
--        0004 dokumenterte at household_members/invites/children/
--        event_children/allowance_* fantes i produksjon, men ingen
--        bruker-flyt i appen skrev noensinne til household_members —
--        add_child og set_active_household var derfor reelt sett
--        ødelagt (de leste fra en tabell ingen la rader i), og
--        "bytt husholdning" hadde ingen effekt siden layout.tsx kun
--        leser profiles.active_household_id.
--
--        Kanonisk modell etter denne migrasjonen: members +
--        household_invites + profiles.active_household_id (det
--        systemet resten av appen faktisk kjører på). Ingen reelle
--        brukere ennå, så dette gjøres som en ren opprydding uten
--        datamigrering.
-- =====================================================================

-- ---------- Fjern ubrukt lommepenge-funksjonalitet (ingen UI noensinne) ----------
drop function if exists public.approve_todo(uuid);
drop table if exists allowance_transactions;
drop table if exists savings_goals;
drop table if exists allowance_accounts;

alter table todos drop column if exists reward_points;
alter table todos drop column if exists approval_status;

-- ---------- event_members: konsolider til members (appen skrev allerede members.id inn her) ----------
alter table event_members drop constraint if exists event_members_user_id_fkey;
alter table event_members rename column user_id to member_id;
alter table event_members add constraint event_members_member_id_fkey
  foreign key (member_id) references members(id) on delete cascade;

-- event_children ble aldri skrevet til av appen (kun lest, ubrukt) — fjernes
drop table if exists event_children;

-- ---------- todos: én tildelingskolonne (assigned_to -> members), ikke to ----------
-- (GjoremalClient skrev allerede members.id i begge kolonner avhengig av rolle;
--  dette gjør skjemaet konsistent med det appen faktisk gjorde)
alter table todos drop constraint if exists todos_assigned_to_fkey;
alter table todos drop constraint if exists todos_assigned_to_child_id_fkey;
alter table todos drop column if exists assigned_to_child_id;
alter table todos add constraint todos_assigned_to_fkey
  foreign key (assigned_to) references members(id) on delete set null;

-- ---------- children: erstattet av members.role = 'child' (can_login = false) ----------
drop table if exists children;

-- ---------- Fjern RPC-er som pekte mot household_members og aldri kalles fra appen ----------
drop function if exists public.create_shopping_list(text, text);
drop function if exists public.create_todo_list(text, text, text);
drop function if exists public.generate_meal_shopping_list(date);

-- ---------- Fjern det aldri-populerte parallelle medlemskapssystemet ----------
drop table if exists household_members;
drop table if exists invites;

-- ---------- is_member(): trenger ikke lenger sjekke household_members ----------
create or replace function public.is_member(p_household_id uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.members
    where household_id = p_household_id
      and auth_user_id = (select auth.uid())
  );
$function$;

-- ---------- add_child(): skriv til members (slik appen faktisk representerer barn) ----------
create or replace function public.add_child(p_name text, p_color text default '#9333ea'::text)
 returns uuid
 language plpgsql
 security definer
as $function$
declare
  v_hid uuid;
  v_id  uuid;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  v_hid := public.current_household_id();
  if v_hid is null then raise exception 'Ingen aktiv husholdning'; end if;
  if not exists (select 1 from public.members where household_id = v_hid and auth_user_id = auth.uid()) then
    raise exception 'Ikke medlem';
  end if;
  insert into public.members (household_id, name, color, role, can_login)
    values (v_hid, p_name, coalesce(nullif(p_color,''), '#9333ea'), 'child', false)
    returning id into v_id;
  return v_id;
end;
$function$;

-- ---------- set_active_household(): oppdater profiles (det layout.tsx faktisk leser) ----------
create or replace function public.set_active_household(p_hid uuid)
 returns void
 language plpgsql
 security definer
as $function$
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  if not exists (select 1 from public.members where household_id = p_hid and auth_user_id = auth.uid()) then
    raise exception 'Du er ikke medlem av denne husholdningen';
  end if;
  update public.profiles set active_household_id = p_hid where id = auth.uid();
end;
$function$;

-- ---------- create_calendar_feed(): fjern household_members-fallback ----------
create or replace function public.create_calendar_feed(p_label text default 'Heim-kalender'::text)
 returns text
 language plpgsql
 security definer
 set search_path to ''
as $function$
DECLARE
  v_uid   uuid := (SELECT auth.uid());
  v_hid   uuid;
  v_token text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;

  SELECT active_household_id INTO v_hid
  FROM public.profiles WHERE id = v_uid;

  IF v_hid IS NULL THEN RAISE EXCEPTION 'Ingen aktiv husholdning'; END IF;

  v_token := encode(gen_random_bytes(32), 'hex');

  INSERT INTO public.calendar_feeds (household_id, label, created_by, token)
  VALUES (v_hid, p_label, v_uid, v_token);

  RETURN v_token;
END;
$function$;

-- ===== 0006_recipe_import_fields.sql =====
-- Utvider recipes med felter hentet fra URL-import (schema.org/JSON-LD Recipe).
-- Gjenbruker eksisterende url (kilde) og body (fremgangsmåte) fremfor å lage nye kolonner.
alter table recipes add column if not exists image_url text;
alter table recipes add column if not exists servings int;
alter table recipes add column if not exists total_time_minutes int;

-- ===== 0007_list_items_product.sql =====
-- Lagrer valgt Kassalapp-produkt ({ ean, name, brand, price, store }) når en vare
-- velges fra autofullføring på handlelisten. Null for fritekst-varer.
alter table list_items add column if not exists product jsonb;

-- ===== 0008_rename_member.sql =====
-- Lar et husholdningsmedlem endre navnet på et hvilket som helst medlem
-- (seg selv eller andre, inkl. barn) i samme husholdning.
create or replace function public.rename_member(p_member_id uuid, p_name text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_hid uuid;
  v_name text := trim(p_name);
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  if v_name = '' then raise exception 'Navn kan ikke være tomt'; end if;

  select household_id into v_hid from public.members where id = p_member_id;
  if v_hid is null then raise exception 'Fant ikke medlem'; end if;

  if not exists (
    select 1 from public.members
    where household_id = v_hid and auth_user_id = (select auth.uid())
  ) then
    raise exception 'Ikke medlem av husholdningen';
  end if;

  update public.members set name = v_name where id = p_member_id;
end;
$function$;

-- ===== 0009_calendar_imports.sql =====
-- Importerte eksterne kalendere (skole/SFO/idrettslag) som speiles inn i events.
create table if not exists calendar_imports (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  label text not null,
  source_url text not null,
  color text not null default '#7c5cff',
  last_synced_at timestamptz,
  last_error text,
  created_by uuid references members(id),
  created_at timestamptz not null default now()
);

alter table events add column if not exists import_id uuid references calendar_imports(id) on delete cascade;
alter table events add column if not exists external_uid text;

create unique index if not exists events_import_external_uid
  on events(import_id, external_uid)
  where import_id is not null;

alter table calendar_imports enable row level security;

drop policy if exists "Members view calendar_imports" on calendar_imports;
create policy "Members view calendar_imports" on calendar_imports
  for select using (is_member(household_id));
drop policy if exists "Members insert calendar_imports" on calendar_imports;
create policy "Members insert calendar_imports" on calendar_imports
  for insert with check (is_member(household_id));
drop policy if exists "Members update calendar_imports" on calendar_imports;
create policy "Members update calendar_imports" on calendar_imports
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members delete calendar_imports" on calendar_imports;
create policy "Members delete calendar_imports" on calendar_imports
  for delete using (is_member(household_id));

-- ===== 0010_rate_limits.sql =====
-- Enkel per-bruker rate-limiting for kostnads-/nettverkskall (recipe-import,
-- calendar-imports/sync, varer). Tabellen skrives/leses KUN via
-- check_rate_limit() (security definer) — ingen policies gir klienten
-- direkte tilgang, kun RLS-aktivering for hygiene.
create table if not exists api_rate_limits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  created_at timestamptz not null default now()
);

create index if not exists api_rate_limits_user_endpoint_idx
  on api_rate_limits(user_id, endpoint, created_at);

alter table api_rate_limits enable row level security;

create or replace function public.check_rate_limit(p_endpoint text, p_max int, p_window_minutes int)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_count int;
  v_uid uuid := auth.uid();
begin
  if v_uid is null then return false; end if;

  delete from public.api_rate_limits
    where user_id = v_uid and endpoint = p_endpoint
      and created_at < now() - (p_window_minutes || ' minutes')::interval;

  select count(*) into v_count from public.api_rate_limits
    where user_id = v_uid and endpoint = p_endpoint
      and created_at > now() - (p_window_minutes || ' minutes')::interval;

  if v_count >= p_max then
    return false;
  end if;

  insert into public.api_rate_limits (user_id, endpoint) values (v_uid, p_endpoint);
  return true;
end;
$function$;

-- ===== 0011_ip_rate_limits.sql =====
-- IP-basert rate limiting, i tillegg til per-bruker (0010). Formålet er å
-- hindre at noen omgår per-bruker-grensen ved å opprette flere kontoer.
--
-- Denne tabellen har BEVISST ingen RLS-policies (kun RLS aktivert = default
-- deny). Den skal KUN nås via service_role-nøkkelen fra server-kode
-- (src/lib/supabase/service.ts) — aldri via en klient-kallbar RPC, siden en
-- IP-streng oppgitt av klienten selv ikke kan stoles på (hvem som helst kunne
-- da forsøke å tømme kvoten til en annen IP-adresse). Tabellen inneholder
-- ingen husholdningsdata, kun IP-strenger, endepunktnavn og tidsstempler.
create table if not exists ip_rate_limits (
  id uuid primary key default gen_random_uuid(),
  ip_address text not null,
  endpoint text not null,
  created_at timestamptz not null default now()
);

create index if not exists ip_rate_limits_idx on ip_rate_limits(ip_address, endpoint, created_at);

alter table ip_rate_limits enable row level security;

-- ===== 0012_todo_rotation.sql =====
-- Roterende gjøremål: automatisk rotasjon av ansvarlig mellom valgte medlemmer.
create table if not exists todo_rotations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  todo_list_id uuid not null references todo_lists(id) on delete cascade,
  title text not null,
  member_order uuid[] not null,
  current_index int not null default 0,
  frequency text not null default 'weekly' check (frequency in ('daily','weekly')),
  next_due date not null,
  active boolean not null default true,
  created_by uuid references members(id),
  created_at timestamptz not null default now()
);

alter table todos add column if not exists rotation_id uuid references todo_rotations(id) on delete set null;

-- Hindrer dobbel-generering av samme runde dersom to familiemedlemmer
-- åpner appen samtidig og begge trigger sjekken (race condition).
create unique index if not exists todos_rotation_due_uniq
  on todos (rotation_id, due_date) where rotation_id is not null;

alter table todo_rotations enable row level security;

drop policy if exists "Members view todo_rotations" on todo_rotations;
create policy "Members view todo_rotations" on todo_rotations
  for select using (is_member(household_id));
drop policy if exists "Members insert todo_rotations" on todo_rotations;
create policy "Members insert todo_rotations" on todo_rotations
  for insert with check (is_member(household_id));
drop policy if exists "Members update todo_rotations" on todo_rotations;
create policy "Members update todo_rotations" on todo_rotations
  for update using (is_member(household_id)) with check (is_member(household_id));
drop policy if exists "Members delete todo_rotations" on todo_rotations;
create policy "Members delete todo_rotations" on todo_rotations
  for delete using (is_member(household_id));

-- ===== 0014_notifications_table_collision_fix.sql =====
-- Retter en feil i 0013: "notifications" fantes allerede fra 0004 (dokumentert
-- der som en tabell ingen app-kode noensinne skrev til — samme mønster som
-- household_members/invites/children som ble ryddet i 0005). Det gamle
-- skjemaet (recipient_id, payload jsonb, ingen member_id/url/ref_id) er
-- uforenlig med det 0013 faktisk trenger. "create table if not exists" i
-- 0013 ble derfor en stille no-op, og "create unique index ... on
-- notifications (member_id, ...)" som fulgte feilet med 42703 (kolonnen
-- fantes ikke). Supabase sitt SQL-vindu kjører hele innlimingen som én
-- transaksjon, så HELE 0013 ble rullet tilbake — push_subscriptions ble
-- derfor aldri opprettet heller. Denne filen er derfor selvstendig og
-- oppretter push_subscriptions på nytt (idempotent) i tillegg til å
-- rette notifications, slik at det holder å kjøre kun denne.

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

alter table push_subscriptions enable row level security;

drop policy if exists "Users manage own push subscriptions" on push_subscriptions;
create policy "Users manage own push subscriptions" on push_subscriptions
  for all using (auth_user_id = (select auth.uid()))
  with check (auth_user_id = (select auth.uid()));

-- Erstatter notifications fullstendig — trygt siden den var ubrukt i appen.
drop table if exists notifications cascade;

create table notifications (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  member_id uuid not null references members(id) on delete cascade,
  type text not null default 'info',
  title text not null,
  body text,
  url text,
  ref_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index notifications_dedup_idx
  on notifications (member_id, type, ref_id) where ref_id is not null;
create index notifications_member_unread_idx
  on notifications (member_id, read_at, created_at desc);

alter table notifications enable row level security;

create policy "Recipients view own notifications" on notifications
  for select using (
    exists (select 1 from members where id = member_id and auth_user_id = (select auth.uid()))
  );
create policy "Household members insert notifications" on notifications
  for insert with check (is_member(household_id));
create policy "Recipients update own notifications" on notifications
  for update using (
    exists (select 1 from members where id = member_id and auth_user_id = (select auth.uid()))
  ) with check (
    exists (select 1 from members where id = member_id and auth_user_id = (select auth.uid()))
  );
create policy "Recipients delete own notifications" on notifications
  for delete using (
    exists (select 1 from members where id = member_id and auth_user_id = (select auth.uid()))
  );

-- Behold realtime-oppføringen fra 0004 (droppet av "drop ... cascade" over).
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='notifications') then
    alter publication supabase_realtime add table notifications;
  end if;
end $$;

-- ===== 0015_guest_access.sql =====
-- Gjestetilgang: et medlem kan inviteres inn med household_role 'gjest'
-- i stedet for 'medlem'. Gjester beholder full tilgang til kalenderen
-- (events/event_members bruker fortsatt is_member()/my_household_ids()
-- uendret), men mister skrivetilgang til lister, gjøremål og
-- familie-redigering (invitere, legge til barn, gi nytt navn).
--
-- Merk: "role" på members betyr noe annet (adult/child) og brukes til
-- visning i Familie-siden — household_role er en egen, ortogonal kolonne
-- for tilgangsnivå, for å unngå å blande sammen de to begrepene.

alter table members add column if not exists household_role text not null default 'medlem'
  check (household_role in ('medlem', 'gjest'));

alter table household_invites add column if not exists household_role text not null default 'medlem'
  check (household_role in ('medlem', 'gjest'));

create or replace function public.is_full_member(p_household_id uuid)
 returns boolean
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.members
    where household_id = p_household_id
      and auth_user_id = (select auth.uid())
      and household_role = 'medlem'
  );
$function$;

create or replace function public.my_full_access_household_ids()
 returns setof uuid
 language sql
 stable
 security definer
 set search_path to ''
as $function$
  select household_id from public.members
  where auth_user_id = (select auth.uid()) and household_role = 'medlem';
$function$;

-- ---------- create_invite: velg hvilken rolle invitasjonen gir ----------
create or replace function public.create_invite(p_ttl_hours integer default 168, p_role text default 'medlem')
 returns text
 language plpgsql
 security definer
as $function$
declare hh uuid; t text; v_role text;
begin
  hh := public.current_household_id();
  if hh is null then raise exception 'Ingen aktiv husholdning'; end if;
  if not public.is_full_member(hh) then raise exception 'Kun fullverdige medlemmer kan invitere'; end if;
  v_role := case when p_role = 'gjest' then 'gjest' else 'medlem' end;
  loop
    t := public.gen_invite_token();
    exit when not exists (select 1 from public.household_invites where code = t);
  end loop;
  insert into public.household_invites (household_id, code, created_by, expires_at, household_role)
    values (hh, t, auth.uid(), now() + make_interval(hours => p_ttl_hours), v_role);
  return t;
end; $function$;

-- ---------- join_household: overfør rollen fra invitasjonen til medlemmet ----------
create or replace function public.join_household(p_code text)
 returns uuid
 language plpgsql
 security definer
as $function$
declare inv public.household_invites%rowtype; nm text;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  select * into inv from public.household_invites where code = upper(trim(p_code));
  if inv.id is null then raise exception 'Ugyldig invitasjonskode'; end if;
  if inv.used_at is not null then raise exception 'Koden er allerede brukt'; end if;
  if inv.expires_at < now() then raise exception 'Koden er utløpt'; end if;
  select coalesce(display_name,'Meg') into nm from public.profiles where id = auth.uid();
  if not exists (select 1 from public.members where household_id = inv.household_id and auth_user_id = auth.uid()) then
    insert into public.members (household_id, auth_user_id, name, color, role, household_role)
      values (inv.household_id, auth.uid(), coalesce(nm,'Meg'), '#f59e0b', 'adult', coalesce(inv.household_role, 'medlem'));
  end if;
  update public.household_invites set used_at = now() where id = inv.id;
  update public.profiles set active_household_id = inv.household_id where id = auth.uid();
  return inv.household_id;
end; $function$;

-- ---------- add_child / rename_member: krev fullverdig medlemskap ----------
create or replace function public.add_child(p_name text, p_color text default '#9333ea'::text)
 returns uuid
 language plpgsql
 security definer
as $function$
declare
  v_hid uuid;
  v_id  uuid;
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  v_hid := public.current_household_id();
  if v_hid is null then raise exception 'Ingen aktiv husholdning'; end if;
  if not public.is_full_member(v_hid) then raise exception 'Kun fullverdige medlemmer kan legge til barn'; end if;
  insert into public.members (household_id, name, color, role, can_login)
    values (v_hid, p_name, coalesce(nullif(p_color,''), '#9333ea'), 'child', false)
    returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.rename_member(p_member_id uuid, p_name text)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_hid uuid;
  v_name text := trim(p_name);
begin
  if auth.uid() is null then raise exception 'Ikke innlogget'; end if;
  if v_name = '' then raise exception 'Navn kan ikke være tomt'; end if;

  select household_id into v_hid from public.members where id = p_member_id;
  if v_hid is null then raise exception 'Fant ikke medlem'; end if;

  if not public.is_full_member(v_hid) then
    raise exception 'Kun fullverdige medlemmer kan endre navn';
  end if;

  update public.members set name = v_name where id = p_member_id;
end;
$function$;

-- ---------- RLS: begrens lister/gjøremål/familie-redigering til fullverdige medlemmer ----------
-- members: alle (inkl. gjester) kan fortsatt SE medlemslisten (nødvendig for
-- kalender-tildeling m.m.), men bare fullverdige medlemmer kan skrive.
drop policy if exists "mine husholdninger - members" on members;
drop policy if exists "Medlemmer ser medlemslisten" on members;
create policy "Medlemmer ser medlemslisten" on members
  for select using (household_id in (select my_household_ids()));
drop policy if exists "Fullverdige medlemmer endrer medlemmer" on members;
create policy "Fullverdige medlemmer endrer medlemmer" on members
  for insert with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Fullverdige medlemmer oppdaterer medlemmer" on members;
create policy "Fullverdige medlemmer oppdaterer medlemmer" on members
  for update using (household_id in (select my_full_access_household_ids()))
  with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Fullverdige medlemmer sletter medlemmer" on members;
create policy "Fullverdige medlemmer sletter medlemmer" on members
  for delete using (household_id in (select my_full_access_household_ids()));

-- lister
drop policy if exists "mine husholdninger - lists" on lists;
create policy "mine husholdninger - lists" on lists
  for all using (household_id in (select my_full_access_household_ids()))
  with check (household_id in (select my_full_access_household_ids()));

drop policy if exists "mine husholdninger - list_items" on list_items;
create policy "mine husholdninger - list_items" on list_items
  for all using (list_id in (select id from lists where household_id in (select my_full_access_household_ids())))
  with check (list_id in (select id from lists where household_id in (select my_full_access_household_ids())));

-- gjøremål
drop policy if exists "Members delete todo lists" on todo_lists;
create policy "Members delete todo lists" on todo_lists
  for delete using (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members insert todo lists" on todo_lists;
create policy "Members insert todo lists" on todo_lists
  for insert with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members update todo lists" on todo_lists;
create policy "Members update todo lists" on todo_lists
  for update using (household_id in (select my_full_access_household_ids()))
  with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members view todo lists" on todo_lists;
create policy "Members view todo lists" on todo_lists
  for select using (household_id in (select my_full_access_household_ids()));

drop policy if exists "Members delete todos" on todos;
create policy "Members delete todos" on todos
  for delete using (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members insert todos" on todos;
create policy "Members insert todos" on todos
  for insert with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members update todos" on todos;
create policy "Members update todos" on todos
  for update using (household_id in (select my_full_access_household_ids()))
  with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members view todos" on todos;
create policy "Members view todos" on todos
  for select using (household_id in (select my_full_access_household_ids()));

-- roterende gjøremål (0012) følger samme begrensning som gjøremål for øvrig
drop policy if exists "Members view todo_rotations" on todo_rotations;
create policy "Members view todo_rotations" on todo_rotations
  for select using (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members insert todo_rotations" on todo_rotations;
create policy "Members insert todo_rotations" on todo_rotations
  for insert with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members update todo_rotations" on todo_rotations;
create policy "Members update todo_rotations" on todo_rotations
  for update using (household_id in (select my_full_access_household_ids()))
  with check (household_id in (select my_full_access_household_ids()));
drop policy if exists "Members delete todo_rotations" on todo_rotations;
create policy "Members delete todo_rotations" on todo_rotations
  for delete using (household_id in (select my_full_access_household_ids()));

-- ===== 0016_security_fixes.sql =====
-- Retter to funn fra sikkerhetsgjennomgang:
--
-- 1) household_invites beholdt sin opprinnelige "mine invitasjoner"-policy fra
--    0003 (for all using (household_id in my_household_ids())) etter at 0015
--    la til gjestetilgang. Siden en "for all"-policy uten egen WITH CHECK
--    bruker USING-uttrykket som sjekk også for INSERT, og my_household_ids()
--    ikke skiller på household_role, kunne en gjest omgå is_full_member()-
--    sjekken i create_invite() ved å sette inn en invitasjonsrad direkte via
--    klienten — og dermed selv utstede en 'medlem'-invitasjon, stikk i strid
--    med hele poenget med gjesterollen.
--
-- 2) notifications sin INSERT-policy sjekket kun is_member(household_id), uten
--    å kreve at member_id faktisk tilhører den husstanden. Et hvilket som helst
--    medlem (inkl. gjester) kunne dermed sette inn et varsel adressert til et
--    hvilket som helst annet medlem i husstanden.

-- ---------- household_invites: rolle-bevisste policyer ----------
drop policy if exists "mine invitasjoner" on household_invites;

drop policy if exists "Medlemmer ser invitasjoner" on household_invites;
create policy "Medlemmer ser invitasjoner" on household_invites
  for select using (household_id in (select my_household_ids()));

drop policy if exists "Fullverdige medlemmer oppretter invitasjoner" on household_invites;
create policy "Fullverdige medlemmer oppretter invitasjoner" on household_invites
  for insert with check (household_id in (select my_full_access_household_ids()));

drop policy if exists "Fullverdige medlemmer oppdaterer invitasjoner" on household_invites;
create policy "Fullverdige medlemmer oppdaterer invitasjoner" on household_invites
  for update using (household_id in (select my_full_access_household_ids()))
  with check (household_id in (select my_full_access_household_ids()));

drop policy if exists "Fullverdige medlemmer sletter invitasjoner" on household_invites;
create policy "Fullverdige medlemmer sletter invitasjoner" on household_invites
  for delete using (household_id in (select my_full_access_household_ids()));

-- ---------- notifications: member_id må tilhøre household_id ----------
drop policy if exists "Household members insert notifications" on notifications;
create policy "Household members insert notifications" on notifications
  for insert with check (
    is_member(household_id)
    and exists (
      select 1 from members
      where id = notifications.member_id and household_id = notifications.household_id
    )
  );

-- ===== 0026_kalenderlenke.sql =====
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

-- ===== 0027_varsler.sql =====
-- =====================================================================
-- 0027 – varsler som kommer selv om appen er lukket
--   * hver telefon velger selv hva den vil ha
--   * faste avtaler får ett varsel per gang, ikke ett for hele serien
--   * nøklene ligger i Supabase Vault og kan bare leses av tjeneren
-- Selve tidsplanen settes i supabase/tidsplan.sql, for den trenger appens adresse.
-- =====================================================================

alter table public.push_subscriptions
  add column if not exists avtaler boolean not null default true,
  add column if not exists dagen   boolean not null default true;
create index if not exists push_subscriptions_bruker_idx on public.push_subscriptions (auth_user_id);

alter table public.notifications add column if not exists forekomst timestamptz;
drop index if exists public.notifications_dedup_idx;
create unique index notifications_dedup_idx on public.notifications (member_id, type, ref_id, forekomst);

-- Henter en hemmelighet fra Vault. Med p_lag lages den hvis den mangler.
create or replace function public.heim_hemmelighet(p_navn text, p_lag boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  select decrypted_secret into v from vault.decrypted_secrets where name = p_navn;
  if v is null and p_lag then
    perform pg_advisory_xact_lock(hashtext(p_navn));
    select decrypted_secret into v from vault.decrypted_secrets where name = p_navn;
    if v is null then
      v := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
      perform vault.create_secret(v, p_navn);
    end if;
  end if;
  return v;
end; $$;

-- Det tjeneren trenger for å sende varsler.
create or replace function public.varselnokler()
returns table (utloser text, offentlig text, privat text) language sql security definer set search_path = '' as $$
  select public.heim_hemmelighet('heim_utloser', true), public.heim_hemmelighet('heim_vapid_offentlig'), public.heim_hemmelighet('heim_vapid_privat');
$$;

-- Lagrer nøkkelparet første gang. Finnes det et fra før, beholdes det, ellers slutter alle telefoner å få varsler.
create or replace function public.lagre_varselnokler(p_offentlig text, p_privat text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('heim_vapid'));
  if public.heim_hemmelighet('heim_vapid_privat') is null then
    perform vault.create_secret(p_offentlig, 'heim_vapid_offentlig');
    perform vault.create_secret(p_privat, 'heim_vapid_privat');
  end if;
end; $$;

-- Kalles av tidsplanen hvert femte minutt. Rydder bort varsler eldre enn 30 dager, og vekker appen når noen har slått på varsler.
create or replace function public.send_varsler(p_adresse text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.notifications where created_at < now() - interval '30 days';
  if not exists (select 1 from public.push_subscriptions) then return; end if;
  perform net.http_post(
    url := p_adresse || '/api/varsler/send',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || public.heim_hemmelighet('heim_utloser', true)),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end; $$;

revoke all on function public.heim_hemmelighet(text, boolean), public.varselnokler(), public.lagre_varselnokler(text, text), public.send_varsler(text) from public, anon, authenticated;
grant execute on function public.varselnokler(), public.lagre_varselnokler(text, text) to service_role;
revoke all on function public.heim_hemmelighet(text, boolean), public.send_varsler(text) from service_role;

-- ===== 0028_kalenderfeil.sql =====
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

-- ===== 0029_en_gang.sql =====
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

commit;
