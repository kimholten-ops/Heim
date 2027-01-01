"use client";

import { useHousehold, type Member } from "@/components/HouseholdContext";
import { Tegn } from "@/components/tegn";
import { isoDag, plussDager, ukenummer } from "@/lib/dato";
import type { Hendelse } from "@/lib/hendelser";
import { dagerFra, overFlereDager, striper, type Stripe } from "@/lib/kalender";
import { useSveip } from "@/lib/sveip";
import { tegnFor } from "@/lib/tegn";
import { cn } from "@/lib/utils";

const DAG = ["ma", "ti", "on", "to", "fr", "lø", "sø"];
const KOLONNER = { gridTemplateColumns: "20px repeat(7, minmax(0, 1fr))" };
const STRIPE = 18;   // høyden på en stripe med luft, i piksler

/** Hva som skjer, og hvem det gjelder. Uten bokstaver gjelder det hele familien. */
function Merke({ h, folk }: { h: Hendelse; folk: Member[] }) {
  const med = folk.filter((p) => h.event_members.some((m) => m.member_id === p.id));
  const vis = med.length < folk.length ? med.slice(0, 2) : [];
  return (
    <span className="flex w-[min(6.2vw,27px)] flex-col items-center gap-[3px]">
      <Tegn navn={tegnFor(h.title)} size={26} className="!h-[min(6.2vw,27px)] !w-[min(6.2vw,27px)]" />
      <span className="flex h-[13px] gap-px">
        {vis.map((p) => <span key={p.id} className="flex h-[13px] w-[13px] items-center justify-center rounded-[2px] text-[10px] font-bold leading-none text-white" style={{ background: p.color }}>{p.name.trim()[0]?.toUpperCase()}</span>)}
      </span>
    </span>
  );
}

function Strek({ s, folk }: { s: Stripe; folk: Member[] }) {
  const med = folk.filter((p) => s.h.event_members.some((m) => m.member_id === p.id));
  return (
    <span className={cn("pointer-events-none absolute z-[1] flex h-[16px] items-center overflow-hidden px-1.5 text-[11.5px] font-semibold leading-none text-white", !s.foer && "rounded-l-[3px]", !s.etter && "rounded-r-[3px]")}
      style={{
        top: 25 + s.rad * STRIPE, background: med.length === 1 ? med[0].color : "var(--blekk-2)",
        left: `calc(20px + (100% - 20px) * ${s.fra} / 7 + ${s.foer ? 0 : 3}px)`, right: `calc((100% - 20px) * ${6 - s.til} / 7 + ${s.etter ? 0 : 3}px)`,
      }}><span className="truncate">{s.h.title}</span></span>
  );
}

/** Hele måneden: tegnet viser hva, bokstaven viser hvem, og ferier går som striper over dagene. */
export default function Maaned({ forste, mandag, uker, hendelser, fordelt, valgt, onVelg, onBla }: {
  forste: Date; mandag: Date; uker: number; hendelser: Hendelse[]; fordelt: Map<string, Hendelse[]>; valgt: string;
  onVelg: (d: Date) => void; onBla: (retning: 1 | -1) => void;
}) {
  const { members } = useHousehold();
  const idag = isoDag(new Date());
  return (
    <div className="-mx-5 bg-stav pb-px" {...useSveip(onBla)}>
      <div className="grid py-1.5 text-center text-[14px] font-semibold" style={KOLONNER}><span aria-hidden />{DAG.map((d) => <span key={d}>{d}</span>)}</div>
      <div className="space-y-px">
        {Array.from({ length: uker }, (_, u) => plussDager(mandag, 7 * u)).map((man) => {
          const streker = striper(hendelser, man);
          return (
            <div key={isoDag(man)} className="relative grid gap-x-px" style={KOLONNER}>
              <span aria-label={`Uke ${ukenummer(man)}`} className="pt-[7px] text-center text-[12px] font-semibold leading-none tabular-nums">{ukenummer(man)}</span>
              {dagerFra(man, 7).map((d, i) => {
                const rader = streker.reduce((n, s) => (s.fra <= i && i <= s.til ? Math.max(n, s.rad + 1) : n), 0);
                const iso = isoDag(d), dagens = fordelt.get(iso) ?? [], enkle = dagens.filter((h) => !overFlereDager(h));
                const utenfor = d.getMonth() !== forste.getMonth(), flere = enkle.length - 2;
                return (
                  <button key={iso} type="button" onClick={() => onVelg(d)} aria-pressed={iso === valgt}
                    aria-label={`${d.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" })}: ${dagens.length ? dagens.map((h) => h.title).join(", ") : "ingen avtaler"}`}
                    className={cn("relative flex min-h-[74px] flex-col items-center pb-1 text-blekk", iso === idag ? "bg-lys" : utenfor ? "bg-papir" : "bg-ark")}
                    style={{ paddingTop: 26 + rader * STRIPE }}>
                    <span className={cn("absolute top-[3px] flex h-[20px] min-w-[24px] -translate-x-1/2 items-center justify-center rounded-kant px-1 text-[15px] font-bold leading-none tabular-nums", flere > 0 ? "left-[36%]" : "left-1/2", iso === valgt && "bg-blekk text-white", utenfor && iso !== valgt && "font-medium text-blekk-2")}>{d.getDate()}</span>
                    {flere > 0 && <span className="absolute right-[2px] top-[7px] text-[11px] font-bold leading-none">+{flere}</span>}
                    <span className={cn("flex justify-center gap-[2px]", utenfor && "opacity-50")}>{enkle.slice(0, 2).map((h) => <Merke key={h.id + h.start_at} h={h} folk={members} />)}</span>
                  </button>
                );
              })}
              {streker.map((s) => <Strek key={s.h.id + s.h.start_at} s={s} folk={members} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
