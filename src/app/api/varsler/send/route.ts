import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { hentNokler } from "@/lib/push";
import { sendVarsler } from "@/lib/send-varsler";
import { hentForfalteKalendere } from "@/lib/calendar-import-sync";

export const runtime = "nodejs";
export const maxDuration = 60;

// Kalles av tidsplanen i databasen hvert femte minutt (supabase/tidsplan.sql). Bare den kjenner nøkkelen.
export async function POST(req: NextRequest) {
  const oppgitt = Buffer.from(req.headers.get("authorization") ?? "");
  if (oppgitt.length < 40) return NextResponse.json({ error: "Ingen adgang." }, { status: 401 });
  const tjener = createServiceClient();
  const nokler = tjener && await hentNokler(tjener);
  if (!tjener || !nokler) return NextResponse.json({ error: "Varsler er ikke satt opp." }, { status: 503 });
  const riktig = Buffer.from(`Bearer ${nokler.utloser}`);
  if (oppgitt.length !== riktig.length || !timingSafeEqual(oppgitt, riktig)) return NextResponse.json({ error: "Ingen adgang." }, { status: 401 });
  // Varslene først, for de haster. Kalendere fra skole og lag tas etterpå.
  const varsler = await sendVarsler(tjener, nokler);
  return NextResponse.json({ ...varsler, kalendere: await hentForfalteKalendere(tjener) });
}
