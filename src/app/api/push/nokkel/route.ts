import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { hentNokler } from "@/lib/push";

export const runtime = "nodejs";

// Den offentlige nøkkelen telefonen trenger for å si ja til varsler fra Heim.
export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget." }, { status: 401 });
  const tjener = createServiceClient();
  const nokler = tjener && await hentNokler(tjener);
  if (!nokler) return NextResponse.json({ error: "Varsler er ikke satt opp." }, { status: 503 });
  return NextResponse.json({ nokkel: nokler.offentlig }, { headers: { "Cache-Control": "no-store" } });
}
