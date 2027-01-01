import { createClient } from "@/lib/supabase/server";
import { safeFetchText } from "@/lib/safe-fetch";
import { ADRESSE } from "@/lib/oppsett";
import { lesKalender, type ImportRad } from "@/lib/ics-import";

const MAX_BYTES = 5 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const WINDOW_PAST_MONTHS = 1;
const WINDOW_FUTURE_MONTHS = 12;

export async function syncCalendarImport(importId: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const supabase = await createClient();

  const { data: imp, error: impErr } = await supabase
    .from("calendar_imports")
    .select("id, household_id, source_url, color")
    .eq("id", importId)
    .maybeSingle();
  if (impErr || !imp) return { ok: false, error: "Fant ikke importen." };

  let rows: (ImportRad & { household_id: string; import_id: string; color: string; recurrence: string })[];
  try {
    const text = await safeFetchText(imp.source_url, {
      maxBytes: MAX_BYTES,
      timeoutMs: FETCH_TIMEOUT_MS,
      userAgent: `Heim/1.0 (+${ADRESSE})`,
    });
    const fra = new Date(), til = new Date();
    fra.setMonth(fra.getMonth() - WINDOW_PAST_MONTHS); til.setMonth(til.getMonth() + WINDOW_FUTURE_MONTHS);
    rows = lesKalender(text, fra, til).map((r) => ({ ...r, household_id: imp.household_id, import_id: imp.id, color: imp.color, recurrence: "none" }));
  } catch (e) {
    const message = e instanceof Error ? e.message : "Klarte ikke hente eller lese kalenderen.";
    await supabase.from("calendar_imports").update({ last_error: message }).eq("id", importId);
    return { ok: false, error: message };
  }

  const { error: upsertErr } = await supabase
    .from("events")
    .upsert(rows, { onConflict: "import_id,external_uid" });
  if (upsertErr) {
    await supabase.from("calendar_imports").update({ last_error: upsertErr.message }).eq("id", importId);
    return { ok: false, error: upsertErr.message };
  }

  const keepUids = new Set(rows.map((r) => r.external_uid));
  const { data: existing } = await supabase
    .from("events")
    .select("id, external_uid")
    .eq("import_id", importId);
  const staleIds = (existing ?? [])
    .filter((e) => e.external_uid && !keepUids.has(e.external_uid))
    .map((e) => e.id);
  if (staleIds.length > 0) {
    await supabase.from("events").delete().in("id", staleIds);
  }

  await supabase.from("calendar_imports").update({ last_synced_at: new Date().toISOString(), last_error: null }).eq("id", importId);
  return { ok: true, count: rows.length };
}
