import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { sendTil, type hentNokler } from "@/lib/push";
import { lagVarsler, norskDag, type Avtale, type Familie } from "@/lib/varsler";

type Tjener = SupabaseClient<Database>;
type Nokler = NonNullable<Awaited<ReturnType<typeof hentNokler>>>;
const DOEGN = 86_400_000;

/** Det én familie har på gang rundt nå. */
async function hentFamilie(tjener: Tjener, id: string, naa: Date): Promise<Familie> {
  const fra = new Date(naa.getTime() - DOEGN).toISOString(), til = new Date(naa.getTime() + DOEGN).toISOString(), idag = norskDag(naa);
  const felt = "id,title,start_at,end_at,all_day,location,recurrence,slutter,unntak,event_members(member_id)";
  const [folk, enkle, faste, gjoremal, middag] = await Promise.all([
    tjener.from("members").select("id,name,auth_user_id,household_role").eq("household_id", id).order("created_at"),
    tjener.from("events").select(felt).eq("household_id", id).eq("recurrence", "none").gte("end_at", fra).lte("start_at", til),
    tjener.from("events").select(felt).eq("household_id", id).neq("recurrence", "none").lte("start_at", til),
    tjener.from("todos").select("title,due_date,assigned_to").eq("household_id", id).eq("completed", false).lte("due_date", idag).order("due_date"),
    tjener.from("meals").select("title,recipes(title)").eq("household_id", id).eq("date", idag).limit(1).maybeSingle(),
  ]);
  const m = middag.data as unknown as { title: string | null; recipes: { title: string } | { title: string }[] | null } | null;
  const oppskrift = Array.isArray(m?.recipes) ? m?.recipes[0] : m?.recipes;
  return {
    id, folk: folk.data ?? [], gjoremal: gjoremal.data ?? [], middag: m?.title || oppskrift?.title || null,
    avtaler: [...(enkle.data ?? []), ...(faste.data ?? [])] as unknown as Avtale[],
  };
}

/** Finner det som skal varsles nå, og sender det til telefonene som har slått det på. Kan kjøres så ofte man vil. */
export async function sendVarsler(tjener: Tjener, nokler: Nokler, naa = new Date()): Promise<{ varsler: number; sendt: number }> {
  const { data: telefoner } = await tjener.from("push_subscriptions").select("*").order("created_at").limit(1000);
  if (!telefoner?.length) return { varsler: 0, sendt: 0 };
  const { data: medlemmer } = await tjener.from("members").select("household_id").in("auth_user_id", [...new Set(telefoner.map((t) => t.auth_user_id))]);

  let varsler = 0, sendt = 0;
  for (const id of new Set((medlemmer ?? []).map((m) => m.household_id))) {
    const familie = await hentFamilie(tjener, id, naa);
    const konto = new Map(familie.folk.map((p) => [p.id, p.auth_user_id]));
    const telefonerTil = (medlem: string, type: "avtale" | "dagen") => telefoner.filter((t) => t.auth_user_id === konto.get(medlem) && (type === "avtale" ? t.avtaler : t.dagen));
    const aktuelle = lagVarsler(familie, naa).filter((v) => telefonerTil(v.member_id, v.type).length);
    if (!aktuelle.length) continue;
    // Databasen avviser det som er varslet før. Bare radene som faktisk ble nye, kommer tilbake og blir sendt.
    const { data: nye, error } = await tjener.from("notifications").upsert(aktuelle, { onConflict: "member_id,type,ref_id,forekomst", ignoreDuplicates: true }).select("member_id,type,title,body,url,ref_id");
    if (error) { console.error("varsler ble ikke lagret", error.code); continue; }
    varsler += nye.length;
    const svar = await Promise.all(nye.flatMap((v) => telefonerTil(v.member_id, v.type as "avtale" | "dagen").map((t) =>
      sendTil(tjener, nokler, t, { title: v.title, body: v.body ?? "", url: v.url ?? "/app", tag: `${v.type}-${v.ref_id}` }, v.type === "avtale" ? 1800 : 4 * 3600))));
    sendt += svar.filter((s) => s === "sendt").length;
  }
  return { varsler, sendt };
}
