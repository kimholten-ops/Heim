import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeFetchText } from "@/lib/safe-fetch";
import { checkRateLimit, checkIpRateLimit, getClientIp } from "@/lib/rate-limit";
import { getAIGatedMember, callAI, parseAIJson } from "@/lib/ai";
import {
  extractJsonLdBlocks, findRecipeNode, mapRecipeNode, extractMicrodataRecipe, htmlToPlainText, validateImportedRecipe,
} from "@/lib/recipe-parse";

export const runtime = "nodejs";
// AI-kall kan i sjeldne tilfeller ta lenger enn plattformens standard
// funksjonstidsavbrudd (spesielt store maxTokens-svar eller bilde-tolkning)
// — utvid grensen eksplisitt i stedet for å stole på default.
export const maxDuration = 60;

const MAX_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

async function safeFetchHtml(rawUrl: string): Promise<string> {
  return safeFetchText(rawUrl, {
    maxBytes: MAX_BYTES,
    timeoutMs: FETCH_TIMEOUT_MS,
    userAgent: "Heim/1.0 (+https://heim-virid.vercel.app)",
  });
}

function buildOppskriftSystemPrompt(): string {
  return (
    "Du leser rå tekst fra en nettside og skal finne om den inneholder en matoppskrift. " +
    "Returner KUN gyldig JSON. Hvis dette er en oppskrift: " +
    '{"title":string,"servings":number|null,"total_time_minutes":number|null,' +
    '"ingredients":[{"name":string,"amount":string|null,"unit":string|null}],"body":string|null} ' +
    "(body = nummererte fremgangsmåte-steg adskilt med linjeskift). " +
    'Hvis siden IKKE er en oppskrift, returner nøyaktig {"error":"ikke_oppskrift"}. ' +
    "Ingen forklaring, ingen markdown."
  );
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget." }, { status: 401 });

  const allowed = await checkRateLimit(supabase, "recipe-import", 20, 1440);
  if (!allowed) return NextResponse.json({ error: "For mange importer i dag. Prøv igjen i morgen." }, { status: 429 });

  const ipAllowed = await checkIpRateLimit(getClientIp(req), "recipe-import", 60, 1440);
  if (!ipAllowed) return NextResponse.json({ error: "For mange importer fra denne tilkoblingen i dag. Prøv igjen i morgen." }, { status: 429 });

  let url = "";
  let pastedText = "";
  try {
    const body = await req.json();
    url = String(body?.url ?? "").trim();
    pastedText = String(body?.text ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }
  if (!url && !pastedText) return NextResponse.json({ error: "Mangler lenke eller tekst." }, { status: 400 });

  // ── Limt inn tekst (f.eks. bildetekst fra et Instagram-innlegg) — det finnes
  // ingen side å hente eller strukturert data å parse, så dette går rett på
  // AI-tolkning. Uten AI (avslått/rate-limitert/utilgjengelig) er det ingen
  // fallback utover manuelt skjema, siden regex-parserne over krever HTML.
  if (!url && pastedText) {
    const gated = await getAIGatedMember(supabase);
    if (gated) {
      const plainText = pastedText.slice(0, 12_000);
      const result = await callAI({
        supabase, memberId: gated.memberId, kind: "oppskrift",
        system: buildOppskriftSystemPrompt(),
        messages: [{ role: "user", content: plainText }],
      });
      if (!("error" in result)) {
        const parsed = parseAIJson(result.text, validateImportedRecipe);
        if (parsed) return NextResponse.json({ recipe: { ...parsed, url: null }, aiParsed: true });
      }
    }
    return NextResponse.json(
      { error: "no_structured_data", rawTextPreview: pastedText.slice(0, 500) },
      { status: 422 }
    );
  }

  let html: string;
  try {
    html = await safeFetchHtml(url);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Klarte ikke hente siden." }, { status: 400 });
  }

  const node = findRecipeNode(extractJsonLdBlocks(html));
  let recipe = node ? mapRecipeNode(node) : extractMicrodataRecipe(html);
  let aiParsed = false;

  // AI-fallback KUN når verken JSON-LD eller Microdata/RDFa fant noe —
  // degraderer stille til manuelt skjema om AI er avslått/rate-limitert/feiler.
  if (!recipe) {
    const gated = await getAIGatedMember(supabase);
    if (gated) {
      const plainText = htmlToPlainText(html).slice(0, 12_000);
      const result = await callAI({
        supabase, memberId: gated.memberId, kind: "oppskrift",
        system: buildOppskriftSystemPrompt(),
        messages: [{ role: "user", content: plainText }],
      });
      if (!("error" in result)) {
        const parsed = parseAIJson(result.text, validateImportedRecipe);
        if (parsed) { recipe = parsed; aiParsed = true; }
      }
    }
  }

  if (!recipe) {
    const rawTextPreview = htmlToPlainText(html).slice(0, 500);
    return NextResponse.json(
      { error: "no_structured_data", rawTextPreview },
      { status: 422 }
    );
  }

  return NextResponse.json({ recipe: { ...recipe, url }, aiParsed });
}
