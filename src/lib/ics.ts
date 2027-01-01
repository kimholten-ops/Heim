// Hjelpefunksjoner for kalenderfeeden (iCalendar, RFC 5545). Rene funksjoner uten nettkall,
// flyttet ut av /api/ics/[token] så de kan testes.

export function esc(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}
export function fold(line: string): string {
  if (line.length <= 75) return line;
  const out = [line.slice(0, 75)];
  let i = 75;
  while (i < line.length) { out.push(" " + line.slice(i, i + 74)); i += 74; }
  return out.join("\r\n");
}
export function toDate(iso: string, allDay: boolean): string {
  if (allDay) return iso.replace(/[-:]/g, "").split("T")[0];
  return iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "").replace(/[+-]\d{4}$/, "Z");
}
export function addDay(iso: string): string {
  const d = new Date(iso); d.setDate(d.getDate() + 1);
  return d.toISOString().split("T")[0];
}
export const RRULE: Record<string, string> = {
  daily: "FREQ=DAILY",
  weekly: "FREQ=WEEKLY",
  biweekly: "FREQ=WEEKLY;INTERVAL=2",
  monthly: "FREQ=MONTHLY",
  yearly: "FREQ=YEARLY",
};
