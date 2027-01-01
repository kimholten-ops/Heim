import test from "node:test";
import assert from "node:assert/strict";
import { parseSmartAddText } from "@/lib/smart-add-parse";
import { NAA, SKOLESKRIV } from "./demofamilie";

const en = (tekst: string) => parseSmartAddText(tekst, NAA)[0];

test("skoleskrivet blir til riktige forslag", () => {
  const f = parseSmartAddText(SKOLESKRIV, NAA);
  const finn = (ord: string) => f.find((x) => x.title.includes(ord));
  const svomming = finn("Svømming");
  assert.equal(svomming?.date, "2027-02-01");
  assert.equal(svomming?.startTime, "09:00");
  assert.equal(svomming?.endTime, "10:30");
  assert.equal(finn("Foreldremøte")?.date, "2027-02-11");
  assert.equal(finn("Foreldremøte")?.startTime, "18:00");
  assert.equal(finn("Foreldremøte")?.location, "Ugleåsen skole");
  assert.equal(finn("Skidag")?.date, "2027-02-15");
  assert.equal(finn("Skidag")?.location, "Lysløypa");
});

test("linjer uten dato får lav sikkerhet", () => {
  const hilsen = parseSmartAddText(SKOLESKRIV, NAA)[0];
  assert.equal(hilsen.date, null);
  assert.equal(hilsen.confidence, "low");
});

test("ukedager, i dag og i morgen", () => {
  assert.equal(en("Fotball torsdag").date, "2027-02-04");
  assert.equal(en("Fotball i dag").date, "2027-02-01");
  assert.equal(en("Fotball i morgen").date, "2027-02-02");
  assert.equal(en("tor. 18:00 korps").date, "2027-02-04");
});

test("datoer med måned og med tall", () => {
  assert.equal(en("Bursdag 3. mars").date, "2027-03-03");
  assert.equal(en("Bursdag 03.03.27").date, "2027-03-03");
  assert.equal(en("Tannlege 12/2").date, "2027-02-12");
});

test("klokkeslett", () => {
  assert.equal(en("Korps torsdag kl 17").startTime, "17:00");
  assert.equal(en("Korps torsdag 17:30-19:00").startTime, "17:30");
  assert.equal(en("Korps torsdag 17:30-19:00").endTime, "19:00");
  assert.equal(en("Korps torsdag kl. 17.30 til 19").endTime, "19:00");
});

test("klokkeslett med punktum leses ikke som en dato", () => {
  const naa = new Date(2027, 1, 1, 7, 15);
  const [a] = parseSmartAddText("Tannlege torsdag kl 10.05", naa);
  assert.deepEqual([a.title, a.date, a.startTime], ["Tannlege", "2027-02-04", "10:05"]);
  const [b] = parseSmartAddText("Ringe skolen kl 9.10", naa);
  assert.deepEqual([b.title, b.date, b.startTime], ["Ringe skolen", null, "09:10"]);
  const [c] = parseSmartAddText("Svømming 05.02 09.00-10.30", naa);
  assert.deepEqual([c.date, c.startTime, c.endTime], ["2027-02-05", "09:00", "10:30"]);
});
