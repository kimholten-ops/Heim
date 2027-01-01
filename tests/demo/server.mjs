// En liten etterligning av Supabase med den oppdiktede familien Ugleberg, så hele appen kan prøves
// uten database, uten nett og uten ekte opplysninger. Alt ligger i minnet og er borte når den stoppes.
//
//   npm run demo:data          (denne, på port 54321)
//   npm run demo               (appen på port 3000 mot denne)
//   Logg inn med hvilken som helst e-post og passord.
//   DEMO=tom gir en familie uten innhold, DEMO=gjest logger inn som gjest, DEMO=gjest2 har en gjest i familien, DEMO=ny er en bruker uten familie.
import http from "node:http";
import { randomUUID } from "node:crypto";
import webpush from "web-push";

const PORT = Number(process.env.PORT_DATA) || 54321;
const par = webpush.generateVAPIDKeys();   // nye for hver gang, så varsler kan slås på i demoen
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const H = id(1), BRUKER = id(99);
const [TURID, RAGNAR, PERNILLE, SANDER] = [11, 12, 13, 14].map(id);
const naa = () => new Date().toISOString();
const dag = (n, kl = "00:00:00") => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); const [h, m, s] = kl.split(":").map(Number); d.setHours(h, m, s || 0); return d; };
const isoDag = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const man = -((new Date().getDay() + 6) % 7);

