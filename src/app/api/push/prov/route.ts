import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { checkRateLimit } from "@/lib/rate-limit";
import { hentNokler, sendTil } from "@/lib/push";

export const runtime = "nodejs";

// Sender et prøvevarsel til telefonen som ber om det.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Ikke innlogget." }, { status: 401 });
  if (!await checkRateLimit(supabase, "push-prov", 5, 10)) return NextResponse.json({ error: "Vent litt før du prøver igjen." }, { status: 429 });

  const endpoint = String((await req.json().catch(() => null))?.endpoint ?? "");
  // Brukerens egen innlogging, så ingen kan sende til en telefon som ikke er deres.
  const { data: telefon } = await supabase.from("push_subscriptions").select("*").eq("endpoint", endpoint).eq("auth_user_id", user.id).maybeSingle();
  const tjener = createServiceClient();
  const nokler = tjener && await hentNokler(tjener);
  if (!telefon || !tjener || !nokler) return NextResponse.json({ error: "Varsler er ikke slått på her." }, { status: 404 });
  const svar = await sendTil(tjener, nokler, telefon, { title: "Varsler virker", body: "Slik ser det ut når Heim sier fra.", url: "/app/familie", tag: "prove" }, 300);
  return svar === "sendt" ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Varselet kom ikke fram. Slå varsler av og på igjen." }, { status: 502 });
}
