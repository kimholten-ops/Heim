import test from "node:test";
import assert from "node:assert/strict";
import {
  extractJsonLdBlocks, extractMicrodataRecipe, findRecipeNode, mapRecipeNode, parseDurationMinutes, splitIngredient, validateImportedRecipe,
} from "@/lib/recipe-parse";

const SIDE = `<html><script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Recipe"],"name":"Uglegrøt",
"recipeYield":"4 porsjoner","totalTime":"PT1H10M","recipeIngredient":["4 dl havregryn","1 klype salt","2 egg"],
"recipeInstructions":[{"@type":"HowToStep","text":"Kok opp vann."},{"@type":"HowToStep","text":"Rør inn grynene."}]}]}</script></html>`;

test("oppskrift fra JSON-LD", () => {
  const node = findRecipeNode(extractJsonLdBlocks(SIDE));
  assert.ok(node);
  const r = mapRecipeNode(node);
  assert.equal(r.title, "Uglegrøt");
  assert.equal(r.servings, 4);
  assert.equal(r.total_time_minutes, 70);
  assert.deepEqual(r.ingredients[0], { name: "havregryn", amount: "4", unit: "dl" });
  assert.equal(r.body, "1. Kok opp vann.\n2. Rør inn grynene.");
});

test("oppskrift fra Microdata", () => {
  const r = extractMicrodataRecipe(`<div itemscope itemtype="https://schema.org/Recipe"><h1 itemprop="name">Vaffel</h1>
    <li itemprop="recipeIngredient">3 dl melk</li></div>`);
  assert.equal(r?.title, "Vaffel");
  assert.deepEqual(r?.ingredients, [{ name: "melk", amount: "3", unit: "dl" }]);
});

test("ingredienser deles i mengde, enhet og navn", () => {
  assert.deepEqual(splitIngredient("2 egg"), { name: "egg", amount: "2", unit: undefined });
  assert.deepEqual(splitIngredient("2-3 fedd hvitløk"), { name: "hvitløk", amount: "2-3", unit: "fedd" });
  assert.deepEqual(splitIngredient("Salt og pepper"), { name: "Salt og pepper" });
});

test("varighet", () => {
  assert.equal(parseDurationMinutes("PT45M"), 45);
  assert.equal(parseDurationMinutes("P1DT1H"), 1500);
  assert.equal(parseDurationMinutes("tre kvarter"), null);
});

test("AI-svar som ikke er en oppskrift, avvises", () => {
  assert.equal(validateImportedRecipe({ error: "ikke_oppskrift" }), null);
  assert.equal(validateImportedRecipe({ title: "  " }), null);
  assert.equal(validateImportedRecipe({ title: "Suppe", servings: 3.6, ingredients: [{ name: "" }, { name: "løk" }] })?.ingredients.length, 1);
});
