// Hjelpefunksjoner for kalenderfeeden (iCalendar, RFC 5545). Rene funksjoner uten nettkall,
// flyttet ut av /api/ics/[token] så de kan testes.

import { osloDato } from "@/lib/oslo";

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
