import test from "node:test";
import assert from "node:assert/strict";
import { esc, fold, lagKalender, toDate, RRULE, type FeedRad } from "@/lib/ics";
import { lesKalender } from "@/lib/ics-import";
import { forekomster } from "@/lib/gjentakelse";

test("spesialtegn blir trygge", () => {
  assert.equal(esc("Kake, kaffe; prat\nog mer"), "Kake\\, kaffe\\; prat\\nog mer");
});

test("korte linjer brytes ikke", () => {
  assert.equal(fold("SUMMARY:Tannlege"), "SUMMARY:Tannlege");
});

test("lange linjer kan settes sammen igjen", () => {
  const linje = "DESCRIPTION:" + "a".repeat(300);
  const brutt = fold(linje);
  assert.ok(brutt.split("\r\n").length > 1);
  assert.equal(brutt.replace(/\r\n /g, ""), linje);
});

test("klokkeslett skrives i UTC", () => {
  assert.equal(toDate("2027-02-01T17:30:00+00:00", false), "20270201T173000Z");
  assert.equal(toDate("2027-02-01T17:30:00.000Z", false), "20270201T173000Z");
});

test("gjentakelser", () => {
  assert.equal(RRULE.biweekly, "FREQ=WEEKLY;INTERVAL=2");
});

test("telefonens kalender viser det samme som Heim, også over sommertid", () => {
  const rad = (r: Partial<FeedRad>): FeedRad => ({ event_id: r.title!, title: "", location: null, notes: null, start_at: "", end_at: "", all_day: false, recurrence: "none", ...r });
  const rader = [
    rad({ title: "Trening", start_at: "2027-03-15T16:00:00+00:00", end_at: "2027-03-15T17:30:00+00:00", recurrence: "weekly", unntak: ["2027-03-22", "2027-04-12"], slutter: "2027-05-03" }),
    rad({ title: "Annenhver", start_at: "2027-03-16T22:30:00+00:00", end_at: "2027-03-16T23:30:00+00:00", recurrence: "biweekly", unntak: ["2027-03-30"] }),
    rad({ title: "Fri", start_at: "2027-03-18T23:00:00+00:00", end_at: "2027-03-19T22:59:59+00:00", all_day: true, recurrence: "weekly", unntak: ["2027-04-02"], slutter: "2027-04-16" }),
    rad({ title: "Tannlege", start_at: "2027-04-06T07:00:00+00:00", end_at: "2027-04-06T07:30:00+00:00" }),
  ];
  const fra = new Date("2027-03-01T00:00:00Z"), til = new Date("2027-06-01T00:00:00Z"), iso = (s: string) => new Date(s).toISOString();
  const vis = (x: { title: string; start_at: string; end_at: string }[]) => x.map((r) => `${iso(r.start_at)} ${iso(r.end_at)} ${r.title}`).sort();
  const telefon = vis(lesKalender(lagKalender(rader), fra, til));
  assert.deepEqual(telefon, vis(forekomster(rader, fra, til)));
  assert.equal(telefon.filter((x) => x.endsWith("Trening")).length, 6);
  assert.ok(telefon.includes("2027-05-03T15:00:00.000Z 2027-05-03T16:30:00.000Z Trening"), "kl. 17 også i mai");
});
