import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeFetchText } from "@/lib/safe-fetch";
import { ADRESSE } from "@/lib/oppsett";
import { checkRateLimit, checkIpRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  extractJsonLdBlocks, findRecipeNode, mapRecipeNode, extractMicrodataRecipe, htmlToPlainText,
} from "@/lib/recipe-parse";

export const runtime = "nodejs";

const MAX_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

async function safeFetchHtml(rawUrl: string): Promise<string> {
  return safeFetchText(rawUrl, {
    maxBytes: MAX_BYTES,
    timeoutMs: FETCH_TIMEOUT_MS,
    userAgent: `Heim/1.0 (+${ADRESSE})`,
  });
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
  try {
    const body = await req.json();
    url = String(body?.url ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Ugyldig forespørsel." }, { status: 400 });
  }
  if (!url) return NextResponse.json({ error: "Mangler lenke." }, { status: 400 });

  let html: string;
  try {
    html = await safeFetchHtml(url);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Klarte ikke hente siden." }, { status: 400 });
  }

  const node = findRecipeNode(extractJsonLdBlocks(html));
  const recipe = node ? mapRecipeNode(node) : extractMicrodataRecipe(html);

  if (!recipe) {
    const rawTextPreview = htmlToPlainText(html).slice(0, 500);
    return NextResponse.json(
      { error: "no_structured_data", rawTextPreview },
      { status: 422 }
    );
  }

  return NextResponse.json({ recipe: { ...recipe, url } });
}
