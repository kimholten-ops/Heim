import ICAL from "ical.js";
import { veggtid } from "@/lib/oslo";

export type ImportRad = {
  title: string; location: string | null; notes: string | null;
  start_at: string; end_at: string; all_day: boolean; external_uid: string;
};

const MAKS_PER_HENDELSE = 500;
const MAKS_HOPP = 20_000;   // daglig i over 50 år; stopper filer som gjentar seg hvert sekund

/** Tidspunktet, også når kalenderen bare oppgir en dato eller en tid uten tidssone. */
function tidspunkt(t: ICAL.Time, tzid?: string): Date {
  if (t.isDate) return veggtid(t.year, t.month, t.day);
  if (t.zone && t.zone !== ICAL.Timezone.localTimezone) return t.toJSDate();
  return veggtid(t.year, t.month, t.day, t.hour, t.minute, t.second, tzid);
}

/** Leser en kalenderfil til rader for databasen, med gjentakelser lagt ut én og én i tidsrommet. */
export function lesKalender(tekst: string, fra: Date, til: Date): ImportRad[] {
  const rader: ImportRad[] = [];
  for (const vevent of new ICAL.Component(ICAL.parse(tekst)).getAllSubcomponents("vevent")) {
    let h: ICAL.Event;
    try { h = new ICAL.Event(vevent); } catch { continue; }
    if (!h.uid || !h.startDate) continue;

    const sone = (navn: string) => vevent.getFirstProperty(navn)?.getFirstParameter("tzid");
    const felles = { title: h.summary || "Uten tittel", location: h.location || null, notes: h.description || null };
    const legg = (fraT: ICAL.Time, tilT: ICAL.Time | null, uid: (start: string) => string) => {
      const start = tidspunkt(fraT, sone("dtstart"));
      let slutt = tilT ? tidspunkt(tilT, sone("dtend") ?? sone("dtstart")) : start;
      // I kalenderfiler er sluttdagen dagen etter den siste. Heim lagrer siste dag til 23:59:59.
      if (fraT.isDate) slutt = new Date(Math.max(slutt.getTime(), veggtid(fraT.year, fraT.month, fraT.day + 1).getTime()) - 1000);
      if (slutt < start) slutt = start;
      rader.push({ ...felles, start_at: start.toISOString(), end_at: slutt.toISOString(), all_day: fraT.isDate, external_uid: uid(start.toISOString()) });
    };

    if (!h.isRecurring()) { legg(h.startDate, h.endDate, () => h.uid); continue; }
    try {
      const gang = h.iterator();
      let neste: ICAL.Time | null;
      for (let lagt = 0, hopp = 0; lagt < MAKS_PER_HENDELSE && hopp < MAKS_HOPP && (neste = gang.next()); hopp++) {
        const t = tidspunkt(neste, sone("dtstart"));
        if (t > til) break;
        if (t < fra) continue;
        const d = h.getOccurrenceDetails(neste);
        legg(d.startDate, d.endDate, (start) => `${h.uid}-${start}`);
        lagt++;
      }
    } catch { /* Ugyldig gjentakelse. Resten av kalenderen leses likevel. */ }
  }
  return rader;
}
