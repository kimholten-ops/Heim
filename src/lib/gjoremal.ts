import { isoDag, mandag, plussDager } from "@/lib/dato";

export type HarFrist = { due_date: string | null };
export type Gruppe<T> = { navn: "Skulle vært gjort" | "I dag" | "Denne uka" | "Senere" | "Når det passer"; rader: T[] };

/** Deler gjøremål etter når de må gjøres. Tomme grupper er ikke med. */
export function grupper<T extends HarFrist>(gjoremal: T[], naa: Date = new Date()): Gruppe<T>[] {
  const idag = isoDag(naa), sondag = isoDag(plussDager(mandag(naa), 6));
  const g: Gruppe<T>[] = [
    { navn: "Skulle vært gjort", rader: [] }, { navn: "I dag", rader: [] }, { navn: "Denne uka", rader: [] },
    { navn: "Senere", rader: [] }, { navn: "Når det passer", rader: [] },
  ];
  for (const t of gjoremal) {
    const f = t.due_date;
    g[f === null ? 4 : f < idag ? 0 : f === idag ? 1 : f <= sondag ? 2 : 3].rader.push(t);
  }
  for (const x of g) x.rader.sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? ""));
  return g.filter((x) => x.rader.length > 0);
}
