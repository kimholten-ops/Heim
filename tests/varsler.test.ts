import test from "node:test";
import assert from "node:assert/strict";
import { lagVarsler, mottakere, norskDag, type Avtale, type Familie } from "@/lib/varsler";
import { gyldigEndepunkt } from "@/lib/endepunkt";

const folk = [
  { id: "turid", name: "Turid Ugleberg", auth_user_id: "k1", household_role: "medlem" },
  { id: "ragnar", name: "Ragnar", auth_user_id: "k2", household_role: "medlem" },
  { id: "pernille", name: "Pernille", auth_user_id: null, household_role: "medlem" },
  { id: "sander", name: "Sander", auth_user_id: null, household_role: "medlem" },
  { id: "solveig", name: "Solveig", auth_user_id: "k3", household_role: "gjest" },
];
const avtale = (title: string, start: string, slutt: string, hvem: string[] = [], mer: Partial<Avtale> = {}): Avtale =>
  ({ id: title, title, start_at: new Date(start).toISOString(), end_at: new Date(slutt).toISOString(), all_day: false, location: null, recurrence: "none", event_members: hvem.map((member_id) => ({ member_id })), ...mer });
const familie = (avtaler: Avtale[], mer: Partial<Familie> = {}): Familie => ({ id: "hus", folk, avtaler, gjoremal: [], middag: null, ...mer });
const kort = (f: Familie, naa: string) => lagVarsler(f, new Date(naa)).map((v) => `${v.member_id}|${v.title}|${v.body}`);

// Tjeneren til Vercel går i UTC, mens testene ellers går i norsk tid. Svaret skal være det samme.
for (const sone of ["Europe/Oslo", "UTC", "America/New_York"]) {
  const ogsaa = (navn: string, prove: () => void) => test(`${navn} (${sone})`, () => {
    const foer = process.env.TZ;
    process.env.TZ = sone;
    try { prove(); } finally { process.env.TZ = foer; }
  });

  ogsaa("varsler en halvtime før, én gang, og ikke etter at avtalen har begynt", () => {
    const f = familie([avtale("Tannlege", "2027-02-01T13:15:00+01:00", "2027-02-01T14:00:00+01:00", ["turid"], { location: "Storgata 4" })]);
    assert.deepEqual(kort(f, "2027-02-01T12:44:00+01:00"), []);
    assert.deepEqual(kort(f, "2027-02-01T12:45:00+01:00"), ["turid|Tannlege|Begynner 13.15, Storgata 4"]);
    assert.deepEqual(kort(f, "2027-02-01T13:15:00+01:00"), []);
    const [a] = lagVarsler(f, new Date("2027-02-01T12:45:00+01:00")), [b] = lagVarsler(f, new Date("2027-02-01T13:10:00+01:00"));
    assert.equal(a.forekomst, b.forekomst);   // samme nøkkel, så databasen avviser det andre
  });

  ogsaa("faste avtaler varsles hver gang, til samme klokkeslett også etter at sommertiden begynner", () => {
    const f = familie([avtale("Fotball", "2027-03-22T17:30:00+01:00", "2027-03-22T18:45:00+01:00", ["ragnar"], { recurrence: "weekly" })]);
    const foer = lagVarsler(f, new Date("2027-03-22T17:05:00+01:00")), etter = lagVarsler(f, new Date("2027-03-29T17:05:00+02:00"));
    assert.equal(foer[0].body, "Begynner 17.30");
    assert.equal(etter[0].body, "Begynner 17.30");
    assert.equal(etter[0].forekomst, "2027-03-29T15:30:00.000Z");
    assert.notEqual(foer[0].forekomst, etter[0].forekomst);
  });

  ogsaa("det varsles ikke om en gang som er avlyst, eller etter siste dag", () => {
    const f = familie([avtale("Fotball", "2027-03-22T17:30:00+01:00", "2027-03-22T18:45:00+01:00", ["ragnar"], { recurrence: "weekly", unntak: ["2027-03-29"], slutter: "2027-04-05" })]);
    for (const [dag, antall] of [["2027-03-29", 0], ["2027-04-05", 1], ["2027-04-12", 0]] as const) {
      assert.equal(lagVarsler(f, new Date(`${dag}T17:05:00+02:00`)).length, antall, dag);
      assert.equal(lagVarsler(f, new Date(`${dag}T07:05:00+02:00`)).some((v) => v.body.includes("Fotball")), antall === 1, `${dag} om morgenen`);
    }
  });

  ogsaa("morgenmeldingen kommer kl. 7 på hverdager og kl. 9 i helgen", () => {
    const f = familie([
      avtale("Svømming", "2027-02-01T08:45:00+01:00", "2027-02-01T10:15:00+01:00", ["pernille"]),
      avtale("Planleggingsdag", "2027-02-01T00:00:00+01:00", "2027-02-01T23:59:59+01:00", [], { all_day: true }),
      avtale("Kino", "2027-02-02T18:00:00+01:00", "2027-02-02T20:00:00+01:00"),
      avtale("Skitur", "2027-02-06T11:00:00+01:00", "2027-02-06T15:00:00+01:00"),
    ], { middag: "Taco", gjoremal: [{ title: "Ta ut søppelet", due_date: "2027-02-01", assigned_to: "ragnar" }, { title: "Kjøpe gave", due_date: "2027-02-05", assigned_to: null }] });
    assert.deepEqual(kort(f, "2027-02-01T06:59:00+01:00"), []);
    assert.deepEqual(kort(f, "2027-02-01T07:00:00+01:00"), [
      "turid|Mandag 1. februar|Planleggingsdag\n08.45 Pernille: Svømming\nMiddag: Taco",
      "ragnar|Mandag 1. februar|Planleggingsdag\n08.45 Pernille: Svømming\nHusk: Ta ut søppelet\nMiddag: Taco",
      "solveig|Mandag 1. februar|Planleggingsdag\n08.45 Pernille: Svømming\nMiddag: Taco",
    ]);
    assert.deepEqual(kort(f, "2027-02-01T07:30:00+01:00"), []);
    assert.deepEqual(kort(f, "2027-02-06T07:10:00+01:00"), []);
    assert.equal(kort(f, "2027-02-06T09:10:00+01:00")[0], "turid|Lørdag 6. februar|11.00 Skitur\nHusk: Kjøpe gave\nMiddag: Taco");
    assert.equal(norskDag(new Date("2027-01-31T23:30:00Z")), "2027-02-01");
  });

  ogsaa("en dag uten avtaler og gjøremål gir ikke noe varsel", () => {
    assert.deepEqual(kort(familie([avtale("Kvelden før", "2027-01-31T20:00:00+01:00", "2027-02-01T00:00:00+01:00")], { middag: "Taco" }), "2027-02-01T07:05:00+01:00"), []);
  });
}

