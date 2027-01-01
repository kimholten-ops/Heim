// Gjentatte hendelser ligger som én rad i databasen. Denne regner ut hvilke dager de
// faller på i et tidsrom. Klokkeslettet er det samme hele året, også over sommertid.

import { isoDag } from "@/lib/dato";
import { tilVegg } from "@/lib/oslo";

/** slutter og unntak er norske datoer: siste dag serien går, og dager som er avlyst eller endret for seg. */
export type KanGjentas = { start_at: string; end_at: string; recurrence: string; slutter?: string | null; unntak?: string[] | null };
export type Forekomst<T extends KanGjentas> = T & { serie_start: string; serie_slutt: string };

const MAKS = 1500;

function neste(start: Date, regel: string, n: number): Date | null {
  const d = new Date(start);
  if (regel === "daily") d.setDate(d.getDate() + n);
  else if (regel === "weekly") d.setDate(d.getDate() + 7 * n);
  else if (regel === "biweekly") d.setDate(d.getDate() + 14 * n);
  else {
    // Den 31. finnes ikke i alle måneder. Da hoppes måneden over, slik kalenderformatet også gjør.
    const maaneder = regel === "monthly" ? n : 12 * n;
    d.setDate(1); d.setMonth(d.getMonth() + maaneder);
    const maaned = d.getMonth();
    d.setDate(start.getDate());
    if (d.getMonth() !== maaned) return null;
  }
  return d;
}

/** Hopper fram til like før tidsrommet, så en gammel serie ikke må telles fra begynnelsen. */
function forsteN(slutt: Date, regel: string, fra: Date): number {
  const dager = (fra.getTime() - slutt.getTime()) / 86_400_000;
  const maaneder = (fra.getFullYear() - slutt.getFullYear()) * 12 + fra.getMonth() - slutt.getMonth();
  const n = { daily: dager, weekly: dager / 7, biweekly: dager / 14, monthly: maaneder, yearly: maaneder / 12 }[regel]!;
  return Math.max(0, Math.floor(n) - 1);
}

/** Dagen i Norge som en gang i en serie kjennes igjen på. */
export const norskDagAv = (t: string | Date) => isoDag(tilVegg(t));

/** Alle forekomster som berører [fra, til], sortert etter starttid. dagAv byttes ut når tidene alt er gjort om til norsk tid. */
export function forekomster<T extends KanGjentas>(hendelser: T[], fra: Date, til: Date, dagAv: (d: Date) => string = norskDagAv): Forekomst<T>[] {
  const ut: Forekomst<T>[] = [];
  for (const h of hendelser) {
    const start = new Date(h.start_at), slutt = new Date(h.end_at);
    const serie = { serie_start: h.start_at, serie_slutt: h.end_at };
    if (!["daily", "weekly", "biweekly", "monthly", "yearly"].includes(h.recurrence)) {
      if (start <= til && slutt >= fra) ut.push({ ...h, ...serie });
      continue;
    }
    const n0 = forsteN(slutt, h.recurrence, fra);
    for (let n = n0; n < n0 + MAKS; n++) {
      const s = neste(start, h.recurrence, n);
      if (!s) continue;
      if (s > til) break;
      if (h.slutter || h.unntak?.length) {
        const dag = dagAv(s);
        if (h.slutter && dag > h.slutter) break;
        if (h.unntak?.includes(dag)) continue;
      }
      const e = neste(slutt, h.recurrence, n) ?? new Date(s.getTime() + (slutt.getTime() - start.getTime()));
      if (e >= fra) ut.push({ ...h, ...serie, start_at: s.toISOString(), end_at: e.toISOString() });
    }
  }
  return ut.sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
}
