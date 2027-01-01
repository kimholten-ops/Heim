// Norsk tid på tjeneren. Der er klokka i UTC, så lokale datofunksjoner kan ikke brukes til å finne en dag i Norge.

const OSLO = "Europe/Oslo";

function deler(t: number, sone: string): number[] {
  const d = new Intl.DateTimeFormat("en-CA", {
    timeZone: sone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(new Date(t));
  return ["year", "month", "day", "hour", "minute", "second"].map((n) => Number(d.find((x) => x.type === n)!.value));
}

/** Dagen tidspunktet faller på i Norge: [år, måned, dag]. */
export function osloDato(iso: string): [number, number, number] {
  const [aar, maaned, dag] = deler(Date.parse(iso), OSLO);
  return [aar, maaned, dag];
}

/** Klokka på veggen i en tidssone, gjort om til et tidspunkt. Ukjent tidssone regnes som norsk. */
export function veggtid(aar: number, maaned: number, dag: number, time = 0, minutt = 0, sekund = 0, sone = OSLO): Date {
  const vegg = Date.UTC(aar, maaned - 1, dag, time, minutt, sekund);
  const forskyvning = (t: number) => {
    const [a, m, d, h, mi, s] = deler(t, sone);
    return Date.UTC(a, m - 1, d, h, mi, s) - Math.floor(t / 1000) * 1000;
  };
  try {
    const t = vegg - forskyvning(vegg);
    return new Date(vegg - forskyvning(t));
  } catch {
    return sone === OSLO ? new Date(vegg) : veggtid(aar, maaned, dag, time, minutt, sekund);
  }
}

/** Klokka på veggen i Norge, som en dato der de lokale feltene (getHours og så videre) er de norske. */
export function tilVegg(t: string | number | Date): Date {
  const [aar, maaned, dag, time, minutt, sekund] = deler(new Date(t).getTime(), OSLO);
  return new Date(aar, maaned - 1, dag, time, minutt, sekund);
}
/** Motsatt vei: fra de lokale feltene til tidspunktet de står for i Norge. */
export const fraVegg = (d: Date) => veggtid(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
