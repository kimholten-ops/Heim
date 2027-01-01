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

const avlyst = (h: ICAL.Event) => String(h.component.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED";

/** Leser en kalenderfil til rader for databasen, med gjentakelser lagt ut én og én i tidsrommet. Det som er avlyst, blir ikke med. */
export function lesKalender(tekst: string, fra: Date, til: Date): ImportRad[] {
  const rader = new Map<string, ImportRad>();   // samme uid to ganger i fila er samme avtale, og den siste gjelder
  const hendelser: ICAL.Event[] = [];
  for (const vevent of new ICAL.Component(ICAL.parse(tekst)).getAllSubcomponents("vevent")) {
    try { const h = new ICAL.Event(vevent); if (h.uid && h.startDate) hendelser.push(h); } catch { /* ødelagt hendelse, resten leses */ }
  }
  const serier = new Set(hendelser.filter((h) => !h.isRecurrenceException()).map((h) => h.uid));

  for (const h of hendelser) {
    if (avlyst(h)) continue;
    // En endret gang i en serie leses sammen med serien under. Står den alene i fila, er den en vanlig avtale.
    if (h.isRecurrenceException() && serier.has(h.uid)) continue;

    const legg = (kilde: ICAL.Event, fraT: ICAL.Time, tilT: ICAL.Time | null, uid: (start: string) => string) => {
      const sone = (navn: string) => kilde.component.getFirstProperty(navn)?.getFirstParameter("tzid");
      const start = tidspunkt(fraT, sone("dtstart"));
      let slutt = tilT ? tidspunkt(tilT, sone("dtend") ?? sone("dtstart")) : start;
      // I kalenderfiler er sluttdagen dagen etter den siste. Heim lagrer siste dag til 23:59:59.
      if (fraT.isDate) slutt = new Date(Math.max(slutt.getTime(), veggtid(fraT.year, fraT.month, fraT.day + 1).getTime()) - 1000);
      if (slutt < start) slutt = start;
      const external_uid = uid(start.toISOString());
      rader.delete(external_uid);
      rader.set(external_uid, {
        title: kilde.summary || h.summary || "Uten tittel", location: kilde.location || null, notes: kilde.description || null,
        start_at: start.toISOString(), end_at: slutt.toISOString(), all_day: fraT.isDate, external_uid,
      });
    };

    if (h.isRecurrenceException()) { legg(h, h.startDate, h.endDate, () => `${h.uid}-${h.recurrenceId}`); continue; }
    if (!h.isRecurring()) { legg(h, h.startDate, h.endDate, () => h.uid); continue; }
    try {
      const gang = h.iterator();
      let neste: ICAL.Time | null;
      for (let lagt = 0, hopp = 0; lagt < MAKS_PER_HENDELSE && hopp < MAKS_HOPP && (neste = gang.next()); hopp++) {
        const t = tidspunkt(neste, h.component.getFirstProperty("dtstart")?.getFirstParameter("tzid"));
        if (t > til) break;
        if (t < fra) continue;
        const d = h.getOccurrenceDetails(neste);
        if (avlyst(d.item)) continue;
        legg(d.item, d.startDate, d.endDate, (start) => `${h.uid}-${start}`);
        lagt++;
      }
    } catch { /* Ugyldig gjentakelse. Resten av kalenderen leses likevel. */ }
  }
  return [...rader.values()];
}
