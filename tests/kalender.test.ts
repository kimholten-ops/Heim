import test from "node:test";
import assert from "node:assert/strict";
import { overFlereDager, perDag, striper, ukespenn } from "@/lib/kalender";
import { paaDag, type Hendelse } from "@/lib/hendelser";
import { dagerFra } from "@/lib/kalender";
import { isoDag } from "@/lib/dato";

const h = (title: string, fra: string, til: string, all_day = false) => ({ id: title, title, start_at: new Date(fra).toISOString(), end_at: new Date(til).toISOString(), all_day, event_members: [] } as unknown as Hendelse);
const heldag = (title: string, fra: string, til: string) => h(title, `${fra}T00:00:00`, `${til}T23:59:59`, true);
const MAN = new Date("2027-02-22T00:00:00");

test("dag for dag gir det samme som å spørre om hver dag for seg, også over sommertid", () => {
  const alle = [heldag("Ferie", "2027-03-20", "2027-04-02"), h("Trening", "2027-03-28T17:30", "2027-03-28T19:00"), h("Kveld", "2027-03-27T21:00", "2027-03-28T00:00"), h("Natt", "2027-03-29T22:00", "2027-03-30T02:00"), heldag("Lenge siden", "2027-01-01", "2027-01-05")];
  const fra = new Date("2027-03-22T00:00:00"), fordelt = perDag(alle, fra, 21);
  assert.equal(fordelt.size, 21);
  for (const d of dagerFra(fra, 21)) assert.deepEqual(fordelt.get(isoDag(d))!.map((x) => x.title), paaDag(alle, d).map((x) => x.title), isoDag(d));
});

test("ferier er over flere dager, men en sen kveld er det ikke", () => {
  assert.equal(overFlereDager(heldag("Ferie", "2027-02-22", "2027-02-26")), true);
  assert.equal(overFlereDager(heldag("Planleggingsdag", "2027-02-22", "2027-02-22")), false);
  assert.equal(overFlereDager(h("Fest", "2027-02-26T19:00", "2027-02-27T01:30")), false);
  assert.equal(overFlereDager(h("Hyttetur", "2027-02-26T16:00", "2027-02-28T15:00")), true);
});

test("striper klippes til uka, og striper som møtes får hver sin rad", () => {
  const kort = (r: ReturnType<typeof striper>) => r.map((s) => [s.h.title, s.fra, s.til, s.rad, s.foer, s.etter]);
  const alle = [heldag("Tur", "2027-02-26", "2027-02-28"), heldag("Ferie", "2027-02-19", "2027-02-24"), heldag("Besøk", "2027-02-24", "2027-03-02"), h("Trening", "2027-02-23T17:00", "2027-02-23T18:00")];
  assert.deepEqual(kort(striper(alle, MAN)), [["Ferie", 0, 2, 0, true, false], ["Besøk", 2, 6, 1, false, true], ["Tur", 4, 6, 0, false, false]]);
  assert.deepEqual(kort(striper(alle, new Date("2027-03-01T00:00:00"))), [["Besøk", 0, 1, 0, true, false]]);
  assert.deepEqual(striper(alle, new Date("2027-03-08T00:00:00")), []);
});

test("uka skrives kort når den er i én måned", () => {
  assert.equal(ukespenn(new Date("2027-02-08T00:00:00")), "8. til 14. februar");
  assert.equal(ukespenn(new Date("2026-12-28T00:00:00")), "28. desember til 3. januar");
});
