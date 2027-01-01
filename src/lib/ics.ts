// Hjelpefunksjoner for kalenderfeeden (iCalendar, RFC 5545). Rene funksjoner uten nettkall,
// flyttet ut av /api/ics/[token] så de kan testes.

import { osloDato, tilVegg, veggtid } from "@/lib/oslo";

export function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}
/** Lange linjer brytes ved 75 byte, aldri midt i en bokstav. */
export function fold(line: string): string {
  const byte = new TextEncoder(), ut: string[] = [];
  let del = "", lengde = 0;
  for (const tegn of line) {
    const n = byte.encode(tegn).length;
    if (lengde + n > 75) { ut.push(del); del = " "; lengde = 1; }
    del += tegn; lengde += n;
  }
  return [...ut, del].join("\r\n");
}
const kompakt = (aar: number, maaned: number, dag: number) => new Date(Date.UTC(aar, maaned - 1, dag)).toISOString().slice(0, 10).replace(/-/g, "");

/** Heldagsavtaler skrives som den norske dagen, ikke dagen i UTC. */
export function toDate(iso: string, allDay: boolean): string {
  if (allDay) return kompakt(...osloDato(iso));
  return iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "").replace(/[+-]\d{4}$/, "Z");
}
export function addDay(iso: string): string {
  const [aar, maaned, dag] = osloDato(iso);
  return kompakt(aar, maaned, dag + 1);
}
export const RRULE: Record<string, string> = {
  daily: "FREQ=DAILY",
  weekly: "FREQ=WEEKLY",
  biweekly: "FREQ=WEEKLY;INTERVAL=2",
  monthly: "FREQ=MONTHLY",
  yearly: "FREQ=YEARLY",
};

export type FeedRad = {
  event_id: string; title: string; location: string | null; notes: string | null; start_at: string; end_at: string; all_day: boolean;
  recurrence: string; slutter?: string | null; unntak?: string[] | null;
};

// Uten tidssonen ville en fast trening kl. 17 stått kl. 18 i telefonens kalender hele sommeren.
const TIDSSONE = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Oslo",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];
const to = (n: number) => String(n).padStart(2, "0");
const klokkeslett = (iso: string) => { const d = tilVegg(iso); return `${to(d.getHours())}${to(d.getMinutes())}${to(d.getSeconds())}`; };
const norskTid = (iso: string) => `${toDate(iso, true)}T${klokkeslett(iso)}`;

/** Hele kalenderfila. Faste avtaler skrives i norsk tid, med siste dag og avlyste ganger. */
export function lagKalender(rader: FeedRad[], naa = new Date()): string {
  const stempel = toDate(naa.toISOString(), false);
  const linjer = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Heim//Familieplanlegger//NO", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:Heim", "X-WR-TIMEZONE:Europe/Oslo", ...TIDSSONE];
  for (const a of rader) {
    const fast = RRULE[a.recurrence];
    linjer.push("BEGIN:VEVENT", `UID:${a.event_id}@heim.app`, `DTSTAMP:${stempel}`);
    if (a.all_day) linjer.push(`DTSTART;VALUE=DATE:${toDate(a.start_at, true)}`, `DTEND;VALUE=DATE:${addDay(a.end_at)}`);
    else if (fast) linjer.push(`DTSTART;TZID=Europe/Oslo:${norskTid(a.start_at)}`, `DTEND;TZID=Europe/Oslo:${norskTid(a.end_at)}`);
    else linjer.push(`DTSTART:${toDate(a.start_at, false)}`, `DTEND:${toDate(a.end_at, false)}`);
    linjer.push(fold(`SUMMARY:${esc(a.title)}`));
    if (a.location) linjer.push(fold(`LOCATION:${esc(a.location)}`));
    if (a.notes) linjer.push(fold(`DESCRIPTION:${esc(a.notes)}`));
    if (fast) {
      const [aar, mnd, dag] = (a.slutter ?? "").split("-").map(Number);
      const slutter = !a.slutter ? "" : a.all_day ? `;UNTIL=${a.slutter.replace(/-/g, "")}` : `;UNTIL=${toDate(veggtid(aar, mnd, dag, 23, 59, 59).toISOString(), false)}`;
      linjer.push(`RRULE:${fast}${slutter}`);
      for (const d of a.unntak ?? []) linjer.push(a.all_day ? `EXDATE;VALUE=DATE:${d.replace(/-/g, "")}` : `EXDATE;TZID=Europe/Oslo:${d.replace(/-/g, "")}T${klokkeslett(a.start_at)}`);
    }
    linjer.push("END:VEVENT");
  }
  return [...linjer, "END:VCALENDAR", ""].join("\r\n");
}
