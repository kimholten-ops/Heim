import test from "node:test";
import assert from "node:assert/strict";
import { lesKalender } from "@/lib/ics-import";
import { paaDag, flyttSlutt, type Hendelse } from "@/lib/hendelser";
import { addDay, fold, toDate } from "@/lib/ics";

const FRA = new Date("2027-01-01T00:00:00Z"), TIL = new Date("2028-01-01T00:00:00Z");
const fil = (...linjer: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:a1", "SUMMARY:Planleggingsdag", ...linjer, "END:VEVENT", "END:VCALENDAR"].join("\r\n");
const les = (...linjer: string[]) => lesKalender(fil(...linjer), FRA, TIL);

// Tjeneren går i UTC, mens testene ellers kjører i norsk tid. Svaret skal være det samme.
for (const sone of ["UTC", "Europe/Oslo"]) test(`kalenderfiler leses likt når maskinen går i ${sone}`, () => {
  const foer = process.env.TZ; process.env.TZ = sone;
  try {
    const [dag] = les("DTSTART;VALUE=DATE:20270201", "DTEND;VALUE=DATE:20270202");
    assert.deepEqual([dag.start_at, dag.end_at, dag.all_day], ["2027-01-31T23:00:00.000Z", "2027-02-01T22:59:59.000Z", true]);
    const [utenSlutt] = les("DTSTART;VALUE=DATE:20270517");
    assert.deepEqual([utenSlutt.start_at, utenSlutt.end_at], ["2027-05-16T22:00:00.000Z", "2027-05-17T21:59:59.000Z"]);
    const [ferie] = les("DTSTART;VALUE=DATE:20270222", "DTEND;VALUE=DATE:20270227");
    assert.equal(ferie.end_at, "2027-02-26T22:59:59.000Z");
    const [utenSone] = les("DTSTART:20270201T090000", "DTEND:20270201T103000");
    assert.deepEqual([utenSone.start_at, utenSone.end_at, utenSone.all_day], ["2027-02-01T08:00:00.000Z", "2027-02-01T09:30:00.000Z", false]);
    const [medSone] = les("DTSTART;TZID=Europe/Oslo:20270701T090000", "DTEND;TZID=Europe/Oslo:20270701T100000");
    assert.equal(medSone.start_at, "2027-07-01T07:00:00.000Z");
    const [london] = les("DTSTART;TZID=Europe/London:20270201T090000", "DTEND;TZID=Europe/London:20270201T100000");
    assert.equal(london.start_at, "2027-02-01T09:00:00.000Z");
    const [ukjent] = les("DTSTART;TZID=Skolens tid:20270201T090000", "DTEND;TZID=Skolens tid:20270201T100000");
    assert.equal(ukjent.start_at, "2027-02-01T08:00:00.000Z");
    const [utc] = les("DTSTART:20270201T090000Z", "DTEND:20270201T100000Z");
    assert.equal(utc.start_at, "2027-02-01T09:00:00.000Z");
    const serie = les("DTSTART:20270315T173000", "DTEND:20270315T183000", "RRULE:FREQ=WEEKLY;COUNT=3");
    assert.deepEqual(serie.map((r) => r.start_at), ["2027-03-15T16:30:00.000Z", "2027-03-22T16:30:00.000Z", "2027-03-29T15:30:00.000Z"]);
    assert.equal(new Set(serie.map((r) => r.external_uid)).size, 3);
    const gammel = les("DTSTART;VALUE=DATE:20200106", "RRULE:FREQ=DAILY");
    assert.equal(gammel.length, 365, "en gammel daglig serie når fram til i år");
  } finally { process.env.TZ = foer; }
});

test("en fil som gjentar seg hvert sekund, stopper av seg selv", () => {
  const start = Date.now();
  assert.equal(les("DTSTART:19700101T000000Z", "RRULE:FREQ=SECONDLY").length, 0);
  assert.ok(Date.now() - start < 5000);
});

test("en avtale som slutter ved midnatt, vises ikke dagen etter", () => {
  const h = (start_at: string, end_at: string) => [{ id: "1", title: "x", start_at, end_at, all_day: false, event_members: [] } as unknown as Hendelse];
  const paa = (a: Hendelse[], dag: string) => paaDag(a, new Date(`${dag}T12:00:00`)).length;
  const kveld = h("2027-02-01T21:00:00+01:00", "2027-02-02T00:00:00+01:00");
  assert.deepEqual([paa(kveld, "2027-02-01"), paa(kveld, "2027-02-02")], [1, 0]);
  const natt = h("2027-02-01T21:00:00+01:00", "2027-02-02T00:30:00+01:00");
  assert.equal(paa(natt, "2027-02-02"), 1);
  const punkt = h("2027-02-02T00:00:00+01:00", "2027-02-02T00:00:00+01:00");
  assert.deepEqual([paa(punkt, "2027-02-01"), paa(punkt, "2027-02-02")], [0, 1]);
});

test("ny starttid flytter sluttiden", () => {
  assert.equal(flyttSlutt("09:00", "10:30", "11:00"), "12:30");
  assert.equal(flyttSlutt("09:00", "10:30", "23:00"), "23:59");
  assert.equal(flyttSlutt("09:00", null, "11:00"), null);
  assert.equal(flyttSlutt("09:00", "10:30", null), null);
});

test("heldagsavtaler får riktig dag i telefonens kalender", () => {
  assert.equal(toDate("2027-05-16T22:00:00+00:00", true), "20270517");
  assert.equal(addDay("2027-05-17T21:59:59+00:00"), "20270518");
  assert.equal(addDay("2027-12-31T22:59:59+00:00"), "20280101");
});
test("linjer brytes etter byte og aldri midt i en bokstav", () => {
  const linje = "SUMMARY:" + "Bæsjeprøve på åpen økt 🎂 ".repeat(8), brutt = fold(linje);
  for (const d of brutt.split("\r\n")) assert.ok(Buffer.byteLength(d) <= 75 && d.isWellFormed());
  assert.equal(brutt.replace(/\r\n /g, ""), linje);
});

const kalender = (...h: string[][]) => lesKalender(["BEGIN:VCALENDAR", "VERSION:2.0", ...h.flatMap((l) => ["BEGIN:VEVENT", ...l, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n"), FRA, TIL);
const SERIE = ["UID:s1", "SUMMARY:Trening", "LOCATION:Hallen", "DTSTART:20270201T160000Z", "DTEND:20270201T170000Z", "RRULE:FREQ=WEEKLY;COUNT=3"];
const gang = (...l: string[]) => ["UID:s1", "RECURRENCE-ID:20270208T160000Z", "SUMMARY:Trening", "DTSTART:20270208T160000Z", "DTEND:20270208T170000Z", ...l];
const kort = (r: ReturnType<typeof kalender>) => r.map((x) => `${x.start_at.slice(0, 13)} ${x.title}`);

test("avlyste avtaler blir ikke med", () => {
  assert.deepEqual(kalender(["UID:e1", "STATUS:CANCELLED", "SUMMARY:Kamp", "DTSTART:20270203T160000Z"]), []);
  assert.deepEqual(kalender(["UID:e1", "STATUS:CONFIRMED", "SUMMARY:Kamp", "DTSTART:20270203T160000Z"]).length, 1);
  assert.deepEqual(kalender([...SERIE, "STATUS:CANCELLED"]), []);
  assert.deepEqual(kort(kalender(SERIE, gang("STATUS:CANCELLED"))), ["2027-02-01T16 Trening", "2027-02-15T16 Trening"]);
  assert.deepEqual(kort(kalender(gang("STATUS:CANCELLED"), SERIE)), ["2027-02-01T16 Trening", "2027-02-15T16 Trening"], "rekkefølgen i fila spiller ingen rolle");
});

test("en flyttet gang i en serie står ett sted, med det nye innholdet", () => {
  const ut = kalender(SERIE, ["UID:s1", "RECURRENCE-ID:20270208T160000Z", "SUMMARY:Trening ute", "LOCATION:Banen", "DTSTART:20270209T180000Z", "DTEND:20270209T190000Z"]);
  assert.deepEqual(kort(ut), ["2027-02-01T16 Trening", "2027-02-09T18 Trening ute", "2027-02-15T16 Trening"]);
  assert.deepEqual(ut.map((r) => r.location), ["Hallen", "Banen", "Hallen"]);
});

test("hver avtale har sin egen id, også når fila gjentar den", () => {
  const ut = kalender(["UID:e1", "SUMMARY:Gammel", "DTSTART:20270203T160000Z"], ["UID:e1", "SUMMARY:Ny", "DTSTART:20270204T160000Z"], gang(), SERIE);
  assert.equal(new Set(ut.map((r) => r.external_uid)).size, ut.length);
  assert.deepEqual(kort(ut).filter((x) => !x.includes("Trening")), ["2027-02-04T16 Ny"]);
  assert.equal(kalender(gang()).length, 1, "en endret gang uten serien er en vanlig avtale");
});
