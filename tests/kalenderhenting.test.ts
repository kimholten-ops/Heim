// Henter en kalender med lenke inn i den oppdiktede familien, og henter den på nytt når den er endret.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { syncCalendarImport } from "@/lib/calendar-import-sync";

const PORT = 54399, HUS = "00000000-0000-4000-8000-000000000001";
const db = createClient<Database>(`http://localhost:${PORT}`, "demo", { auth: { persistSession: false } });
let tjener: ChildProcess, kalender = "";
before(async () => {
  tjener = spawn("node", ["tests/demo/server.mjs"], { env: { ...process.env, PORT_DATA: String(PORT) }, stdio: "pipe" });
  await new Promise((klar) => tjener.stdout!.once("data", klar));
  kalender = (await db.from("calendar_imports").insert({ household_id: HUS, label: "Laget", source_url: "https://example.com/laget.ics" }).select("id").single()).data!.id;
});
after(() => { tjener.kill(); });

const dag = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");
const fil = (...h: [uid: string, tittel: string, om: number, ekstra?: string][]) => async () =>
  ["BEGIN:VCALENDAR", "VERSION:2.0", ...h.flatMap(([uid, tittel, om, ekstra]) => ["BEGIN:VEVENT", `UID:${uid}`, `SUMMARY:${tittel}`, `DTSTART:${dag(om)}T160000Z`, ...(ekstra ? [ekstra] : []), "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const titler = async () => (await db.from("events").select("title").eq("import_id", kalender).order("title")).data!.map((e) => e.title);
const status = async () => (await db.from("calendar_imports").select("last_error, last_synced_at, provd_at").eq("id", kalender).single()).data!;

test("avtalene kommer inn, endres og forsvinner når de avlyses", async () => {
  assert.deepEqual(await syncCalendarImport(db, kalender, fil(["a", "Trening", 3], ["b", "Kamp", 5])), { ok: true, count: 2 });
  assert.deepEqual(await titler(), ["Kamp", "Trening"]);
  await syncCalendarImport(db, kalender, fil(["a", "Trening i ny hall", 4], ["b", "Kamp", 5, "STATUS:CANCELLED"]));
  assert.deepEqual(await titler(), ["Trening i ny hall"]);
  const s = await status();
  assert.ok(s.last_synced_at && s.provd_at && !s.last_error);
});

test("svikter lenken, blir avtalene stående, og det står hva som er galt", async () => {
  await syncCalendarImport(db, kalender, async () => { throw new Error("fetch failed"); });
  assert.match((await status()).last_error!, /lenken fortsatt virker/);
  await syncCalendarImport(db, kalender, async () => "<html>Logg inn</html>");
  assert.match((await status()).last_error!, /fører ikke til en kalender/);
  assert.deepEqual(await titler(), ["Trening i ny hall"]);
});

test("store kalendere deles opp, og alt som er borte, ryddes", async () => {
  const mange = Array.from({ length: 1200 }, (_, n) => [`m${n}`, `Nr ${n}`, 2] as [string, string, number]);
  assert.deepEqual(await syncCalendarImport(db, kalender, fil(...mange)), { ok: true, count: 1200 });
  await syncCalendarImport(db, kalender, fil(["m7", "Nr 7", 2]));
  assert.deepEqual(await titler(), ["Nr 7"]);
});
