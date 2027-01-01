// Prøver databaseoppsettet i en ekte Postgres (PGlite, i minnet): at det kan kjøres på en tom database,
// og at hver familie bare ser sitt eget.
import test, { before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

// Det Supabase har fra før i et nytt prosjekt
const SUPABASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create publication supabase_realtime;
create schema vault; create table vault.decrypted_secrets (name text unique, decrypted_secret text);
create function vault.create_secret(s text, n text default null) returns uuid language sql as $$ insert into vault.decrypted_secrets values (n, s) returning gen_random_uuid() $$;
create schema net; create table net.sendt (url text, headers jsonb);
create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as $$ insert into net.sendt values (url, headers) returning 1::bigint $$;
grant usage on schema public, auth to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;`;

const db = new PGlite({ extensions: { pgcrypto } });
const bruker: Record<string, string> = {};
type Rad = Record<string, unknown>;

/** Kjører en spørring som en innlogget bruker, slik appen gjør gjennom Supabase. */
async function som(navn: string | null, sql: string, verdier: unknown[] = []): Promise<Rad[]> {
  return db.transaction(async (t) => {
    await t.query("select set_config('request.jwt.claim.sub', $1, true)", [navn ? bruker[navn] : ""]);
    await t.exec(`set local role ${navn ? "authenticated" : "anon"}`);
    return (await t.query<Rad>(sql, verdier)).rows;
  });
}
const nekter = (navn: string | null, sql: string, verdier?: unknown[]) => assert.rejects(som(navn, sql, verdier), Error, sql);
const antall = async (navn: string | null, tabell: string) => Number((await som(navn, `select count(*) n from ${tabell}`))[0].n);

let hus = "";
before(async () => {
  await db.exec(SUPABASE);
  await db.exec(readFileSync("supabase/ny-database.sql", "utf8"));
  for (const navn of ["Turid", "Ragnar", "Solveig", "Fremmed"]) {
    const { rows } = await db.query<{ id: string }>("insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id", [`${navn.toLowerCase()}@example.com`, { display_name: navn }]);
    bruker[navn] = rows[0].id;
  }
  await som("Turid", "select create_household('Familien Ugleberg')");
  hus = String((await som("Turid", "select active_household_id h from profiles"))[0].h);
  await som("Turid", "select add_child('Pernille', '#15324d')");
  const medlem = String((await som("Turid", "select create_invite(168, 'medlem') k"))[0].k);
  await som("Ragnar", "select join_household($1)", [medlem]);
  const gjest = String((await som("Turid", "select create_invite(168, 'gjest') k"))[0].k);
  await som("Solveig", "select join_household($1)", [gjest]);
  await som("Fremmed", "select create_household('Naboen')");
  await nekter("Fremmed", "select join_household($1)", [medlem]);   // koden er brukt
});

test("alle tabeller har radnivå-sikkerhet", async () => {
  const { rows } = await db.query<{ relname: string }>("select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where nspname = 'public' and relkind = 'r' and not relrowsecurity");
  assert.deepEqual(rows.map((r) => r.relname), []);
});

test("familien ser de samme medlemmene, avtalene, middagene og listene", async () => {
  const [pernille] = await som("Turid", "select id from members where name = 'Pernille' and household_id = $1", [hus]);
  const [avtale] = await som("Turid", "insert into events (household_id, title, start_at, end_at, all_day, recurrence) values ($1, 'Tannlege', now(), now(), false, 'none') returning id", [hus]);
  await som("Turid", "insert into event_members (event_id, member_id) values ($1, $2)", [avtale.id, pernille.id]);
  const [rett] = await som("Ragnar", "insert into recipes (household_id, title, ingredients, times_used) values ($1, 'Taco', '[]', 0) returning id", [hus]);
  await som("Ragnar", "insert into meals (household_id, date, title, recipe_id, cook_id) values ($1, '2027-01-01', 'Taco', $2, $3)", [hus, rett.id, pernille.id]);
  const [liste] = await som("Turid", "insert into lists (household_id, name, type) values ($1, 'Handleliste', 'shopping') returning id", [hus]);
  await som("Ragnar", "insert into list_items (list_id, text) values ($1, 'Melk')", [liste.id]);
  const [gjoremal] = await som("Turid", "insert into todo_lists (household_id, name, icon, color) values ($1, 'Hjemme', '', '#15324d') returning id", [hus]);
  await som("Turid", "insert into todos (todo_list_id, household_id, title, assigned_to) values ($1, $2, 'Ta ut søppelet', $3)", [gjoremal.id, hus, pernille.id]);
  await som("Ragnar", "update todos set completed = true, completed_at = now() where title = 'Ta ut søppelet'");
  await som("Turid", "insert into todo_rotations (household_id, todo_list_id, title, member_order, frequency, next_due) values ($1, $2, 'Oppvask', $3, 'daily', '2027-01-01')", [hus, gjoremal.id, [pernille.id]]);
  for (const navn of ["Turid", "Ragnar"]) for (const t of ["events", "event_members", "meals", "recipes", "list_items", "todos", "todo_rotations"]) assert.equal(await antall(navn, t), 1, `${navn} ${t}`);
  assert.equal((await som("Turid", "select completed from todos"))[0].completed, true);
  const navn = (await som("Ragnar", "select name from members where household_id = $1 order by name", [hus])).map((r) => r.name);
  assert.deepEqual(navn, ["Pernille", "Ragnar", "Solveig", "Turid"]);
});

test("en annen familie og en som ikke er logget inn, ser ingenting", async () => {
  const TABELLER = ["events", "event_members", "meals", "recipes", "lists", "list_items", "todo_lists", "todos", "todo_rotations"];
  for (const t of TABELLER) {
    assert.equal(await antall(null, t), 0, `anonym ${t}`);
    if (t !== "lists") assert.equal(await antall("Fremmed", t), 0, t);
  }
  assert.equal((await som("Fremmed", "select 1 from lists where household_id = $1", [hus])).length, 0);   // har bare sin egen
  assert.equal((await som("Fremmed", "select 1 from members where household_id = $1", [hus])).length, 0);
  assert.equal((await som("Fremmed", "select 1 from households where id = $1", [hus])).length, 0);
  assert.equal((await som("Fremmed", "select 1 from household_invites where household_id = $1", [hus])).length, 0);
  await nekter("Fremmed", "insert into events (household_id, title, start_at, end_at) values ($1, 'x', now(), now())", [hus]);
  await nekter("Fremmed", "insert into todos (todo_list_id, household_id, title) select gen_random_uuid(), $1, 'x'", [hus]);
  await nekter("Fremmed", "insert into members (household_id, auth_user_id, name, role) values ($1, auth.uid(), 'Snik', 'adult')", [hus]);
  await som("Fremmed", "select set_active_household($1)", [hus]).catch(() => null);
  assert.equal(await antall("Fremmed", "events"), 0, "kan ikke bytte til en familie en ikke er med i");
  assert.equal((await som("Fremmed", "update events set title = 'x' returning id")).length, 0);
  assert.equal((await som("Fremmed", "delete from events returning id")).length, 0);
});

test("en gjest ser kalenderen, men kan ikke invitere eller gjøre seg til medlem", async () => {
  assert.equal(await antall("Solveig", "events"), 1);
  await nekter("Solveig", "select create_invite(168, 'medlem')");
  await nekter("Solveig", "insert into household_invites (household_id, code, household_role, expires_at) values ($1, 'SNIK1234', 'medlem', now() + interval '1 day')", [hus]);
  await nekter("Solveig", "insert into lists (household_id, name, type) values ($1, 'x', 'shopping')", [hus]);
  await som("Solveig", "update members set household_role = 'medlem' where auth_user_id = auth.uid()").catch(() => null);
  const { rows } = await db.query<{ household_role: string }>("select household_role from members where auth_user_id = $1 and household_id = $2", [bruker.Solveig, hus]);
  assert.equal(rows[0].household_role, "gjest");
});

test("kalenderlenken gir bare avtalene, og slutter å virke når den trekkes tilbake", async () => {
  const token = String((await som("Turid", "select create_calendar_feed('Heim-kalender') t"))[0].t);
  assert.ok(token.length >= 20);
  const hent = () => som(null, "select * from get_feed_events($1)", [token]);
  assert.deepEqual((await hent()).map((r) => r.title), ["Tannlege"]);
  assert.equal((await som(null, "select * from get_feed_events('feil')")).length, 0);
  await nekter("Solveig", "select create_calendar_feed('x')");   // gjest
  await som("Turid", "update calendar_feeds set revoked_at = now() where token = $1", [token]);
  assert.equal((await hent().catch(() => [])).length, 0);
});

test("den som forlater familien, mister tilgangen", async () => {
  await som("Ragnar", "select leave_household($1)", [hus]);
  assert.equal(await antall("Ragnar", "events"), 0);
  assert.equal(await antall("Turid", "events"), 1);
});

test("varselnøklene lages én gang og kan bare leses av tjeneren", async () => {
  const somTjener = (sql: string) => db.transaction(async (t) => { await t.exec("set local role service_role"); return (await t.query<Rad>(sql)).rows; });
  const [foerst] = await somTjener("select * from varselnokler()");
  assert.match(String(foerst.utloser), /^[0-9a-f]{64}$/);
  assert.equal(foerst.privat, null);
  await somTjener("select lagre_varselnokler('off-1', 'priv-1')");
  await somTjener("select lagre_varselnokler('off-2', 'priv-2')");
  assert.deepEqual((await somTjener("select * from varselnokler()"))[0], { utloser: foerst.utloser, offentlig: "off-1", privat: "priv-1" });
  for (const navn of ["Turid", null]) for (const sql of ["select * from varselnokler()", "select lagre_varselnokler('a','b')", "select heim_hemmelighet('heim_utloser')", "select send_varsler('https://example.com')"]) await nekter(navn, sql);
  await assert.rejects(somTjener("select heim_hemmelighet('heim_vapid_privat')"));
});

test("tidsplanen vekker appen bare når noen har slått på varsler, og rydder gamle", async () => {
  const [m] = await som("Turid", "select id from members where auth_user_id = auth.uid()");
  await db.query("insert into notifications (household_id, member_id, title, created_at) values ($1, $2, 'gammelt', now() - interval '31 days')", [hus, m.id]);
  await db.query("select send_varsler('https://heim.example')");
  assert.equal((await db.query("select * from net.sendt")).rows.length, 0);
  assert.equal((await db.query("select * from notifications where title = 'gammelt'")).rows.length, 0);

  await som("Turid", "insert into push_subscriptions (endpoint, p256dh, auth_key) values ('https://web.push.apple.com/t', 'p', 'a')");
  await db.query("select send_varsler('https://heim.example')");
  const [kall] = (await db.query<{ url: string; headers: Record<string, string> }>("select * from net.sendt")).rows;
  assert.equal(kall.url, "https://heim.example/api/varsler/send");
  assert.match(kall.headers.Authorization, /^Bearer [0-9a-f]{64}$/);
});

test("hver telefon har egne valg, og bare eieren ser og endrer dem", async () => {
  await som("Turid", "update push_subscriptions set dagen = false where endpoint = 'https://web.push.apple.com/t'");
  assert.deepEqual(await som("Turid", "select avtaler, dagen from push_subscriptions"), [{ avtaler: true, dagen: false }]);
  assert.equal(await antall("Ragnar", "push_subscriptions"), 0);
  await som("Ragnar", "update push_subscriptions set avtaler = false");
  assert.equal((await som("Turid", "select avtaler from push_subscriptions"))[0].avtaler, true);
  await nekter("Ragnar", "insert into push_subscriptions (auth_user_id, endpoint, p256dh, auth_key) values ($1, 'https://web.push.apple.com/r', 'p', 'a')", [bruker.Turid]);
});

test("samme gang varsles én gang, men neste uke er en ny gang", async () => {
  const [m] = await som("Turid", "select id from members where auth_user_id = auth.uid()");
  const legg = async (forekomst: string) => (await db.query(`insert into notifications (household_id, member_id, type, title, ref_id, forekomst) values ($1, $2, 'avtale', 'Fotball', $1, $3)
    on conflict (member_id, type, ref_id, forekomst) do nothing returning id`, [hus, m.id, forekomst])).rows.length;
  assert.deepEqual([await legg("2027-02-01T17:30:00+01"), await legg("2027-02-01T17:30:00+01"), await legg("2027-02-08T17:30:00+01")], [1, 0, 1]);
});

// ---------- 0028 ----------
const LAGRE = "select lagre_avtale($1, $2, '2027-02-01T16:00Z', '2027-02-01T17:00Z', false, 'Hallen', $3, $4, $5) id";
const medlem = async (navn: string) => String((await som("Turid", "select id from members where household_id = $1 and name = $2", [hus, navn]))[0].id);

test("den som har forlatt familien, kan inviteres tilbake", async () => {
  await som("Ragnar", "select join_household($1)", [String((await som("Turid", "select create_invite(168, 'medlem') k"))[0].k)]);
  assert.ok(await antall("Ragnar", "events") > 0);
});

test("alle valgene for gjentakelse kan lagres", async () => {
  for (const r of ["none", "daily", "weekly", "biweekly", "monthly", "yearly"]) {
    const [{ id }] = await som("Turid", LAGRE, [hus, `Gjentas ${r}`, r, [], null]);
    await som("Turid", "delete from events where id = $1", [id]);
  }
  await nekter("Turid", LAGRE, [hus, "x", "av og til", [], null]);
});

test("avtalen og hvem den gjelder, lagres samlet eller ikke i det hele tatt", async () => {
  const pernille = await medlem("Pernille"), ragnar = await medlem("Ragnar");
  const [fremmed] = await som("Fremmed", "select id from members");
  const finnes = async () => Number((await som("Turid", "select count(*) n from events where title like 'Kamp%'"))[0].n);
  await nekter("Turid", LAGRE, [hus, "Kamp", "none", [pernille, fremmed.id], null]);
  assert.equal(await finnes(), 0, "en person utenfor familien stopper hele lagringen");

  const [{ id }] = await som("Turid", LAGRE, [hus, "Kamp", "none", [pernille, pernille], null]);
  const folk = async () => (await som("Turid", "select member_id from event_members where event_id = $1 order by 1", [id])).map((r) => r.member_id);
  assert.deepEqual(await folk(), [pernille]);
  await som("Ragnar", LAGRE, [hus, "Kamp borte", "weekly", [ragnar], id]);
  assert.deepEqual(await folk(), [ragnar]);
  await nekter("Turid", LAGRE, [hus, "Kamp feil", "none", [fremmed.id], id]);
  assert.deepEqual([(await som("Turid", "select title from events where id = $1", [id]))[0].title, await folk()], ["Kamp borte", [ragnar]], "en feil lar avtalen stå som før");

  await nekter("Fremmed", LAGRE, [hus, "Kamp snik", "none", [], null]);
  await nekter("Fremmed", LAGRE, [hus, "Kamp snik", "none", [], id]);
  await nekter(null, LAGRE, [hus, "Kamp snik", "none", [], null]);
  await som("Turid", "delete from events where id = $1", [id]);
});

test("en kalender med lenke kan hentes flere ganger uten at avtalene dobles", async () => {
  const [k] = await som("Turid", "insert into calendar_imports (household_id, label, source_url) values ($1, 'Skolen', 'https://example.com/a.ics') returning id", [hus]);
  const hent = (tittel: string) => som("Turid", "insert into events (household_id, title, start_at, end_at, import_id, external_uid) values ($1, $2, now(), now(), $3, 'a1') on conflict (import_id, external_uid) do update set title = excluded.title", [hus, tittel, k.id]);
  await hent("Planleggingsdag"); await hent("Planleggingsdag, ny dato");
  assert.deepEqual((await som("Ragnar", "select title from events where import_id = $1", [k.id])).map((r) => r.title), ["Planleggingsdag, ny dato"]);
  await nekter("Turid", LAGRE, [hus, "Endret her", "none", [], (await som("Turid", "select id from events where import_id = $1", [k.id]))[0].id]);
  await som("Turid", "delete from calendar_imports where id = $1", [k.id]);
  assert.equal((await som("Turid", "select 1 from events where import_id is not null")).length, 0);
});

test("åpne skjermer får én melding per lagring, og bare om egen familie", async () => {
  const tx = async (navn: string) => (await som(navn, "select tx from endringer where household_id = $1", [hus]))[0]?.tx;
  const foer = await tx("Turid");
  await som("Ragnar", "insert into events (household_id, title, start_at, end_at) select $1, 'Mange ' || n, now(), now() from generate_series(1, 300) n", [hus]);
  const etter = await tx("Solveig");   // gjesten følger også kalenderen
  assert.ok(Number(etter) > Number(foer));
  await som("Ragnar", "delete from events where title like 'Mange%'");
  assert.ok(Number(await tx("Turid")) > Number(etter), "sletting meldes også");
  assert.equal(await tx("Fremmed"), undefined);
  assert.equal((await som(null, "select 1 from endringer")).length, 0);
  await nekter("Turid", "insert into endringer (household_id) values ($1)", [hus]);
  await nekter("Turid", "select meld_endring()");
});

test("en gjest kan fjernes, og har ingen bakvei inn igjen", async () => {
  const gjestekode = String((await som("Turid", "select create_invite(168, 'gjest') k"))[0].k);
  await som("Turid", "select create_invite(168, 'medlem')");
  await som("Turid", "select create_calendar_feed('Heim-kalender')");
  await som("Turid", "insert into calendar_imports (household_id, label, source_url) values ($1, 'Skolen', 'https://example.com/hemmelig.ics')", [hus]);
  for (const t of ["household_invites", "calendar_feeds", "calendar_imports"]) {
    assert.ok(await antall("Turid", t) > 0, t);
    assert.equal(await antall("Solveig", t), 0, `gjesten ser ikke ${t}`);
  }
  await nekter("Solveig", "insert into calendar_feeds (household_id, token) values ($1, 'min-egen-bakvei-inn-i-kalenderen')", [hus]);
  assert.ok(await antall("Solveig", "events") > 0);

  const solveig = await medlem("Solveig");
  const [{ id }] = await som("Turid", LAGRE, [hus, "Barnevakt", "none", [solveig], null]);
  assert.equal((await som("Solveig", "delete from members where name = 'Turid' returning id")).length, 0, "gjesten kan ikke fjerne andre");
  assert.equal((await som("Turid", "delete from members where id = $1 and household_role = 'gjest' returning id", [solveig])).length, 1);
  for (const t of ["events", "event_members", "meals", "endringer", "households", "members"]) assert.equal(await antall("Solveig", t), 0, t);
  assert.equal((await som("Turid", "select 1 from events where id = $1", [id])).length, 1, "avtalen blir stående");
  await som("Solveig", "select join_household($1)", [gjestekode]);   // kan inviteres på nytt
  assert.ok(await antall("Solveig", "events") > 0);
});

test("en hel familie kan slettes", async () => {
  await som("Fremmed", "insert into events (household_id, title, start_at, end_at) select household_id, 'Noe', now(), now() from members");
  const [{ h }] = await som("Fremmed", "select active_household_id h from profiles");
  await db.query("delete from households where id = $1", [h]);
  assert.equal(Number((await db.query<{ n: number }>("select count(*) n from endringer where household_id = $1", [h])).rows[0].n), 0);
});

test("0028 kan kjøres en gang til", async () => { await db.exec(readFileSync("supabase/migrations/0028_kalenderfeil.sql", "utf8")); });
