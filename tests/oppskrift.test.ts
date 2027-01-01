import test from "node:test";
import assert from "node:assert/strict";
import {
  extractJsonLdBlocks, extractMicrodataRecipe, findRecipeNode, mapRecipeNode, parseDurationMinutes, renTekst,
} from "@/lib/recipe-parse";
import { ingredientLines, lesIngredienser, lesIngrediens } from "@/lib/ingredients";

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

// Skrivemåtene er de norske oppskriftssidene bruker. Varene er funnet på.
test("ingredienser deles i mengde, enhet og vare", () => {
  for (const [linje, amount, unit, name] of [
    [" 1 stk. løk", "1", "stk", "løk"], ["2 båter hvitløk", "2", "fedd", "hvitløk"], ["2 båter sitron", "2", "båter", "sitron"], ["2-3 fedd hvitløk", "2-3", "fedd", "hvitløk"],
    [" 1 stk. rød paprika , eller gul", "1", "stk", "rød paprika, eller gul"], ["4 skiver ost", "4", "skiver", "ost"], ["6 stykk egg", "6", "stk", "egg"], ["2 pakke ost", "2", "pk", "ost"],
    ["1 håndfull frisk dill", "1", "neve", "frisk dill"], ["1 bunt reddiker", "1", "bunt", "reddiker"], ["4 stilker selleri", "4", "stilker", "selleri"],
    ["0.5 stk sitron", "0,5", "stk", "sitron"], ["1 1/2 dl melk", "1,5", "dl", "melk"], ["1½ dl melk", "1,5", "dl", "melk"], ["½ ts salt", "0,5", "ts", "salt"], ["1/2 l fløte", "0,5", "l", "fløte"],
    ["ca. 1 dl pastavann", "1", "dl", "pastavann"], ["200g mel", "200", "g", "mel"], ["2 til 3 ss olje", "2-3", "ss", "olje"], ["2 egg", "2", undefined, "egg"], ["3 store poteter", "3", undefined, "store poteter"],
    ["finhakket 2 stykk sjalottløk", "2", "stk", "sjalottløk, finhakket"], ["revet 50 g ost , gjerne lagret", "50", "g", "ost, gjerne lagret, revet"],
    ["litt salt", "litt", undefined, "salt"], ["ts kvernet pepper", undefined, undefined, "kvernet pepper"], ["klype salt", undefined, "klype", "salt"],
    ["Salt og pepper", undefined, undefined, "Salt og pepper"], ["7up", undefined, undefined, "7up"], ["skall av 1 appelsin", undefined, undefined, "skall av 1 appelsin"], ["2 dl UGLE® rømme 17 %", "2", "dl", "UGLE rømme 17 %"],
    ["Glass", undefined, undefined, "Glass"], ["stekt and", undefined, undefined, "stekt and"],
  ] as const) assert.deepEqual(lesIngrediens(linje), lag(name, amount, unit), linje);
});
const lag = (name: string, amount?: string, unit?: string) => ({ name, ...(amount ? { amount } : {}), ...(amount && amount !== "litt" ? { unit } : unit ? { unit } : {}) });

test("linjene kan skrives ut og leses inn igjen uten å endre seg", () => {
  const tekst = ["1 stk løk", "2 fedd hvitløk", "0,5 dl melk", "2-3 ss olje", "litt salt", "klype pepper", "2 stk sjalottløk, finhakket", "Persille til pynt"].join("\n");
  const en = ingredientLines(lesIngredienser(tekst)).join("\n");
  assert.equal(en, tekst);
  assert.deepEqual(lesIngredienser("\n  \n1 egg\n\n"), [{ name: "egg", amount: "1", unit: undefined }]);
});

test("rot i teksten fra nettsiden ryddes", () => {
  const r = mapRecipeNode({ name: "UGLESUPPE MED BR&Oslash;D", recipeYield: "Antall personer: 4", totalTime: "ca. 1 time + hviletid", recipeIngredient: ["2&nbsp;dl melk", "&frac12; ts salt"], recipeInstructions: ["**Suppe:** Kok <b>opp</b>."] });
  assert.deepEqual([r.title, r.servings, r.total_time_minutes, r.body], ["Uglesuppe med brød", 4, 60, "1. Suppe: Kok opp."]);
  assert.deepEqual(r.ingredients.map((i) => [i.amount, i.unit, i.name]), [["2", "dl", "melk"], ["0,5", "ts", "salt"]]);
  assert.deepEqual(mapRecipeNode({ name: "Ramen", recipeIngredient: "egg, frisk koriander, vårløk" }).ingredients.map((i) => i.name), ["egg", "frisk koriander", "vårløk"]);
  assert.deepEqual(mapRecipeNode({ name: "Røre", recipeIngredient: "2 egg\n0,5 dl melk\r\n" }).ingredients.map((i) => [i.amount, i.name]), [["2", "egg"], ["0,5", "melk"]]);
  assert.equal(renTekst("Bacon &amp; egg &ukjent; &#8211;"), "Bacon & egg &ukjent; –");
});

test("varighet", () => {
  assert.equal(parseDurationMinutes("PT45M"), 45);
  assert.equal(parseDurationMinutes("P1DT1H"), 1500);
  assert.equal(parseDurationMinutes("P0DT00H25M00S"), 25);
  assert.equal(parseDurationMinutes("ca. 30 minutter (+ hviletid eggene)"), 30);
  assert.equal(parseDurationMinutes("1 1/2 time + avkjøling"), 90);
  assert.equal(parseDurationMinutes("40-60 min"), 60);
  assert.equal(parseDurationMinutes("Totalt 1 time og 30 minutter"), 90);
  assert.equal(parseDurationMinutes("Litt over 2 timer"), 120);
  assert.equal(parseDurationMinutes("1/2 time"), 30);
  assert.equal(parseDurationMinutes("½ time"), 30);
  assert.equal(parseDurationMinutes("Tar tid"), null);
  assert.equal(parseDurationMinutes("tre kvarter"), null);
});
