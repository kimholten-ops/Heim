import test from "node:test";
import assert from "node:assert/strict";
import { isPrivateIp } from "@/lib/safe-fetch";
import { addDays, scaleMacros } from "@/lib/nutrition";
import { formatDuration, tonnage } from "@/lib/exercises";

test("private adresser stoppes, offentlige slipper gjennom", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd12::1", "fe80::1", "::ffff:10.0.0.1"]) {
    assert.equal(isPrivateIp(ip), true, ip);
  }
  for (const ip of ["8.8.8.8", "172.15.0.1", "172.32.0.1", "193.212.1.10", "2a00:1450:400f:80c::200e"]) {
    assert.equal(isPrivateIp(ip), false, ip);
  }
});

test("næring skaleres etter vekt", () => {
  assert.deepEqual(scaleMacros({ kcal: 250, protein_g: 10, karbo_g: 33.3, fett_g: 0 }, 50), { kcal: 125, protein_g: 5, karbo_g: 16.7, fett_g: 0 });
});

test("dager og varighet", () => {
  assert.equal(addDays("2027-12-31", 1), "2028-01-01");
  assert.equal(formatDuration("2027-02-01T10:00:00Z", "2027-02-01T11:05:00Z"), "1t 5min");
  assert.equal(formatDuration("2027-02-01T10:00:00Z", null), "—");
});

test("bare fullførte sett teller", () => {
  assert.equal(tonnage([{ reps: 10, weight_kg: 20, completed: true }, { reps: 10, weight_kg: 20, completed: false }, { reps: null, weight_kg: 20, completed: true }]), 200);
});
