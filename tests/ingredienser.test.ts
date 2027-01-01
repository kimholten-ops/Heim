import test from "node:test";
import assert from "node:assert/strict";
import { formatAmountNumber, ingredientLines, lesIngredienser, mergeIngredients, parseAmountNumber, staarPaaLista } from "@/lib/ingredients";
import { MIDDAGER } from "./demofamilie";

test("like varer fra to middager blir én linje", () => {
  const alle = MIDDAGER.flatMap((m) => m.ingredienser);
  assert.deepEqual(ingredientLines(mergeIngredients(alle)), [
    "600 g Torsk", "9,5 dl Melk", "200 g Makaroni", "4 stk Egg", "Salt",
  ]);
});

test("mengder", () => {
  assert.equal(parseAmountNumber("2"), 2);
  assert.equal(parseAmountNumber("2,5"), 2.5);
  assert.equal(parseAmountNumber("2.5"), 2.5);
  assert.equal(parseAmountNumber("2-3"), 3, "handler nok");
  assert.equal(parseAmountNumber("litt"), null);
  assert.equal(parseAmountNumber(undefined), null);
  assert.equal(formatAmountNumber(1.005 + 1), "2,01");
});

test("ukjent mengde vises som den er skrevet", () => {
  const ut = mergeIngredients([{ name: "Salt", amount: "litt" }, { name: "salt", amount: "1", unit: "" }]);
  assert.deepEqual(ut, [{ name: "Salt", unit: undefined, amount: "litt + 1" }]);
});

test("hvitløk i båter og fedd blir én linje, og litt salt står én gang", () => {
  const alle = lesIngredienser("2 båter hvitløk\n1 fedd hvitløk\nlitt salt\nlitt salt\n0.5 stk sitron\n1 stk. sitron");
  assert.deepEqual(ingredientLines(mergeIngredients(alle)), ["3 fedd hvitløk", "litt salt", "1,5 stk sitron"]);
});

test("varer som står på lista, kjennes igjen uten mengden", () => {
  const lista = ["Melk", "2 stk agurk", "400 g kjøttdeig", "Grovbrød", "1/2 l fløte", "2 poser ris"];
  for (const v of ["melk", "Agurk", "kjøttdeig", "fløte", "ris"]) assert.ok(staarPaaLista(v, lista), v);
  for (const v of ["brød", "kokosmelk", "is", "egg"]) assert.ok(!staarPaaLista(v, lista), v);
});