test("de voksne får beskjed om avtalene til barna, men ikke gjesten og ikke andres egne avtaler", () => {
  const hvem = (...ids: string[]) => mottakere(avtale("x", "2027-02-01T12:00Z", "2027-02-01T13:00Z", ids), folk).map((p) => p.id);
  assert.deepEqual(hvem("sander"), ["turid", "ragnar"]);
  assert.deepEqual(hvem("turid"), ["turid"]);
  assert.deepEqual(hvem("solveig", "sander"), ["solveig", "turid", "ragnar"]);
  assert.deepEqual(hvem(), ["turid", "ragnar"]);
  const f = familie([avtale("Korps", "2027-02-01T18:00:00+01:00", "2027-02-01T19:00:00+01:00", ["pernille", "sander"])]);
  assert.equal(kort(f, "2027-02-01T17:40:00+01:00")[0], "turid|Pernille og Sander: Korps|Begynner 18.00");
});

test("mange avtaler kortes ned", () => {
  const f = familie(Array.from({ length: 7 }, (_, i) => avtale(`Nr ${i + 1}`, `2027-02-01T${10 + i}:00:00+01:00`, `2027-02-01T${10 + i}:30:00+01:00`)));
  assert.equal(lagVarsler(f, new Date("2027-02-01T07:00:00+01:00"))[0].body, "10.00 Nr 1\n11.00 Nr 2\n12.00 Nr 3\n13.00 Nr 4\nog 3 til");
});

test("varsler sendes bare til tjenestene telefonene bruker", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/abc", "https://web.push.apple.com/QK", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://db5p.notify.windows.com/w/?token=x"]) assert.equal(gyldigEndepunkt(ok), true, ok);
  for (const nei of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.ond.no/x", "https://ondfcm.googleapis.com.no", "https://127.0.0.1/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "https://xpush.apple.com/x", "", "tull"]) assert.equal(gyldigEndepunkt(nei), false, nei);
});
