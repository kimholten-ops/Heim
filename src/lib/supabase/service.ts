import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

// Service-role-klient — omgår RLS fullstendig. Skal KUN brukes der RLS av
// design gjør noe uoppnåelig for vanlige klienter:
//   - ip_rate_limits (0011): tabell uten RLS-policies i det hele tatt.
//   - push_subscriptions: et abonnement er kun lesbart av eieren selv.
//   - /api/varsler/send (0027): tidsplanen har ingen innlogget bruker, men må lese
//     avtaler, gjøremål og middag for familiene som har slått på varsler. Hver familie
//     hentes for seg og med egen household_id (src/lib/send-varsler.ts), og svaret
//     fra ruta er bare tall. Den samme ruta henter kalendere med lenke (src/lib/calendar-import-sync.ts),
//     og radene får household_id fra kalenderen de hører til.
// ALDRI bruk denne klienten i noe som svarer en bruker med innhold — RLS er det eneste
// som holder husholdninger adskilt i resten av appen, og denne klienten omgår den.
//
// Krever SUPABASE_SERVICE_ROLE_KEY (server-only, ALDRI NEXT_PUBLIC_) satt i Vercel.
// Returnerer null hvis nøkkelen mangler — IP-rate-limiting skal da bare skrus av
// stille, ikke krasje appen.
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!key || !url) return null;
  return createClient<Database>(url, key, { auth: { persistSession: false } });
}
