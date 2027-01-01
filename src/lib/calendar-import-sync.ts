import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { safeFetchText } from "@/lib/safe-fetch";
import { ADRESSE } from "@/lib/oppsett";
import { lesKalender, type ImportRad } from "@/lib/ics-import";

type Db = SupabaseClient<Database>;
const MAX_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const WINDOW_PAST_MONTHS = 1;
const WINDOW_FUTURE_MONTHS = 12;
const PULJE = 500;   // rader om gangen
const TIMER_MELLOM = 6;
const MAKS_PER_GANG = 2;   // tidsplanen går hvert femte minutt, så alle kommer fort til tur

/** Id-ene til avtalene som ikke lenger står i kalenderen. Null når de ikke lot seg hente. */
async function forsvunnet(supabase: Db, importId: string, behold: Set<string>): Promise<string[] | null> {
  const ut: string[] = [];
  for (let n = 0; ; n += PULJE) {
    const { data, error } = await supabase.from("events").select("id, external_uid").eq("import_id", importId).order("id").range(n, n + PULJE - 1);
    if (error) return null;
    ut.push(...data.filter((e) => e.external_uid && !behold.has(e.external_uid)).map((e) => e.id));
    if (data.length < PULJE) return ut;
  }
}

/** hentTekst byttes bare ut i testene. */
export async function syncCalendarImport(supabase: Db, importId: string, hentTekst: typeof safeFetchText = safeFetchText): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const { data: imp, error: impErr } = await supabase.from("calendar_imports").select("id, household_id, source_url, color").eq("id", importId).maybeSingle();
  if (impErr || !imp) return { ok: false, error: "Fant ikke kalenderen." };
  const feil = async (melding: string) => {
    await supabase.from("calendar_imports").update({ last_error: melding }).eq("id", importId);
    return { ok: false as const, error: melding };
  };
  await supabase.from("calendar_imports").update({ provd_at: new Date().toISOString() }).eq("id", importId);

  let tekst: string;
  try {
    tekst = await hentTekst(imp.source_url, { maxBytes: MAX_BYTES, timeoutMs: FETCH_TIMEOUT_MS, userAgent: `Heim/1.0 (+${ADRESSE})` });
  } catch {
    return feil("Fikk ikke hentet kalenderen. Sjekk at lenken fortsatt virker.");
  }
  let lest: ImportRad[];
  try {
    const fra = new Date(), til = new Date();
    fra.setMonth(fra.getMonth() - WINDOW_PAST_MONTHS); til.setMonth(til.getMonth() + WINDOW_FUTURE_MONTHS);
    lest = lesKalender(tekst, fra, til);
  } catch {
    return feil("Lenken fører ikke til en kalender.");
  }

  const rader = lest.map((r) => ({ ...r, household_id: imp.household_id, import_id: imp.id, color: imp.color, recurrence: "none" }));
  for (let n = 0; n < rader.length; n += PULJE) {
    const { error } = await supabase.from("events").upsert(rader.slice(n, n + PULJE), { onConflict: "import_id,external_uid" });
    if (error) { console.error("kalender ble ikke lagret", error.code); return feil("Avtalene ble ikke lagret. Prøv igjen."); }
  }
  // Det som er avlyst eller tatt ut av kalenderen, skal bort her også
  const borte = await forsvunnet(supabase, importId, new Set(rader.map((r) => r.external_uid)));
  if (!borte) return feil("Avtalene ble ikke lagret. Prøv igjen.");
  for (let n = 0; n < borte.length; n += 100) {
    const { error } = await supabase.from("events").delete().in("id", borte.slice(n, n + 100));
    if (error) return feil("Avlyste avtaler ble ikke fjernet. Prøv igjen.");
  }

  await supabase.from("calendar_imports").update({ last_synced_at: new Date().toISOString(), last_error: null }).eq("id", importId);
  return { ok: true, count: rader.length };
}

/** Kalles av tidsplanen. Henter kalenderne som ikke er prøvd de siste seks timene, et par om gangen. */
export async function hentForfalteKalendere(tjener: Db, naa = new Date()): Promise<number> {
  const grense = new Date(naa.getTime() - TIMER_MELLOM * 3_600_000).toISOString();
  const { data } = await tjener.from("calendar_imports").select("id").or(`provd_at.is.null,provd_at.lt.${grense}`).order("provd_at", { nullsFirst: true }).limit(MAKS_PER_GANG);
  let hentet = 0;
  for (const k of data ?? []) if ((await syncCalendarImport(tjener, k.id)).ok) hentet++;
  return hentet;
}
