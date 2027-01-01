import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { advanceDate, advanceRotation } from "@/lib/rotations";
import { MEDLEMMER, ROTASJON } from "./demofamilie";

// Later som den er databasen: husker hva som ble lagt inn og oppdatert.
function falskDatabase(feilkode?: string) {
  const lagtInn: Record<string, unknown>[] = [];
  const oppdatert: Record<string, unknown>[] = [];
  const db = {
    from: () => ({
      insert: async (rad: Record<string, unknown>) => { lagtInn.push(rad); return { error: feilkode ? { code: feilkode } : null }; },
      update: (rad: Record<string, unknown>) => ({ eq: async () => { oppdatert.push(rad); return { error: null }; } }),
    }),
  };
  return { db: db as unknown as SupabaseClient<Database>, lagtInn, oppdatert };
}

test("tapte dager tas igjen, og ansvaret går på rundgang", async () => {
  const { db, lagtInn, oppdatert } = falskDatabase();
  await advanceRotation(db, ROTASJON, "2027-02-02");
  assert.deepEqual(lagtInn.map((r) => [r.due_date, r.assigned_to]), [
    ["2027-01-30", MEDLEMMER.turid.id],
    ["2027-01-31", MEDLEMMER.ragnar.id],
    ["2027-02-01", MEDLEMMER.pernille.id],
    ["2027-02-02", MEDLEMMER.turid.id],
  ]);
  assert.deepEqual(oppdatert, [{ current_index: 1, next_due: "2027-02-03" }]);
});

test("runden finnes allerede: går videre", async () => {
  const { db, oppdatert } = falskDatabase("23505");
  await advanceRotation(db, ROTASJON, "2027-01-30");
  assert.deepEqual(oppdatert, [{ current_index: 1, next_due: "2027-01-31" }]);
});

test("andre databasefeil stopper uten å hoppe over noen", async () => {
  const { db, oppdatert } = falskDatabase("42501");
  await advanceRotation(db, ROTASJON, "2027-01-30");
  assert.deepEqual(oppdatert, [{ current_index: 0, next_due: "2027-01-30" }]);
});

test("neste dato tåler månedsskifte og sommertid", () => {
  assert.equal(advanceDate("2027-02-28", "daily"), "2027-03-01");
  assert.equal(advanceDate("2027-03-27", "daily"), "2027-03-28");
  assert.equal(advanceDate("2027-03-28", "daily"), "2027-03-29");
  assert.equal(advanceDate("2027-12-29", "weekly"), "2028-01-05");
});
