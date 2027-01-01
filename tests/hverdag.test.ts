import test from "node:test";
import assert from "node:assert/strict";
import { dagsnavn, isoDag, klokke, mandag, ukenummer } from "@/lib/dato";
import { forekomster, norskDagAv } from "@/lib/gjentakelse";
import { grupper } from "@/lib/gjoremal";
import { side } from "@/lib/sesong";

const d = (s: string) => new Date(s);
const ev = (start: string, slutt: string, recurrence: string) => ({ id: "x", start_at: d(start).toISOString(), end_at: d(slutt).toISOString(), recurrence });
const dager = (r: { start_at: string }[]) => r.map((x) => `${isoDag(d(x.start_at))} ${klokke(x.start_at)}`);

test("dagen er norsk også like etter midnatt", () => {
  assert.equal(isoDag(d("2027-02-02T00:30:00+01:00")), "2027-02-02");
  assert.equal(isoDag(mandag(d("2027-02-07T23:00:00+01:00"))), "2027-02-01");
  assert.equal(dagsnavn(d("2027-02-03T08:00:00+01:00"), d("2027-02-02T23:30:00+01:00")), "I morgen");
  assert.equal(ukenummer(d("2027-01-01T12:00:00+01:00")), 53);
  assert.equal(ukenummer(d("2027-01-04T12:00:00+01:00")), 1);
});

test("ukentlig trening vises hver uke, samme klokkeslett over sommertid", () => {
  const r = forekomster([ev("2027-03-18T17:30:00", "2027-03-18T19:00:00", "weekly")], d("2027-03-22T00:00:00"), d("2027-04-11T23:59:59"));
  assert.deepEqual(dager(r), ["2027-03-25 17:30", "2027-04-01 17:30", "2027-04-08 17:30"]);
  assert.equal(klokke(r[1].end_at), "19:00");
  assert.equal(r[0].serie_start, d("2027-03-18T17:30:00").toISOString());
});

test("annenhver uke, hver måned og hvert år", () => {
  const spenn = (r: string, start: string, fra: string, til: string) => dager(forekomster([ev(`${start}T10:00:00`, `${start}T11:00:00`, r)], d(`${fra}T00:00:00`), d(`${til}T23:59:59`))).map((x) => x.slice(0, 10));
  assert.deepEqual(spenn("biweekly", "2027-01-04", "2027-01-10", "2027-02-10"), ["2027-01-18", "2027-02-01"]);
  assert.deepEqual(spenn("monthly", "2027-01-31", "2027-02-01", "2027-05-31"), ["2027-03-31", "2027-05-31"]);
  assert.deepEqual(spenn("yearly", "2020-05-17", "2027-01-01", "2027-12-31"), ["2027-05-17"]);
});

test("vanlige og flerdagers hendelser", () => {
  const tur = ev("2027-02-05T16:00:00", "2027-02-07T15:00:00", "none");
  assert.equal(forekomster([tur], d("2027-02-06T00:00:00"), d("2027-02-06T23:59:59")).length, 1);
  assert.equal(forekomster([tur], d("2027-02-08T00:00:00"), d("2027-02-08T23:59:59")).length, 0);
});

test("gjøremål deles etter frist", () => {
  const g = grupper([{ due_date: null }, { due_date: "2027-02-02" }, { due_date: "2027-01-30" }, { due_date: "2027-02-06" }, { due_date: "2027-02-20" }], d("2027-02-02T07:00:00"));
  assert.deepEqual(g.map((x) => x.navn), ["Skulle vært gjort", "I dag", "Denne uka", "Senere", "Når det passer"]);
  assert.deepEqual(grupper([], new Date()), []);
});

test("staven snus 14. april og 14. oktober", () => {
  assert.deepEqual(["2027-04-13", "2027-04-14", "2027-10-13", "2027-10-14", "2027-01-01"].map((x) => side(d(`${x}T12:00:00`))), ["vinter", "sommer", "sommer", "vinter", "vinter"]);
});

test("en gammel serie vises fortsatt, på de samme dagene som før", () => {
  for (const [regel, forste, dag] of [
    ["daily", "2015-01-01", "2027-02-03"], ["weekly", "2015-01-07", "2027-02-03"], ["biweekly", "2026-01-07", "2027-02-03"],
    ["monthly", "1999-05-03", "2027-02-03"], ["yearly", "1950-02-03", "2027-02-03"],
  ]) {
    const r = forekomster([ev(`${forste}T10:00:00`, `${forste}T11:00:00`, regel)], d(`${dag}T00:00:00`), d(`${dag}T23:59:59`));
    assert.equal(r.length, 1, regel);
    assert.equal(new Date(r[0].start_at).getHours(), 10, regel);
  }
  // annenhver uke: uka imellom skal være tom
  assert.equal(forekomster([ev("2026-01-07T10:00:00", "2026-01-07T11:00:00", "biweekly")], d("2027-02-10T00:00:00"), d("2027-02-10T23:59:59")).length, 0);
});

test("avlyste ganger og siste dag, også med klokka i UTC på tjeneren", () => {
  for (const sone of ["UTC", "Europe/Oslo"]) {
    const foer = process.env.TZ; process.env.TZ = sone;
    try {
      const serie = { ...ev("2027-03-15T00:30:00+01:00", "2027-03-15T01:30:00+01:00", "weekly"), unntak: ["2027-03-22"], slutter: "2027-04-05" };
      const ut = forekomster([serie], d("2027-03-01T00:00:00Z"), d("2027-05-01T00:00:00Z")).map((x) => norskDagAv(x.start_at));
      assert.deepEqual(ut, ["2027-03-15", "2027-03-29", "2027-04-05"], sone);
    } finally { process.env.TZ = foer; }
  }
});
