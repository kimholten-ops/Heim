"use client";

import { Tegn } from "@/components/tegn";
import { tegnFor } from "@/lib/tegn";
import { isoDag, plussDager } from "@/lib/dato";
import { paaDag, type Hendelse } from "@/lib/hendelser";
import { cn } from "@/lib/utils";

const DAG = ["ma", "ti", "on", "to", "fr", "lø", "sø"];

/** Uka som en primstav: ett hakk per dag, og et tegn for det første som skjer. */
export default function Ukestav({ mandag, hendelser, valgt, onVelg }: {
  mandag: Date; hendelser: Hendelse[]; valgt?: string; onVelg: (dag: Date) => void;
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
            className={cn("relative flex flex-col items-center border-t-[5px] px-0.5 pb-5 pt-2", erIdag ? "border-blekk bg-lys" : "border-transparent")}>
            <span className="text-[14px] font-semibold leading-none">{navn}</span>
            <span className={cn("mt-1 text-[21px] font-bold leading-none tabular-nums", erValgt && "underline decoration-[3px] underline-offset-4")}>{dag.getDate()}</span>
            <span className="mt-2.5 flex h-[40px] items-center">
              {dagens[0] && <Tegn navn={tegnFor(dagens[0].title)} size={40} />}
            </span>
            {/* flere avtaler = flere små snitt */}
            <span className="mt-1.5 flex h-[9px] gap-[3px]">
              {dagens.slice(1, 5).map((h) => <span key={h.id + h.start_at} className="h-full w-[3px] bg-current" />)}
            </span>
            <span aria-hidden className="absolute -bottom-px left-1/2 h-[10px] w-[18px] -translate-x-1/2 bg-papir" style={{ clipPath: "polygon(50% 0, 100% 100%, 0 100%)" }} />
          </button>
        );
      })}
    </div>
  );
}
