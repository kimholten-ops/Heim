import test from "node:test";
import assert from "node:assert/strict";
import { buildDailyBriefing } from "@/lib/daily-briefing";
import { GJOREMAL, HENDELSER, NAA } from "./demofamilie";

test("tom dag gir samme rolige setning hele dagen", () => {
  const tom = { events: [], todos: [] };
  const morgen = buildDailyBriefing(tom, new Date("2027-02-01T08:00:00+01:00"));
  assert.equal(morgen, buildDailyBriefing(tom, new Date("2027-02-01T20:00:00+01:00")));
  assert.ok(morgen.endsWith("."));
});

test("én hendelse og ett gjøremål", () => {
  assert.equal(
    buildDailyBriefing({ events: [HENDELSER[0]], todos: [GJOREMAL[0]], meal: "fiskegrateng" }, NAA),
    "Foreldremøte kl. 18:30, Levere bøker på biblioteket skal gjøres i dag, og middag: fiskegrateng."
  );
});

test("flere hendelser nevner den første", () => {
  assert.equal(
    buildDailyBriefing({ events: HENDELSER, todos: GJOREMAL }, NAA),
    "2 hendelser i dag, første er Tannlege for Sander kl. 09:00, og 2 gjøremål venter i dag."
  );
});

test("ett forfalt gjøremål", () => {
  assert.equal(
    buildDailyBriefing({ events: [], todos: [{ title: "Betale korpset", due_date: "2027-01-29" }] }, NAA),
    "Betale korpset er forfalt."
  );
});
