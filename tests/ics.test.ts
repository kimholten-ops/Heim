import test from "node:test";
import assert from "node:assert/strict";
import { esc, fold, toDate, RRULE } from "@/lib/ics";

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
