import "server-only";
import webpush from "web-push";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { ADRESSE } from "@/lib/oppsett";
import { gyldigEndepunkt } from "@/lib/endepunkt";

type Tjener = SupabaseClient<Database>;
type Telefon = Database["public"]["Tables"]["push_subscriptions"]["Row"];
export type PushMelding = { title: string; body?: string; url?: string; tag?: string };
type Nokler = { utloser: string; offentlig: string; privat: string };

/**
 * Nøklene som viser telefonene at varselet kommer fra Heim. De ligger i databasens Vault, ikke i koden og ikke i Vercel.
 * Nøkkelparet lages første gang det trengs. Byttes det, må alle slå på varsler på nytt.
 */
export async function hentNokler(tjener: Tjener): Promise<Nokler | null> {
  const les = async () => (await tjener.rpc("varselnokler")).data?.[0] ?? null;
  let n = await les();
  if (n && !n.privat) {
    const par = webpush.generateVAPIDKeys();
    await tjener.rpc("lagre_varselnokler", { p_offentlig: par.publicKey, p_privat: par.privateKey });
    n = await les();
  }
  return n?.offentlig && n.privat ? { utloser: n.utloser, offentlig: n.offentlig, privat: n.privat } : null;
}

/** Sender til én telefon. Er adressen død eller fremmed, slettes den. */
export async function sendTil(tjener: Tjener, nokler: Nokler, t: Telefon, melding: PushMelding, sekunder = 1800): Promise<"sendt" | "borte" | "feil"> {
  const fjern = async () => { await tjener.from("push_subscriptions").delete().eq("id", t.id); return "borte" as const; };
  if (!gyldigEndepunkt(t.endpoint)) return fjern();
  for (let forsok = 0; forsok < 2; forsok++) {
    try {
      await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth_key } }, JSON.stringify(melding), {
        vapidDetails: { subject: ADRESSE, publicKey: nokler.offentlig, privateKey: nokler.privat }, TTL: sekunder, urgency: "high", timeout: 10_000,
      });
      return "sendt";
    } catch (e) {
      const kode = (e as { statusCode?: number })?.statusCode;
      if (kode === 404 || kode === 410) return fjern();
      if (kode && kode < 500 && kode !== 429) { console.error("push avvist", kode, new URL(t.endpoint).host); return "feil"; }
    }
  }
  return "feil";
}
