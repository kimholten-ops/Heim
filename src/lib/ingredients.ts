// Ingredienser: leser linjer som «2 stk. løk», tolker mengder og slår sammen like varer til handlelisten.

export type Ingredient = { name: string; amount?: string; unit?: string };

// Slik enhetene skrives på norske oppskriftssider, og slik de skrives i Heim
const ENHET: Record<string, string> = Object.fromEntries(Object.entries({
  g: "g gr gram", hg: "hg", kg: "kg kilo", mg: "mg", ml: "ml", cl: "cl", dl: "dl desiliter", l: "l liter",
  ss: "ss spiseskje spiseskjeer", ts: "ts teskje teskjeer", stk: "stk stykk stykke stykker", pk: "pk pakke pakker pakning pakninger",
  neve: "neve håndfull", never: "never håndfuller", fedd: "fedd", båt: "båt", båter: "båter",
  ...Object.fromEntries(("boks bokser glass beger flaske flasker pose poser kartong kartonger tube klype klyper bunt bunter potte potter skive skiver "
    + "stilk stilker kvist kvister stang stenger blad blader plate plater hode hoder kopp kopper dråpe dråper").split(" ").map((x) => [x, x])),
}).flatMap(([norsk, former]) => former.split(" ").map((x) => [x, norsk])));
const MAALT = new Set(["g", "hg", "kg", "mg", "ml", "cl", "dl", "l", "ss", "ts", "stk"]);   // sier ingenting uten et tall foran

const BROK: Record<string, number> = { "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8 };
const TALL = "(?:\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?\\s*[½¼¾⅓⅔⅛]?|[½¼¾⅓⅔⅛])";
const MENGDE = new RegExp(`^(?:(?:ca|cirka|omtrent)\\.?\\s+)?(${TALL})(?:\\s*(?:-|–|til)\\s*(${TALL}))?(?![\\d.,/%])\\s*`, "i");

/** «1 1/2», «1½» og «1.5» er alle 1,5. */
function tall(t: string): string {
  const n = t.trim().split(/\s+|(?=[½¼¾⅓⅔⅛])/).filter(Boolean).reduce((sum, del) => {
    if (BROK[del]) return sum + BROK[del];
    const [a, b] = del.replace(",", ".").split("/").map(Number);
    return sum + (b ? a / b : a);
  }, 0);
  return formatAmountNumber(n);
}
const rydd = (t: string) => t.replace(/[®™]/g, "").replace(/\s+/g, " ").replace(/ ([,;)])/g, "$1").replace(/^[-•*♥·]\s*/, "").trim();

/** Tar enheten først i teksten. «båter» er fedd når det er snakk om hvitløk. */
function taEnhet(t: string): { unit?: string; name: string } {
  const m = /^(\p{L}+)\.?(?:\s+(.+))?$/u.exec(t), unit = m && ENHET[m[1].toLowerCase()];
  if (!unit || !m[2]) return { name: t };
  return { unit: unit.startsWith("båt") && /hvitløk/i.test(m[2]) ? "fedd" : unit, name: m[2] };
}

/** Én linje i en oppskrift, delt i mengde, enhet og vare. */
export function lesIngrediens(linje: string): Ingredient {
  const t = rydd(linje);
  const m = MENGDE.exec(t);
  if (m) {
    const rest = t.slice(m[0].length), { unit, name } = taEnhet(rest);
    const limt = !/\s$/.test(m[0]) && !unit;   // «7up» er en vare, men «200g mel» er 200 gram
    if (rest && !limt) return { name, amount: m[2] ? `${tall(m[1])}-${tall(m[2])}` : tall(m[1]), unit };
    return { name: t };
  }
  // «finhakket 2 stk løk» og «revet 50 g ost»
  const foran = /^(\p{L}+(?:et|t|te)) (?=\d)(.+)$/u.exec(t);
  if (foran) { const i = lesIngrediens(foran[2]); if (i.unit) return { ...i, name: `${i.name}, ${foran[1].toLowerCase()}` }; }
  const litt = /^litt (.+)$/i.exec(t);
  if (litt) return { name: litt[1], amount: "litt" };
  const { unit, name } = taEnhet(t);
  return unit && !MAALT.has(unit) ? { name, unit } : { name };
}
export const lesIngredienser = (tekst: string): Ingredient[] => tekst.split("\n").map(lesIngrediens).filter((i) => i.name);

export function ingredientLines(ings: Ingredient[]): string[] {
  return (ings ?? [])
    .filter(i => i.name?.trim())
    .map(i => [i.amount, i.unit, i.name].filter(Boolean).join(" ").trim());
}

export function parseAmountNumber(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.replace(/,/g, ".").match(/\d+(\.\d+)?/g);
  return m ? Math.max(...m.map(Number)) : null;   // av «2-3» handles det tre
}

export function formatAmountNumber(n: number): string {
  return String(Math.round(n * 100) / 100).replace(".", ",");
}

// Slår sammen samme ingrediens (navn+enhet) på tvers av flere retter til én
// linje — uten dette dukket f.eks. "tomat" opp flere ganger på handlelisten
// når to middager i uken begge brukte den.
export function mergeIngredients(items: Ingredient[]): Ingredient[] {
  const order: string[] = [];
  const byKey = new Map<string, { name: string; unit?: string; sum: number | null; rawAmounts: string[] }>();
  for (const ing of items) {
    if (!ing.name?.trim()) continue;
    const key = `${ing.name.trim().toLowerCase()}|${(ing.unit ?? "").trim().toLowerCase()}`;
    const amt = parseAmountNumber(ing.amount);
    const entry = byKey.get(key);
    if (!entry) {
      byKey.set(key, { name: ing.name.trim(), unit: ing.unit, sum: amt, rawAmounts: ing.amount ? [ing.amount] : [] });
      order.push(key);
    } else {
      entry.sum = entry.sum !== null && amt !== null ? entry.sum + amt : null;
      if (ing.amount && !entry.rawAmounts.includes(ing.amount)) entry.rawAmounts.push(ing.amount);
    }
  }
  return order.map(key => {
    const e = byKey.get(key)!;
    const amount = e.sum !== null ? formatAmountNumber(e.sum) : (e.rawAmounts.length ? e.rawAmounts.join(" + ") : undefined);
    return { name: e.name, unit: e.unit, amount };
  });
}

/** «5 dl melk» og «Melk» er samme vare. Mengden foran telles ikke med. */
const vare = (tekst: string) => lesIngrediens(tekst).name.toLowerCase();
export const staarPaaLista = (navn: string, lista: string[]) => lista.some((x) => vare(x) === vare(navn));