const GJENTAS = ["none", "daily", "weekly", "biweekly", "monthly", "yearly"];   // som i databasen
let nr = 200;
const db = {
  profiles: [{ id: BRUKER, display_name: "Turid Ugleberg", active_household_id: H }],
  households: [{ id: H, name: "Familien Ugleberg" }],
  members: [["Turid", "adult", TURID, BRUKER], ["Ragnar", "adult", RAGNAR, null], ["Pernille", "child", PERNILLE, null], ["Sander", "child", SANDER, null]]
    .map(([name, role, i, auth_user_id], n) => ({ id: i, household_id: H, auth_user_id, name, role, color: "#0d9488", can_login: role === "adult", household_role: "medlem", created_at: dag(-90 + n).toISOString() })),
  events: [], event_members: [], meals: [], recipes: [], lists: [{ id: id(40), household_id: H, name: "Handleliste", type: "shopping", created_at: naa() }], list_items: [],
  todo_lists: [{ id: id(21), household_id: H, name: "Hjemme", icon: "", color: "#15324d", created_at: naa() }], todos: [], todo_rotations: [],
  notifications: [], calendar_feeds: [], calendar_imports: [], push_subscriptions: [], household_invites: [],
};
// En enkel utgave av funksjonene i 0029_en_gang.sql. De ekte prøves i tests/database.test.ts.
const norskDag = (t) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }).format(new Date(t));
const dagenFoer = (d) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10);
function lagreAvtale(p) {
  if (!GJENTAS.includes(p.p_recurrence)) throw new Error("events_recurrence_check");
  const e = p.p_id ? db.events.find((x) => x.id === p.p_id) : { id: randomUUID(), household_id: p.p_household_id, import_id: null, serie_id: null, serie_dag: null, unntak: [], color: "", created_at: naa() };
  if (!p.p_id) db.events.push(e);
  Object.assign(e, { title: p.p_title, start_at: p.p_start, end_at: p.p_end, all_day: p.p_all_day, location: p.p_location, recurrence: p.p_recurrence, slutter: p.p_recurrence === "none" ? null : p.p_slutter ?? null });
  db.event_members = [...db.event_members.filter((x) => x.event_id !== e.id), ...p.p_members.map((member_id) => ({ event_id: e.id, member_id }))];
  return e.id;
}
const serie = (p) => { const s = db.events.find((x) => x.id === p.p_id && x.recurrence !== "none"); if (!s) throw new Error("Fant ikke avtalen"); return s; };
function endreGang(p) {
  const s = serie(p), felt = { ...p, p_household_id: s.household_id, p_recurrence: p.p_recurrence ?? "none" };
  if (s.unntak.includes(p.p_dag)) throw new Error("Denne gangen er alt endret");
  if (!p.p_resten) { s.unntak = [...s.unntak, p.p_dag]; const e = lagreAvtale({ ...felt, p_id: null, p_recurrence: "none" }); Object.assign(db.events.find((x) => x.id === e), { serie_id: s.id, serie_dag: p.p_dag }); return e; }
  if (p.p_dag <= norskDag(s.start_at)) return lagreAvtale(felt);
  const ny = lagreAvtale({ ...felt, p_id: null });
  db.events.find((x) => x.id === ny).unntak = s.unntak.filter((d) => d >= p.p_dag);
  for (const e of db.events) if (e.serie_id === s.id && e.serie_dag >= p.p_dag) e.serie_id = ny;
  Object.assign(s, { slutter: dagenFoer(p.p_dag), unntak: s.unntak.filter((d) => d < p.p_dag) });
  return ny;
}
function avlysGang(p) {
  const s = serie(p);
  if (!p.p_resten) s.unntak = [...new Set([...s.unntak, p.p_dag])];
  else if (p.p_dag <= norskDag(s.start_at)) db.events = db.events.filter((e) => e.id !== s.id && e.serie_id !== s.id);
  else { db.events = db.events.filter((e) => !(e.serie_id === s.id && e.serie_dag >= p.p_dag)); Object.assign(s, { slutter: dagenFoer(p.p_dag), unntak: s.unntak.filter((d) => d < p.p_dag) }); }
}
function angreAvlysning(p) { const s = serie(p); s.unntak = s.unntak.filter((d) => d !== p.p_dag); }
function avtale(n, title, fra, til, folk, location = null, recurrence = "none") {
  const e = id(nr++);
  db.events.push({ id: e, household_id: H, title, start_at: dag(n, fra ?? "00:00:00").toISOString(), end_at: dag(n, til ?? "23:59:59").toISOString(), all_day: !fra, location, recurrence, import_id: null, serie_id: null, serie_dag: null, slutter: null, unntak: [], color: "", created_at: naa() });
  for (const member_id of folk) db.event_members.push({ event_id: e, member_id });
}
avtale(man, "Svømming med klassen", "08:45", "10:15", [PERNILLE], "Uglebadet", "weekly");
avtale(man + 1, "Korpsøvelse", "18:00", "19:30", [PERNILLE], "Skolen", "weekly");
avtale(man + 2, "Fotball", "17:30", "18:45", [SANDER], "Ugleåsen", "weekly");
avtale(man + 2, "Foreldremøte", "18:00", "19:30", [TURID], "Skolen");
avtale(man + 3, "Hente pakke på posten", "16:00", "16:30", [RAGNAR]);
avtale(man + 5, "Skitur", "11:00", "15:00", [TURID, RAGNAR, PERNILLE, SANDER], "Uglemarka");
avtale(man + 6, "Besøk hos farmor", "13:00", "16:00", [TURID, RAGNAR, PERNILLE, SANDER]);
avtale(0, "Tannlege", "13:15", "14:00", [SANDER], "Tannklinikken");
avtale(0, "Bursdag hos Ella", "17:00", "19:30", [PERNILLE], "Storgata 4");
avtale(1, "Utedag i barnehagen", null, null, [SANDER]);
// Ferier over flere dager, og dager der begge barna skal noe
const ferie = (n, dager, title, folk) => { avtale(n, title, null, null, folk); db.events.at(-1).end_at = dag(n + dager - 1, "23:59:59").toISOString(); };
ferie(man + 10, 9, "Vinterferie", [PERNILLE, SANDER]);
ferie(man + 12, 3, "Hyttetur", [RAGNAR]);
avtale(man + 7, "Håndballtrening", "16:00", "17:00", [PERNILLE], "Ugleskolen", "weekly");
avtale(man + 7, "Håndballtrening", "16:00", "17:30", [SANDER], "Uglehallen", "weekly");
avtale(man + 7, "Kjøre til trening", "15:30", "15:45", [TURID]);
avtale(man + 8, "Vaskedag", "17:00", "18:00", [], null, "biweekly");
const oppskrift = (title, min, ingredients, body) => { const r = { id: id(nr++), household_id: H, title, body, url: null, image_url: null, servings: 4, total_time_minutes: min, ingredients, times_used: 3, created_at: naa() }; db.recipes.push(r); return r.id; };
const I = (amount, unit, name) => ({ amount, unit, name });
const pannekaker = oppskrift("Pannekaker", 30, [I("5", "dl", "melk"), I("3", "dl", "hvetemel"), I("4", "", "egg"), I("1", "ts", "salt")], "1. Visp sammen melk, mel og salt.\n2. Ha i eggene, og la røra hvile.\n3. Stek i smør.");
const taco = oppskrift("Taco", 25, [I("400", "g", "kjøttdeig"), I("1", "", "agurk"), I("2", "", "tomater"), I("1", "pk", "lefser")], null);
const fisk = oppskrift("Fiskegrateng", 50, [I("600", "g", "torsk"), I("4", "dl", "melk"), I("200", "g", "makaroni")], null);
const suppe = oppskrift("Grønnsaksuppe", 40, [I("4", "", "gulrøtter"), I("1", "", "kålrot"), I("1", "", "purre")], null);
for (const [n, title, recipe_id, cook_id] of [[man, "Fiskegrateng", fisk, RAGNAR], [man + 1, "Grønnsaksuppe", suppe, TURID], [man + 2, "Pølser", null, RAGNAR], [man + 4, "Taco", taco, TURID], [man + 5, "Pannekaker", pannekaker, PERNILLE]])
  if (n !== 0 || true) db.meals.push({ id: id(nr++), household_id: H, date: isoDag(dag(n)), title, recipe_id, cook_id, notes: null, created_at: naa() });
