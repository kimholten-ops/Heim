// Datoer i appen er alltid lokale dager (slik familien ser dem), aldri UTC-dager.
// toISOString() skal derfor ikke brukes til å finne «i dag».

export function isoDag(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function startAvDag(d: Date): Date {
  const r = new Date(d); r.setHours(0, 0, 0, 0); return r;
}
export function plussDager(d: Date, n: number): Date {
  const r = new Date(d); r.setDate(r.getDate() + n); return r;
}
export function mandag(d: Date): Date {
  return plussDager(startAvDag(d), -((d.getDay() + 6) % 7));
}
export function fraIso(iso: string): Date {
  return new Date(`${iso}T12:00:00`);
}
export function klokke(iso: string | Date): string {
  return new Date(iso).toLocaleTimeString("nb-NO", { hour: "2-digit", minute: "2-digit" });
}
export function ukenummer(d: Date): number {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
}
export const stor = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** «I dag», «I morgen» eller «Torsdag 7. januar». */
export function dagsnavn(d: Date, naa: Date = new Date()): string {
  const diff = Math.round((startAvDag(d).getTime() - startAvDag(naa).getTime()) / 86_400_000);
  if (diff === 0) return "I dag";
  if (diff === 1) return "I morgen";
  return stor(d.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" }));
}
