// Ingredienser til handlelisten: tolker mengder og slår sammen like varer. Rene funksjoner,
// flyttet ut av MaaltiderClient så de kan testes.

export type Ingredient = { name: string; amount?: string; unit?: string };

export function ingredientLines(ings: Ingredient[]): string[] {
  return (ings ?? [])
    .filter(i => i.name?.trim())
    .map(i => [i.amount, i.unit, i.name].filter(Boolean).join(" ").trim());
}

export function parseAmountNumber(raw?: string): number | null {
  if (!raw) return null;
  const m = raw.replace(",", ".").match(/-?\d+(\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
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
      if (ing.amount) entry.rawAmounts.push(ing.amount);
    }
  }
  return order.map(key => {
    const e = byKey.get(key)!;
    const amount = e.sum !== null ? formatAmountNumber(e.sum) : (e.rawAmounts.length ? e.rawAmounts.join(" + ") : undefined);
    return { name: e.name, unit: e.unit, amount };
  });
}

const MAAL = /^(?:ca\.?\s*)?[\d.,/½¼¾⅓⅔+\s-]*(?:(?:kg|hg|g|mg|l|dl|cl|ml|ss|ts|stk|pk|pakker?|poser?|bokser?|bokser|glass|flasker?|beger|bunter?|fedd|klyper?|skiver?|kartong(?:er)?)\.?\s+)?/i;
/** «5 dl melk» og «Melk» er samme vare. Mengden foran telles ikke med. */
const vare = (tekst: string) => tekst.trim().toLowerCase().replace(MAAL, "").trim();
export const staarPaaLista = (navn: string, lista: string[]) => lista.some((x) => vare(x) === vare(navn));