if (!db.meals.some((m) => m.date === isoDag(new Date()))) db.meals.push({ id: id(nr++), household_id: H, date: isoDag(new Date()), title: "Pizza", recipe_id: null, cook_id: RAGNAR, notes: null, created_at: naa() });
for (const [n, t] of ["Melk", "Grovbrød", "Gulrøtter", "Lyspære til gangen", "Bananer", "Tannkrem"].entries()) db.list_items.push({ id: id(nr++), list_id: id(40), text: t, done: n > 3, created_at: dag(-1, `10:0${n}:00`).toISOString() });
const gjor = (title, n, assigned_to, rotation_id = null) => db.todos.push({ id: id(nr++), todo_list_id: id(21), household_id: H, title, due_date: n === null ? null : isoDag(dag(n)), assigned_to, completed: false, priority: "normal", rotation_id, created_at: naa() });
gjor("Levere bøker på biblioteket", -2, PERNILLE); gjor("Ta ut søppelet", 0, RAGNAR); gjor("Brette klær", 0, TURID);
gjor("Betale korpskontingenten", 2, TURID); gjor("Bestille time til dekkskift", 9, RAGNAR); gjor("Støvsuge bilen", null, null);
if (process.env.DEMO === "gjest2") db.members.push({ id: id(15), household_id: H, auth_user_id: id(98), name: "Solveig", role: "adult", color: "#0d9488", can_login: true, household_role: "gjest", created_at: naa() });
db.todo_rotations.push({ id: id(31), household_id: H, todo_list_id: id(21), title: "Tømme oppvaskmaskinen", member_order: [PERNILLE, RAGNAR, TURID], current_index: 0, frequency: "daily", next_due: isoDag(new Date()), active: true, created_at: naa() });

const { DEMO } = process.env;
if (DEMO === "tom") for (const t of ["events", "event_members", "meals", "recipes", "lists", "list_items", "todo_lists", "todos", "todo_rotations"]) db[t] = [];
if (DEMO === "gjest") db.members[0].household_role = "gjest";
if (DEMO === "ny") { db.profiles[0].active_household_id = null; db.members = []; db.households = []; }

