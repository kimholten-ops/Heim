import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";
import { forekomster, norskDagAv, type Forekomst } from "@/lib/gjentakelse";
import { isoDag } from "@/lib/dato";

type Db = SupabaseClient<Database>;
export type HendelseRad = {
  id: string; title: string; start_at: string; end_at: string; all_day: boolean;
  location: string | null; recurrence: string; import_id: string | null;
  slutter: string | null; unntak: string[]; serie_id: string | null;
  event_members: { member_id: string }[];
};
export type Hendelse = Forekomst<HendelseRad>;

const FELT = "id,title,start_at,end_at,all_day,location,recurrence,import_id,slutter,unntak,serie_id,event_members(member_id)";

const SIDE = 1000;   // Supabase gir høyst så mange rader om gangen

/** Alle hendelser som berører tidsrommet, med gjentakelser regnet ut. Null når de ikke lot seg hente, for det er ikke det samme som ingen avtaler. */
export async function provHendelser(supabase: Db, householdId: string, fra: Date, til: Date): Promise<Hendelse[] | null> {
  const enkle = async () => {
    const alle: unknown[] = [];
    for (let n = 0; ; n += SIDE) {
      const { data, error } = await supabase.from("events").select(FELT).eq("household_id", householdId).eq("recurrence", "none")
        .lte("start_at", til.toISOString()).gte("end_at", fra.toISOString()).order("start_at").order("id").range(n, n + SIDE - 1);
      if (error || !data) return null;
      alle.push(...data);
      if (data.length < SIDE) return alle;
    }
  };
  const [vanlige, serier] = await Promise.all([
    enkle(),
    supabase.from("events").select(FELT).eq("household_id", householdId).neq("recurrence", "none").lte("start_at", til.toISOString()),
  ]);
  if (!vanlige || serier.error || !serier.data) return null;
  return forekomster([...vanlige, ...serier.data] as unknown as HendelseRad[], fra, til);
}

/** Siste dag hendelsen er på. Slutter den ved midnatt, er det dagen før. */
export const sisteDag = (h: Hendelse) => isoDag(new Date(Math.max(Date.parse(h.start_at), Date.parse(h.end_at) - 1)));

/** Hendelsene på én dag. En tur over flere dager vises alle dagene. Heldags først, så etter klokka. */
export function paaDag(hendelser: Hendelse[], dag: Date): Hendelse[] {
  const d = isoDag(dag);
  return hendelser
    .filter((h) => isoDag(new Date(h.start_at)) <= d && sisteDag(h) >= d)
    .sort(rekkefolge);
}
export const rekkefolge = (a: Hendelse, b: Hendelse) => Number(b.all_day) - Number(a.all_day) || Date.parse(a.start_at) - Date.parse(b.start_at);

type NyHendelse = { title: string; date: string; startTime: string | null; endTime: string | null; location: string | null; members?: string[] };

export function enTimeEtter(tid: string): string {
  const [h, m] = tid.split(":").map(Number);
  return h >= 23 ? "23:59" : `${String(h + 1).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Ny starttid: avtalen varer like lenge som før, men ikke forbi midnatt. */
export function flyttSlutt(fra: string | null, til: string | null, nyFra: string | null): string | null {
  if (!nyFra || !fra || !til) return null;
  const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const slutt = Math.min(min(nyFra) + Math.max(0, min(til) - min(fra)), 23 * 60 + 59);
  return `${String(Math.floor(slutt / 60)).padStart(2, "0")}:${String(slutt % 60).padStart(2, "0")}`;
}

/** Hva en endring i en fast avtale skal gjelde for. */
export type Omfang = "denne" | "resten" | "alle";
type Avtale = { id?: string; title: string; start: Date; slutt: Date; heldag: boolean; sted: string | null; gjenta: string; slutter?: string | null; folk: string[] };

/** Lagrer avtalen og hvem den gjelder i ett. Går noe galt, er ingenting lagret. */
export async function lagreAvtale(supabase: Db, householdId: string, a: Avtale): Promise<boolean> {
  const { data, error } = await supabase.rpc("lagre_avtale", {
    p_household_id: householdId, p_title: a.title, p_start: a.start.toISOString(), p_end: a.slutt.toISOString(), p_all_day: a.heldag,
    p_location: a.sted, p_recurrence: a.gjenta, p_members: a.folk, ...(a.id ? { p_id: a.id } : {}), ...(a.slutter ? { p_slutter: a.slutter } : {}),
  });
  return !error && Boolean(data);
}

/** Endrer bare den ene gangen, eller alle fra og med den. dag er dagen gangen egentlig skulle vært. */
export async function endreGang(supabase: Db, serieId: string, dag: string, omfang: "denne" | "resten", a: Avtale): Promise<boolean> {
  const { data, error } = await supabase.rpc("endre_gang", {
    p_id: serieId, p_dag: dag, p_resten: omfang === "resten", p_title: a.title, p_start: a.start.toISOString(), p_end: a.slutt.toISOString(),
    p_all_day: a.heldag, p_location: a.sted, p_members: a.folk, p_recurrence: a.gjenta, ...(a.slutter ? { p_slutter: a.slutter } : {}),
  });
  return !error && Boolean(data);
}

/** Sletter en avtale. I en fast avtale kan det gjelde én gang, alle fra og med den, eller alle. */
export async function slettAvtale(supabase: Db, h: Hendelse, omfang: Omfang): Promise<boolean> {
  const { error } = omfang === "alle"
    ? await supabase.from("events").delete().eq("id", h.id)
    : await supabase.rpc("avlys_gang", { p_id: h.id, p_dag: norskDagAv(h.start_at), p_resten: omfang === "resten" });
  return !error;
}

export function lagreHendelse(supabase: Db, householdId: string, n: NyHendelse): Promise<boolean> {
  const heldag = !n.startTime;
  return lagreAvtale(supabase, householdId, {
    title: n.title, heldag, sted: n.location, gjenta: "none", folk: n.members ?? [],
    start: new Date(`${n.date}T${heldag ? "00:00:00" : n.startTime}`),
    slutt: new Date(`${n.date}T${heldag ? "23:59:59" : n.endTime ?? enTimeEtter(n.startTime!)}`),
  });
}

/** Id-en til den første lista, eller en ny hvis husholdningen ikke har noen. Null når vi ikke vet, så det ikke blir to lister. */
export async function forsteListe(supabase: Db, householdId: string, slags: "gjoremal" | "handle"): Promise<string | null> {
  if (slags === "gjoremal") {
    const { data, error } = await supabase.from("todo_lists").select("id").eq("household_id", householdId).order("created_at").limit(1).maybeSingle();
    if (data || error) return data?.id ?? null;
    const ny = await supabase.from("todo_lists").insert({ household_id: householdId, name: "Hjemme", icon: "", color: "#15324d" }).select("id").single();
    return ny.data?.id ?? null;
  }
  const { data, error } = await supabase.from("lists").select("id").eq("household_id", householdId).eq("type", "shopping").order("created_at").limit(1).maybeSingle();
  if (data || error) return data?.id ?? null;
  const ny = await supabase.from("lists").insert({ household_id: householdId, name: "Handleliste", type: "shopping" }).select("id").single();
  return ny.data?.id ?? null;
}
