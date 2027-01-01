import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { tegnnavn, tegnFor, type Slags } from "@/lib/tegn";
import { FILER } from "@/lib/tegn-filer";
import { delVarer } from "@/lib/varer";

const TEGN: [string, string, Slags?][] = [
  ["Tannlege", "tann"], ["Legetime Sander", "stetoskop"], ["Svømming med klassen", "svommebriller"], ["Skitur", "ski"],
  ["Fotballkamp", "ball"], ["Korpsøvelse", "trompet"], ["Bursdag hos Ella", "kake"], ["Foreldremøte", "sekk"],
  ["Utedag i barnehagen", "stovler"], ["Hente pakke på posten", "pakke"], ["Hente Sander", "bil"], ["Kaffe hos mormor", "kopp"],
  ["Ta ut søppelet", "soppel"], ["Tømme oppvaskmaskinen", "oppvask"], ["Dekke bordet", "oppvask"], ["Brette klær", "klesvask"],
  ["Bestille time til dekkskift", "bil"], ["Måke snø", "snoskuffe"], ["Strø i trappa", "snoskuffe"],
  // ord som ligner på noe annet
  ["Betale strømregningen", "konvolutt"], ["Gjøre matteoppgaver", "rose"], ["Kjøpe gave", "pakke"], ["Behandle terrassen", "rose"],
  ["Telle til hundre", "rose"], ["Lufte hunden", "hund"], ["Noe helt annet", "rose"],
  ["Taco", "taco", "middag"], ["Fiskekaker", "fisk", "middag"], ["Kyllingsuppe", "suppe", "middag"], ["Kjøttkaker", "gryte", "middag"],
];
for (const [tekst, navn, slags] of TEGN) test(`«${tekst}» får tegnet ${navn}`, () => assert.equal(tegnnavn(tekst, slags), navn));

test("lista over tegn stemmer med mappa", () => {
  assert.deepEqual([...FILER].sort(), readdirSync("public/tegn").filter((f) => f.endsWith(".svg")).map((f) => f.replace(".svg", "")).sort());
  // de to som er tegnet i kode, trenger ingen egen utgave for små størrelser
  assert.deepEqual([...FILER].filter((f) => !["rose", "stav"].includes(f)).sort(), readdirSync("public/tegn/liten").map((f) => f.replace(".svg", "")).sort());
});
test("det vises alltid et tegn som finnes", () => {
  for (const [tekst, , slags] of TEGN) assert.ok(FILER.includes(tegnFor(tekst, slags)), tekst);
});

test("flere varer i samme felt blir flere linjer", () => {
  assert.deepEqual(delVarer("Melk, brød og egg"), ["Melk", "brød", "egg"]);
  assert.deepEqual(delVarer("salt og pepper"), ["salt og pepper"]);
  assert.deepEqual(delVarer(" melk ,, "), ["melk"]);
});