const bruker = { id: BRUKER, aud: "authenticated", role: "authenticated", email: "turid@example.com", app_metadata: {}, user_metadata: { name: "Turid" }, created_at: naa() };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function okt() {
  const exp = Math.floor(Date.now() / 1000) + 86_400;
  return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: BRUKER, exp, role: "authenticated", aud: "authenticated" })}.demo`, token_type: "bearer", expires_in: 86_400, expires_at: exp, refresh_token: "demo", user: bruker };
}

const KOBLING = { event_members: ["event_members", (r, x) => x.event_id === r.id], list_items: ["list_items", (r, x) => x.list_id === r.id] };
function velg(rad, select) {
  const ut = { ...rad };
  for (const [, navn] of (select ?? "").matchAll(/(\w+)\(/g)) {
    if (KOBLING[navn]) ut[navn] = db[navn].filter((x) => KOBLING[navn][1](rad, x));
    if (navn === "recipes") ut.recipes = db.recipes.find((x) => x.id === rad.recipe_id) ?? null;
  }
  return ut;
}
function tid(a, b) { return /^\d{4}-\d\d-\d\dT/.test(a) && /^\d{4}-\d\d-\d\dT/.test(b) ? [Date.parse(a), Date.parse(b)] : [a, b]; }
function filtre(q) {
  const f = [];
  for (const [k, v] of q) {
    if (["select", "order", "limit", "offset", "columns", "on_conflict", "or"].includes(k)) continue;
    const [, op, rest] = /^(not\.\w+|\w+)\.(.*)$/s.exec(v) ?? [];
    f.push((r) => {
      const a = r[k];
      if (op === "eq") return String(a) === rest;
      if (op === "neq") return String(a) !== rest;
      if (op === "is") return rest === "null" ? a == null : String(a) === rest;
      if (op === "in") return rest.slice(1, -1).split(",").map((x) => x.replace(/^"|"$/g, "")).includes(String(a));
      if (a == null) return false;
      const [x, y] = tid(String(a), rest);
      return op === "gte" ? x >= y : op === "lte" ? x <= y : op === "gt" ? x > y : op === "lt" ? x < y : true;
    });
  }
  return (r) => f.every((g) => g(r));
}

http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://localhost:${PORT}`);
  const svar = (kode, data) => { res.writeHead(kode, { "content-type": "application/json", "access-control-allow-origin": req.headers.origin ?? "*", "access-control-allow-headers": "*, authorization, apikey, content-type, prefer, x-client-info, accept-profile, content-profile, x-supabase-api-version, x-retry-count", "access-control-allow-methods": "*, PATCH, DELETE", "access-control-expose-headers": "*" }); res.end(data === undefined ? "" : JSON.stringify(data)); };
  if (req.method === "OPTIONS") return svar(200);
  let kropp = ""; for await (const c of req) kropp += c;
  const inn = kropp ? JSON.parse(kropp) : null;

  if (u.pathname === "/auth/v1/user") return req.headers.authorization?.endsWith(".demo") ? svar(200, bruker) : svar(401, { message: "ikke innlogget" });
  if (u.pathname.startsWith("/auth/v1/logout")) return svar(204);
  if (u.pathname.startsWith("/auth/v1/")) return inn?.password === "feil" ? svar(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" }) : svar(200, okt());

  const rpc = /^\/rest\/v1\/rpc\/(\w+)/.exec(u.pathname)?.[1];
  if (rpc) {
    if (rpc === "add_child") db.members.push({ id: randomUUID(), household_id: H, auth_user_id: null, name: inn.p_name, role: "child", color: inn.p_color, can_login: false, household_role: "medlem", created_at: naa() });
    const serieRpc = { lagre_avtale: lagreAvtale, endre_gang: endreGang, avlys_gang: avlysGang, angre_avlysning: angreAvlysning }[rpc];
    if (serieRpc) { try { return svar(200, serieRpc(inn) ?? null); } catch (e) { return svar(400, { code: "P0001", message: e.message }); } }
    if (rpc === "rename_member") db.members.find((m) => m.id === inn.p_member_id).name = inn.p_name;
    return svar(200, { create_invite: "UGLE27", create_calendar_feed: "demo", check_rate_limit: true, varselnokler: [{ utloser: "demo".repeat(16), offentlig: par.publicKey, privat: par.privateKey }] }[rpc] ?? null);
  }
  const tabell = /^\/rest\/v1\/(\w+)/.exec(u.pathname)?.[1];
  if (!tabell || !db[tabell]) return svar(404, { message: "finnes ikke" });
  const passer = filtre(u.searchParams), en = (req.headers.accept ?? "").includes("vnd.pgrst.object"), tilbake = (req.headers.prefer ?? "").includes("return=representation");
  let rader;
  if (req.method === "GET" || req.method === "HEAD") {
    rader = db[tabell].filter(passer);
    for (const o of (u.searchParams.get("order") ?? "").split(",").filter(Boolean).reverse()) {
      const [k, retning] = o.split("."); rader = [...rader].sort((a, b) => (a[k] == null ? 1 : b[k] == null ? -1 : a[k] < b[k] ? -1 : a[k] > b[k] ? 1 : 0) * (retning === "desc" ? -1 : 1));
    }
    const fra = Number(u.searchParams.get("offset")) || 0;
    if (u.searchParams.get("limit")) rader = rader.slice(fra, fra + Number(u.searchParams.get("limit")));
  } else if (req.method === "POST") {
    rader = [inn].flat().map((x) => ({ id: randomUUID(), created_at: naa(), ...(tabell === "todos" ? { completed: false, due_date: null, assigned_to: null, rotation_id: null } : {}), ...(tabell === "list_items" ? { done: false } : {}), ...(tabell === "todo_rotations" ? { current_index: 0, active: true } : {}), ...(tabell === "push_subscriptions" ? { avtaler: true, dagen: true } : {}), ...x }));
    if (tabell === "todos" && rader.some((r) => r.rotation_id && db.todos.some((t) => t.rotation_id === r.rotation_id && t.due_date === r.due_date))) return svar(409, { code: "23505", message: "finnes" });
    const like = u.searchParams.get("on_conflict")?.split(",");
    for (const r of rader) {
      const fins = like && db[tabell].find((x) => like.every((k) => x[k] === r[k]));
      if (fins) Object.assign(fins, r, { id: fins.id }); else db[tabell].push(r);
    }
  } else if (req.method === "PATCH") { rader = db[tabell].filter(passer); rader.forEach((r) => Object.assign(r, inn));
  } else if (req.method === "DELETE") { rader = db[tabell].filter(passer); db[tabell] = db[tabell].filter((r) => !rader.includes(r) && !(r.serie_id && rader.some((x) => x.id === r.serie_id))); }
  if (req.method !== "GET" && !tilbake) return svar(req.method === "POST" ? 201 : 204);
  const ut = rader.map((r) => velg(r, u.searchParams.get("select")));
  if (!en) return svar(200, ut);
  return ut.length ? svar(200, ut[0]) : svar(406, { code: "PGRST116", details: "The result contains 0 rows", message: "0 rows" });
}).listen(PORT, () => console.log(`Familien Ugleberg venter på http://localhost:${PORT}`));
