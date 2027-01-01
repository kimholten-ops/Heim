// Varsler på denne telefonen. Telefonen spør bare om lov når noen trykker på knappen.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

export type Valg = { avtaler: boolean; dagen: boolean };
export type Tilstand =
  | { steg: "hjemskjerm" }          // iPhone: varsler finnes først når Heim ligger på hjemskjermen
  | { steg: "mangler" }             // nettleseren kan ikke vise varsler
  | { steg: "sperret" }             // brukeren har sagt nei, og må åpne for det i telefonens innstillinger
  | { steg: "av" }
  | { steg: "paa"; adresse: string; valg: Valg };

export const erInstallert = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
// iPad sier at den er en Mac, men bare iPad har berøringsskjerm.
export const erApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const erAndroid = () => /Android/.test(navigator.userAgent);

const stottes = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const registrering = () => Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, nei) => setTimeout(() => nei(new Error("ingen tjenestearbeider")), 8000))]);

/** Hvor langt denne telefonen har kommet. Databasen har siste ord, så en telefon som er logget ut, regnes som av. */
export async function lesTilstand(supabase: SupabaseClient<Database>): Promise<Tilstand> {
  if (erApple() && !erInstallert()) return { steg: "hjemskjerm" };
  if (!stottes()) return { steg: "mangler" };
  if (Notification.permission === "denied") return { steg: "sperret" };
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return { steg: "av" };
  const { data } = await supabase.from("push_subscriptions").select("avtaler,dagen").eq("endpoint", sub.endpoint).maybeSingle();
  return data ? { steg: "paa", adresse: sub.endpoint, valg: data } : { steg: "av" };
}

function tilBytes(nokkel: string): Uint8Array<ArrayBuffer> {
  const raa = atob((nokkel + "=".repeat((4 - (nokkel.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raa, (c) => c.charCodeAt(0));
}
const likNokkel = (sub: PushSubscription, nokkel: Uint8Array) => {
  const a = sub.options.applicationServerKey && new Uint8Array(sub.options.applicationServerKey);
  return !!a && a.length === nokkel.length && a.every((b, i) => b === nokkel[i]);
};
const send = (vei: string, data: unknown) => fetch(vei, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });

/** Slår på varsler. Må kalles rett fra et trykk, ellers sier iPhone nei. Gir en feilmelding, eller null når det gikk. */
export async function slaaPaa(): Promise<string | null> {
  const svar = await Notification.requestPermission();
  if (svar !== "granted") return svar === "denied" ? "Telefonen sa nei til varsler." : "Du må svare ja på spørsmålet fra telefonen.";
  try {
    const hentet = await fetch("/api/push/nokkel");
    if (!hentet.ok) return "Varsler er ikke satt opp ennå. Prøv igjen senere.";
    const nokkel = tilBytes((await hentet.json()).nokkel);
    const reg = await registrering();
    let sub = await reg.pushManager.getSubscription();
    if (sub && !likNokkel(sub, nokkel)) { await sub.unsubscribe(); sub = null; }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: nokkel });
    const { endpoint, keys } = sub.toJSON();
    const lagret = await send("/api/push/subscribe", { endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
    return lagret.ok ? null : "Varsler ble ikke slått på. Prøv igjen.";
  } catch {
    return "Varsler ble ikke slått på. Sjekk at du har nett, og prøv igjen.";
  }
}

export async function slaaAv(): Promise<void> {
  const reg = await navigator.serviceWorker?.getRegistration();
  const sub = await reg?.pushManager?.getSubscription();
  if (!sub) return;
  await send("/api/push/unsubscribe", { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

export async function prov(adresse: string): Promise<string | null> {
  const svar = await send("/api/push/prov", { endpoint: adresse }).catch(() => null);
  return svar?.ok ? null : (await svar?.json().catch(() => null))?.error ?? "Varselet ble ikke sendt. Sjekk at du har nett.";
}

/** Før noen logger ut: telefonen skal ikke få flere varsler om familien, og ingenting skal ligge igjen på den. */
export async function ryddTelefonen(): Promise<void> {
  try {
    await slaaAv();
    for (const navn of await caches.keys()) if (!navn.includes("precache")) await caches.delete(navn);
  } catch { /* uten tjenestearbeider eller mellomlager er det ingenting å rydde */ }
}
