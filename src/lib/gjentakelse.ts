// Gjentatte hendelser ligger som én rad i databasen. Denne regner ut hvilke dager de
// faller på i et tidsrom. Klokkeslettet er det samme hele året, også over sommertid.

export type KanGjentas = { start_at: string; end_at: string; recurrence: string };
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

/** Alle forekomster som berører [fra, til], sortert etter starttid. */
export function forekomster<T extends KanGjentas>(hendelser: T[], fra: Date, til: Date): Forekomst<T>[] {
  const ut: Forekomst<T>[] = [];
  for (const h of hendelser) {
    const start = new Date(h.start_at), slutt = new Date(h.end_at);
    const serie = { serie_start: h.start_at, serie_slutt: h.end_at };
    if (!["daily", "weekly", "biweekly", "monthly", "yearly"].includes(h.recurrence)) {
      if (start <= til && slutt >= fra) ut.push({ ...h, ...serie });
      continue;
    }
    for (let n = 0; n < MAKS; n++) {
      const s = neste(start, h.recurrence, n);
      if (!s) continue;
      if (s > til) break;
      const e = neste(slutt, h.recurrence, n) ?? new Date(s.getTime() + (slutt.getTime() - start.getTime()));
      if (e >= fra) ut.push({ ...h, ...serie, start_at: s.toISOString(), end_at: e.toISOString() });
    }
  }
  return ut.sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at));
}
