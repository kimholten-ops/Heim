// Regner ut hvilke varsler som skal sendes nå. Ren funksjon uten nett og database, så alt kan prøves i tester.
// Kjører på en tjener der klokka er i UTC. Derfor regnes alt om til norsk tid først (src/lib/oslo.ts).
import { forekomster, type KanGjentas } from "@/lib/gjentakelse";
import { isoDag, plussDager, startAvDag, stor } from "@/lib/dato";
import { fraVegg, tilVegg } from "@/lib/oslo";
import { fornavn } from "@/lib/folk";

export type Person = { id: string; name: string; auth_user_id: string | null; household_role: string };
export type Avtale = KanGjentas & { id: string; title: string; all_day: boolean; location: string | null; event_members: { member_id: string }[] };
export type Familie = {
  id: string; folk: Person[]; avtaler: Avtale[];
  gjoremal: { title: string; due_date: string | null; assigned_to: string | null }[];
  middag: string | null;
};
export type Varsel = {
  household_id: string; member_id: string; type: "avtale" | "dagen";
  title: string; body: string; url: string; ref_id: string; forekomst: string;
};

export const MINUTTER_FOER = 30;
const MORGEN = { hverdag: 7, helg: 9 };
const MORGEN_VARER = 30;   // minutter. Kommer sjekken senere enn dette, er det ikke lenger en morgenmelding.
const MAKS_LINJER = 5;

const klokke = (vegg: Date) => `${String(vegg.getHours()).padStart(2, "0")}.${String(vegg.getMinutes()).padStart(2, "0")}`;
const ogListe = (ord: string[]) => (ord.length < 2 ? ord.join("") : `${ord.slice(0, -1).join(", ")} og ${ord[ord.length - 1]}`);

/** Forekomstene i norsk tid. start og slutt er klokka på veggen, og startTid er det ekte tidspunktet. */
function paaVeggen(avtaler: Avtale[], fra: Date, til: Date) {
  const vegg = avtaler.map((a) => ({ ...a, start_at: tilVegg(a.start_at).toISOString(), end_at: tilVegg(a.end_at).toISOString() }));
  return forekomster(vegg, fra, til, isoDag).map((a) => ({ ...a, start: new Date(a.start_at), slutt: new Date(a.end_at), startTid: fraVegg(new Date(a.start_at)).toISOString() }));
}

const harKonto = (p: Person) => Boolean(p.auth_user_id);
const med = (a: Avtale, folk: Person[]) => folk.filter((p) => a.event_members.some((m) => m.member_id === p.id));

/** Hvem som skal ha beskjed. Har avtalen et barn uten egen konto, får alle de voksne i familien den. */
export function mottakere(a: Avtale, folk: Person[]): Person[] {
  const invitert = med(a, folk), voksne = folk.filter((p) => harKonto(p) && p.household_role !== "gjest");
  if (!invitert.length) return voksne;
  const ut = invitert.filter(harKonto);
  return invitert.every(harKonto) ? ut : [...new Set([...ut, ...voksne])];
}

/** «Sander: Fotball» når det gjelder andre enn den som får varselet. */
function tittel(a: Avtale, folk: Person[], til: Person): string {
  const andre = med(a, folk).filter((p) => p.id !== til.id);
  return andre.length && !a.event_members.some((m) => m.member_id === til.id) ? `${ogListe(andre.map((p) => fornavn(p.name)))}: ${a.title}` : a.title;
}

/** Avtaler som begynner om en halvtime eller mindre, og som ikke har begynt. */
function avtalevarsler(f: Familie, naa: Date): Varsel[] {
  const vegg = tilVegg(naa), til = new Date(vegg.getTime() + MINUTTER_FOER * 60_000);
  return paaVeggen(f.avtaler.filter((a) => !a.all_day), vegg, til)
    .filter((a) => a.start > vegg && a.start <= til)
    .flatMap((a) => mottakere(a, f.folk).map((p) => ({
      household_id: f.id, member_id: p.id, type: "avtale" as const, title: tittel(a, f.folk, p),
      body: `Begynner ${klokke(a.start)}${a.location ? `, ${a.location}` : ""}`, url: "/app/kalender", ref_id: a.id, forekomst: a.startTid,
    })));
}

/** Dagen i dag, kl. 7 på hverdager og kl. 9 i helgen. Tomme dager gir ikke noe varsel. */
function morgenvarsler(f: Familie, naa: Date): Varsel[] {
  const vegg = tilVegg(naa), helg = vegg.getDay() === 0 || vegg.getDay() === 6;
  const sidenMorgen = vegg.getHours() * 60 + vegg.getMinutes() - (helg ? MORGEN.helg : MORGEN.hverdag) * 60;
  if (sidenMorgen < 0 || sidenMorgen >= MORGEN_VARER) return [];

  const dag = startAvDag(vegg), idag = isoDag(vegg), slutt = new Date(plussDager(dag, 1).getTime() - 1);
  const avtaler = paaVeggen(f.avtaler, dag, slutt)
    .filter((a) => a.start < slutt && (a.slutt > dag || a.start >= dag))
    .sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.start.getTime() - b.start.getTime());

  return f.folk.filter(harKonto).flatMap((p) => {
    const gjoremal = p.household_role === "gjest" ? [] : f.gjoremal.filter((g) => g.due_date && g.due_date <= idag && (!g.assigned_to || g.assigned_to === p.id));
    if (!avtaler.length && !gjoremal.length) return [];
    const linjer = avtaler.map((a) => `${a.all_day || a.start < dag ? "" : `${klokke(a.start)} `}${tittel(a, f.folk, p)}`);
    const vist = linjer.length > MAKS_LINJER ? [...linjer.slice(0, MAKS_LINJER - 1), `og ${linjer.length - MAKS_LINJER + 1} til`] : linjer;
    if (gjoremal.length) vist.push(gjoremal.length > 2 ? `${gjoremal.length} gjøremål` : `Husk: ${ogListe(gjoremal.map((g) => g.title))}`);
    if (f.middag) vist.push(`Middag: ${f.middag}`);
    return [{
      household_id: f.id, member_id: p.id, type: "dagen" as const, title: stor(dag.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" })),
      body: vist.join("\n"), url: "/app", ref_id: f.id, forekomst: fraVegg(dag).toISOString(),
    }];
  });
}

export const lagVarsler = (f: Familie, naa: Date): Varsel[] => [...avtalevarsler(f, naa), ...morgenvarsler(f, naa)];
/** Dagen i dag i Norge, som 2027-01-31. Til å hente dagens middag og gjøremål. */
export const norskDag = (naa: Date) => isoDag(tilVegg(naa));
