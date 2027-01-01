// Tolker oppskrifter fra HTML (JSON-LD og Microdata). Rene funksjoner uten nettkall,
// flyttet ut av /api/recipe-import så de kan testes.

import { lesIngrediens, type Ingredient } from "@/lib/ingredients";

export type ImportedRecipe = {
  title: string;
  image_url: string | null;
  servings: number | null;
  total_time_minutes: number | null;
  ingredients: Ingredient[];
  body: string | null;
};

export function extractJsonLdBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      blocks.push(JSON.parse(m[1].trim()));
    } catch {
      // hopp over ugyldig blokk
    }
  }
  return blocks;
}

export function findRecipeNode(blocks: unknown[]): Record<string, unknown> | null {
  let found: Record<string, unknown> | null = null;
  function visit(node: unknown) {
    if (found || node == null) return;
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (typeof node === "object") {
      const obj = node as Record<string, unknown>;
      const type = obj["@type"];
      const types = Array.isArray(type) ? type : [type];
      if (types.includes("Recipe")) {
        found = obj;
        return;
      }
      if (Array.isArray(obj["@graph"])) visit(obj["@graph"]);
    }
  }
  for (const b of blocks) visit(b);
  return found;
}

const TEGN: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", aelig: "æ", oslash: "ø", aring: "å", AElig: "Æ", Oslash: "Ø", Aring: "Å", frac12: "½", frac14: "¼", frac34: "¾", ndash: "–", deg: "°", eacute: "é" };
/** Noen sider legger HTML eller stjerner for fet skrift inn i teksten. */
export function renTekst(t: string): string {
  return t.replace(/<\/?(?:b|i|u|em|strong|span|a)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ").replace(/\*\*/g, "")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (hele, tall, hex, navn) => (navn ? TEGN[navn] ?? hele : String.fromCodePoint(Math.min(0x10ffff, tall ? Number(tall) : parseInt(hex, 16)))))
    .replace(/\s+/g, " ").trim();
}
/** «KJAPP SUPPE» blir «Kjapp suppe». */
const utenRop = (t: string) => (t.length > 3 && t === t.toUpperCase() && t !== t.toLowerCase() ? t[0] + t.slice(1).toLowerCase() : t);

/** Tid skrevet for folk: «ca. 45 minutter», «1 1/2 time + hviletid». */
function tidITekst(t: string): number | null {
  const time = /(?:(\d+(?:[.,]\d+)?)\s*(1\/2|½)?|(1\/2|½))\s*(?:timer|time|t)(?![\p{L}])/iu.exec(t.replace(/^(\D*)1\/2/, "$1½")), min = /(\d+)\s*min/i.exec(t);
  const total = (time ? Number((time[1] ?? "0").replace(",", ".")) * 60 + (time[2] || time[3] ? 30 : 0) : 0) + (min ? Number(min[1]) : 0);
  return total > 0 ? Math.round(total) : null;
}

export function parseDurationMinutes(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(iso);
  if (!m) return tidITekst(iso);
  const days = Number(m[1] ?? 0), hours = Number(m[2] ?? 0), mins = Number(m[3] ?? 0);
  const total = days * 1440 + hours * 60 + mins;
  return total > 0 ? total : null;
}

export function parseServings(y: unknown): number | null {
  if (typeof y === "number") return Math.round(y);
  if (typeof y === "string") {
    const m = /\d+/.exec(y);
    return m ? Number(m[0]) : null;
  }
  if (Array.isArray(y) && y.length > 0) return parseServings(y[0]);
  return null;
}

export function extractImageUrl(img: unknown): string | null {
  if (typeof img === "string") return img;
  if (Array.isArray(img) && img.length > 0) return extractImageUrl(img[0]);
  if (img && typeof img === "object") {
    const url = (img as Record<string, unknown>).url;
    if (typeof url === "string") return url;
  }
  return null;
}

export function extractInstructionSteps(ri: unknown): string[] {
  const steps: string[] = [];
  function visit(node: unknown) {
    if (Array.isArray(node)) {
      for (const n of node) visit(n);
      return;
    }
    if (typeof node === "string") {
      steps.push(node.trim());
      return;
    }
    if (node && typeof node === "object") {
      const o = node as Record<string, unknown>;
      if (typeof o.text === "string") { steps.push(o.text.trim()); return; }
      if (Array.isArray(o.itemListElement)) visit(o.itemListElement);
    }
  }
  visit(ri);
  return steps.map(renTekst).filter(Boolean);
}

export function stepsToBody(steps: string[]): string | null {
  return steps.length ? steps.map((s, i) => `${i + 1}. ${s}`).join("\n") : null;
}

export function mapRecipeNode(node: Record<string, unknown>): ImportedRecipe {
  const title = typeof node.name === "string" && node.name.trim() ? utenRop(renTekst(node.name)) : "Uten tittel";
  const image_url = extractImageUrl(node.image);
  const servings = parseServings(node.recipeYield);
  const totalTime = parseDurationMinutes(node.totalTime);
  const cookPrep = (parseDurationMinutes(node.prepTime) ?? 0) + (parseDurationMinutes(node.cookTime) ?? 0);
  const total_time_minutes = totalTime ?? (cookPrep > 0 ? cookPrep : null);
  // Vanligvis en liste. Noen sider skriver alt i én tekst med komma mellom, uten mengder.
  const raa = node.recipeIngredient;
  const linjer = Array.isArray(raa) ? raa.filter((i): i is string => typeof i === "string") : typeof raa === "string" ? raa.split(/\n|,\s+/) : [];
  const ingredients = linjer.map((i) => lesIngrediens(renTekst(i))).filter((i) => i.name);
  const body = stepsToBody(extractInstructionSteps(node.recipeInstructions));
  return { title, image_url, servings, total_time_minutes, ingredients, body };
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Microdata/RDFa-fallback for eldre oppskriftssider uten JSON-LD. Ingen DOM-parser
// tilgjengelig server-side her, så dette er en regex-basert best-effort-tilnærming
// (samme ånd som JSON-LD-parsingen over) — ikke skop-bevisst på nøstede itemscope,
// men det er greit siden brukeren uansett godkjenner/redigerer før noe lagres.
export function hasRecipeMicrodata(html: string): boolean {
  return /itemtype=["'][^"']*schema\.org\/Recipe["']/i.test(html);
}

export function extractItemPropValues(html: string, prop: string): string[] {
  const values: string[] = [];
  const re = new RegExp(`<([a-zA-Z0-9]+)([^>]*\\bitemprop=["']${prop}["'][^>]*)>`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    const contentMatch = /\bcontent=["']([^"']*)["']/i.exec(attrs);
    const datetimeMatch = /\bdatetime=["']([^"']*)["']/i.exec(attrs);
    const srcMatch = /\bsrc=["']([^"']*)["']/i.exec(attrs);
    if (tag === "meta" && contentMatch) { values.push(contentMatch[1]); continue; }
    if (tag === "time" && datetimeMatch) { values.push(datetimeMatch[1]); continue; }
    if (tag === "img" && srcMatch) { values.push(srcMatch[1]); continue; }
    if (contentMatch) { values.push(contentMatch[1]); continue; }
    const closeIdx = html.indexOf(`</${tag}`, re.lastIndex);
    if (closeIdx !== -1 && closeIdx - re.lastIndex < 5000) {
      const inner = html.slice(re.lastIndex, closeIdx);
      const text = inner.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
      if (text) values.push(text);
    }
  }
  return values;
}

export function extractMicrodataRecipe(html: string): ImportedRecipe | null {
  if (!hasRecipeMicrodata(html)) return null;

  const names = extractItemPropValues(html, "name");
  const title = utenRop(renTekst(names[0] ?? "")) || "Uten tittel";
  const image_url = extractItemPropValues(html, "image")[0] ?? null;

  const yields = extractItemPropValues(html, "recipeYield");
  const servings = yields.length ? parseServings(yields[0]) : null;

  const totalTimes = extractItemPropValues(html, "totalTime");
  const prepTimes = extractItemPropValues(html, "prepTime");
  const cookTimes = extractItemPropValues(html, "cookTime");
  const totalTime = totalTimes.length ? parseDurationMinutes(totalTimes[0]) : null;
  const cookPrep = (prepTimes.length ? parseDurationMinutes(prepTimes[0]) ?? 0 : 0)
    + (cookTimes.length ? parseDurationMinutes(cookTimes[0]) ?? 0 : 0);
  const total_time_minutes = totalTime ?? (cookPrep > 0 ? cookPrep : null);

  const ingredients = extractItemPropValues(html, "recipeIngredient").map((i) => lesIngrediens(renTekst(i))).filter((i) => i.name);
  const steps = extractItemPropValues(html, "recipeInstructions").map(renTekst);
  const body = stepsToBody(steps);

  if (ingredients.length === 0 && !body) return null;
  return { title, image_url, servings, total_time_minutes, ingredients, body };
}
