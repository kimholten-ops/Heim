"use client";

import { Tegn } from "@/components/tegn";
import { tegnFor } from "@/lib/tegn";
import { isoDag, plussDager } from "@/lib/dato";
import { paaDag, type Hendelse } from "@/lib/hendelser";
import { cn } from "@/lib/utils";

const DAG = ["ma", "ti", "on", "to", "fr", "lø", "sø"];

/** Uka som en primstav: ett hakk per dag, og et tegn for det første som skjer. */
export default function Ukestav({ mandag, hendelser, valgt, onVelg, lav }: {
  mandag: Date; hendelser: Hendelse[]; valgt?: string; onVelg: (dag: Date) => void; lav?: boolean;
}) {
  const idag = isoDag(new Date());
  return (
    <div className="grid grid-cols-7 bg-stav text-blekk">
      {DAG.map((navn, i) => {
        const dag = plussDager(mandag, i), iso = isoDag(dag), dagens = paaDag(hendelser, dag);
        const erIdag = iso === idag, erValgt = iso === valgt;
        return (
          <button key={iso} type="button" onClick={() => onVelg(dag)} aria-pressed={valgt ? erValgt : undefined}
            aria-label={`${dag.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" })}, ${dagens.length === 1 ? "1 avtale" : `${dagens.length} avtaler`}`}
            className={cn("relative flex flex-col items-center px-0.5", lav ? "pb-3.5 pt-2.5" : "pb-5 pt-3.5", erIdag && "naa-topp")}>
            <span className="text-[14px] font-semibold leading-none">{navn}</span>
            <span className={cn("mt-1 font-bold leading-none tabular-nums", lav ? "text-[18px]" : "text-[21px]", erValgt && "underline decoration-[3px] underline-offset-4")}>{dag.getDate()}</span>
            <span className={cn("flex items-center", lav ? "mt-1.5 h-[26px]" : "mt-2.5 h-[40px]")}>
              {dagens[0] && <Tegn navn={tegnFor(dagens[0].title)} size={lav ? 26 : 40} />}
            </span>
            {/* flere avtaler = flere små snitt */}
            <span className={cn("flex gap-[3px]", lav ? "mt-1 h-[6px]" : "mt-1.5 h-[9px]")}>
              {dagens.slice(1, 5).map((h) => <span key={h.id + h.start_at} className="h-full w-[3px] bg-current" />)}
            </span>
            <span aria-hidden className="absolute -bottom-px left-1/2 h-[10px] w-[18px] -translate-x-1/2 bg-papir" style={{ clipPath: "polygon(50% 0, 100% 100%, 0 100%)" }} />
          </button>
        );
      })}
    </div>
  );
}
