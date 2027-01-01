// Det agendaen og måneden trenger å regne ut. Rene funksjoner, så alt kan prøves i tester.
import { isoDag, plussDager, startAvDag } from "@/lib/dato";
import { rekkefolge, sisteDag, type Hendelse } from "@/lib/hendelser";

const dagerMellom = (a: Date, b: Date) => Math.round((startAvDag(b).getTime() - startAvDag(a).getTime()) / 86_400_000);
export const dagerFra = (fra: Date, antall: number) => Array.from({ length: antall }, (_, i) => plussDager(fra, i));

/** Hendelsene dag for dag, i samme rekkefølge som ellers i appen. En tur over flere dager ligger på alle dagene. */
export function perDag(hendelser: Hendelse[], fra: Date, antall: number): Map<string, Hendelse[]> {
  const ut = new Map(dagerFra(fra, antall).map((d) => [isoDag(d), [] as Hendelse[]]));
  for (const h of hendelser) {
    const start = new Date(h.start_at), siste = new Date(`${sisteDag(h)}T12:00:00`);
    const a = Math.max(0, dagerMellom(fra, start)), b = Math.min(antall - 1, dagerMellom(fra, siste));
    for (let i = a; i <= b; i++) ut.get(isoDag(plussDager(fra, i)))!.push(h);
  }
  for (const dagens of ut.values()) dagens.sort(rekkefolge);
  return ut;
}

/** Ferier og turer. En kveld som varer litt over midnatt, regnes ikke med. */
export const overFlereDager = (h: Hendelse) =>
  h.all_day ? isoDag(new Date(h.start_at)) !== sisteDag(h) : Date.parse(h.end_at) - Date.parse(h.start_at) >= 86_400_000;

export type Stripe = { h: Hendelse; fra: number; til: number; rad: number; foer: boolean; etter: boolean };

/** Ferier og turer som striper i én uke. fra og til er 0 for mandag og 6 for søndag. Striper som møtes, får hver sin rad. */
export function striper(hendelser: Hendelse[], mandag: Date): Stripe[] {
  const rader: number[] = [];   // siste opptatte dag i hver rad
  return hendelser.filter(overFlereDager)
    .map((h) => ({ h, a: dagerMellom(mandag, new Date(h.start_at)), b: dagerMellom(mandag, new Date(`${sisteDag(h)}T12:00:00`)) }))
    .filter(({ a, b }) => a <= 6 && b >= 0)
    .sort((x, y) => x.a - y.a || y.b - x.b)
    .map(({ h, a, b }) => {
      const fra = Math.max(0, a), til = Math.min(6, b);
      let rad = rader.findIndex((opptatt) => opptatt < fra);
      if (rad < 0) rad = rader.length;
      rader[rad] = til;
      return { h, fra, til, rad, foer: a < 0, etter: b > 6 };
    });
}

/** «4. til 10. januar», eller «28. desember til 3. januar». */
export function ukespenn(mandag: Date): string {
  const sondag = plussDager(mandag, 6), samme = mandag.getMonth() === sondag.getMonth();
  return `${mandag.toLocaleDateString("nb-NO", samme ? { day: "numeric" } : { day: "numeric", month: "long" }).replace(/\.?$/, samme ? "." : "")} til ${sondag.toLocaleDateString("nb-NO", { day: "numeric", month: "long" })}`;
}
