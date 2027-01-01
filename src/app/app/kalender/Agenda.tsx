"use client";

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { MapPin, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Laster, Stempler } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import Ukestav from "@/components/Ukestav";
import { isoDag, klokke, mandag, plussDager, startAvDag, ukenummer } from "@/lib/dato";
import { provHendelser, type Hendelse } from "@/lib/hendelser";
import { dagerFra, overFlereDager, perDag, ukespenn } from "@/lib/kalender";
import { useSveip } from "@/lib/sveip";
import { cn } from "@/lib/utils";

const FORST = 42, MER = 28, TIDLIGERE = 14, LENGST = 760;   // dager
const DAG = ["sø", "ma", "ti", "on", "to", "fr", "lø"];
const antall = (fra: Date, til: Date) => Math.round((startAvDag(til).getTime() - startAvDag(fra).getTime()) / 86_400_000);

export type AgendaStyring = { gaaTil: (dag: Date) => void };
type Innhold = { fra: Date; til: Date; hendelser: Hendelse[] };

function Rad({ h, slank, onClick }: { h: Hendelse; slank: boolean; onClick: () => void }) {
  const { members } = useHousehold();
  const folk = members.filter((m) => h.event_members.some((x) => x.member_id === m.id));
  const ferdig = Date.parse(h.end_at) < Date.now();
  const hvem = folk.length > 2 && folk.length === members.length ? <span className="text-[15px] font-bold">Alle</span> : <Stempler folk={folk} />;
  if (slank) return (
    <button type="button" onClick={onClick} className="flex min-h-[36px] w-full items-center gap-3 text-left text-blekk-2">
      <span className="flex w-[40px] flex-shrink-0 justify-center"><TegnFor tekst={h.title} size={24} /></span>
      <span className="min-w-0 flex-1 truncate">{h.title}</span>{hvem}
    </button>
  );
  return (
    <button type="button" onClick={onClick} className={cn("flex min-h-[52px] w-full items-center gap-3 py-1 text-left", ferdig && "text-blekk-2")}>
      <TegnFor tekst={h.title} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[17px] font-semibold leading-snug">{h.title}</span>
        <span className="flex flex-wrap items-center gap-x-2.5 text-[15px] leading-snug">
          <span className="whitespace-nowrap font-medium tabular-nums">
            {overFlereDager(h) ? `Til ${new Date(Date.parse(h.end_at) - 1).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" })}` : h.all_day ? "Hele dagen" : `${klokke(h.start_at)}–${klokke(h.end_at)}`}
          </span>
          {h.location && <span className="inline-flex min-w-0 items-center gap-1 text-blekk-2"><MapPin size={14} strokeWidth={2.2} className="flex-shrink-0" /><span className="min-w-0 break-words">{h.location}</span></span>}
        </span>
      </span>
      {hvem}
    </button>
  );
}

/** Uten nett skal det stå, og ikke «Ingen avtaler». */
export function IkkeHentet({ igjen }: { igjen: () => void }) {
  return (
    <div role="alert" className="text-left text-blekk">
      <p>Fikk ikke hentet avtalene. Sjekk at telefonen har nett.</p>
      <button type="button" onClick={igjen} className="min-h-[44px] font-semibold underline underline-offset-4">Prøv igjen</button>
    </div>
  );
}

/** Dagene etter hverandre, så langt man vil rulle. Uka øverst følger med og viser hvor man er. */
export default function Agenda({ start, vises, versjon, gjest, styring, onVis, onNy, onTopp }: {
  start: Date; vises: (h: Hendelse) => boolean; versjon: number; gjest: boolean; styring: Ref<AgendaStyring>;
  onVis: (h: Hendelse) => void; onNy: (iso: string) => void; onTopp: (iso: string) => void;
}) {
  const [supabase] = useState(() => createClient());
  const { household } = useHousehold();
  const idag = isoDag(new Date());
  const [innhold, setInnhold] = useState<Innhold | null>(null);
  const [topp, setTopp] = useState(isoDag(start));
  const [feil, setFeil] = useState(false);
  const stav = useRef<HTMLDivElement>(null), bunn = useRef<HTMLDivElement>(null);
  const opptatt = useRef(false), siste = useRef(0), naa = useRef<Innhold | null>(null);
  const holdPaa = useRef<number | null>(null), maal = useRef<string | null>(null);
  naa.current = innhold;

  /** Henter alt før noe vises, så lista ikke hopper mens man ruller. */
  const last = useCallback(async (fra: Date, til: Date, bakover = false) => {
    const nr = ++siste.current;
    opptatt.current = true;
    const hendelser = await provHendelser(supabase, household.id, mandag(fra), new Date(til.getTime() - 1));
    if (nr !== siste.current) return;   // noe nyere er bestilt i mellomtiden
    opptatt.current = false;
    setFeil(!hendelser);
    if (!hendelser) return;   // det som alt vises, blir stående
    if (bakover) holdPaa.current = document.documentElement.scrollHeight;   // dagene som kommer over, skal ikke skyve lista
    setInnhold({ fra, til, hendelser });
  }, [supabase, household.id]);

  const rullTil = useCallback((iso: string, mykt = true) => {
    const el = document.getElementById(`dag-${iso}`);
    if (!el || !stav.current) return;
    const y = el.getBoundingClientRect().top + window.scrollY - stav.current.offsetHeight + 1;
    window.scrollTo({ top: y, behavior: mykt && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
  }, []);

  const gaaTil = useCallback((d: Date) => {
    const n = naa.current, dag = startAvDag(d);
    if (n && dag >= n.fra && dag < n.til) { rullTil(isoDag(dag), Math.abs(antall(new Date(`${topp}T12:00`), dag)) < 21); return; }
    maal.current = isoDag(dag);
    const m = mandag(dag);
    last(n && dag >= n.til && antall(n.fra, dag) < LENGST ? n.fra : m, plussDager(m, FORST));
  }, [last, rullTil, topp]);
  useImperativeHandle(styring, () => ({ gaaTil }), [gaaTil]);

  // Første gang, og når en avtale er lagret eller slettet
  const startMs = start.getTime();
  const forste = useCallback(() => {
    const n = naa.current;
    if (n) { last(n.fra, n.til); return; }
    const s = new Date(startMs);
    if (isoDag(s) !== isoDag(new Date())) maal.current = isoDag(s);
    last(s < new Date() ? s : startAvDag(new Date()), plussDager(mandag(s > new Date() ? s : new Date()), FORST));
  }, [last, startMs]);
  useEffect(() => { forste(); }, [forste, versjon]);

  useLayoutEffect(() => {
    if (holdPaa.current !== null) { window.scrollBy(0, document.documentElement.scrollHeight - holdPaa.current); holdPaa.current = null; }
    if (maal.current) { rullTil(maal.current, false); maal.current = null; }
  }, [innhold, rullTil]);

  const merPaaVei = useCallback(() => {
    const n = naa.current;
    if (n && !opptatt.current && antall(new Date(), n.til) < LENGST) last(n.fra, plussDager(n.til, MER));
  }, [last]);
  useEffect(() => {
    if (!innhold || !bunn.current) return;
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) merPaaVei(); }, { rootMargin: "1200px" });
    o.observe(bunn.current);
    return () => o.disconnect();
  }, [innhold, merPaaVei]);

  // Hvilken dag ligger rett under uka akkurat nå?
  useEffect(() => {
    let bestilt = 0;
    const sjekk = () => {
      bestilt = 0;
      if (!stav.current) return;
      const el = document.elementFromPoint(window.innerWidth / 2, stav.current.getBoundingClientRect().bottom + 14)?.closest<HTMLElement>("[data-dag]");
      if (el) setTopp(el.dataset.dag!);
    };
    const rull = () => { bestilt ||= requestAnimationFrame(sjekk); };
    sjekk();
    window.addEventListener("scroll", rull, { passive: true });
    return () => { window.removeEventListener("scroll", rull); cancelAnimationFrame(bestilt); };
  }, [innhold]);
  useEffect(() => { onTopp(topp); }, [topp, onTopp]);

  const mine = useMemo(() => innhold?.hendelser.filter(vises) ?? [], [innhold, vises]);
  const dager = useMemo(() => (innhold ? dagerFra(innhold.fra, antall(innhold.fra, innhold.til)) : []), [innhold]);
  const fordelt = useMemo(() => (innhold ? perDag(mine, innhold.fra, dager.length) : new Map<string, Hendelse[]>()), [innhold, mine, dager.length]);
  const uke = mandag(new Date(`${topp}T12:00`));
  const sveip = useSveip((r) => gaaTil(plussDager(uke, 7 * r)));

  return (
    <>
      <div ref={stav} className="klistret -mx-5" {...sveip}><Ukestav lav mandag={uke} hendelser={mine} valgt={topp} onVelg={gaaTil} /></div>
      {!innhold ? <div className="mt-6">{feil ? <IkkeHentet igjen={forste} /> : <Laster />}</div> : (
        <>
          <button type="button" className="min-h-[44px] font-semibold underline underline-offset-4"
            onClick={() => last(plussDager(innhold.fra, -TIDLIGERE), innhold.til, true)}>Vis tidligere dager</button>
          {dager.map((d, i) => {
            const iso = isoDag(d), dagens = fordelt.get(iso) ?? [], erIdag = iso === idag;
            const navn = d.toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });
            return (
              <div key={iso} data-dag={iso} id={`dag-${iso}`}>
                {(d.getDay() === 1 || i === 0) && (
                  <p className="-mx-5 flex justify-between bg-felt px-5 py-1.5 text-[15px] font-semibold"><span>Uke {ukenummer(d)}</span><span>{ukespenn(mandag(d))}</span></p>
                )}
                <section aria-label={erIdag ? `I dag, ${navn}` : navn} className={cn("-mx-5 flex gap-3.5 border-b-2 border-strek px-5", dagens.length ? "py-2" : "py-1", erIdag && "naa")}>
                  <span className={cn("flex w-[34px] flex-shrink-0 items-center gap-1", dagens.length ? "flex-col gap-0 pt-1" : "min-h-[36px]", iso < idag && "text-blekk-2")}>
                    <span className="text-[14px] font-semibold leading-tight">{DAG[d.getDay()]}</span>
                    <span className={cn("font-bold leading-none tabular-nums", dagens.length ? "text-[24px]" : "text-[17px]")}>{d.getDate()}</span>
                  </span>
                  <div className="min-w-0 flex-1">
                    {erIdag && <p className={cn("text-[15px] font-bold", dagens.length ? "pt-1" : "flex min-h-[36px] items-center")}>{dagens.length ? "I dag" : "I dag: ingen avtaler"}</p>}
                    {dagens.map((h) => <Rad key={h.id + h.start_at} h={h} onClick={() => onVis(h)}
                      slank={overFlereDager(h) && isoDag(new Date(h.start_at)) !== iso && i > 0 && !erIdag && d.getDay() !== 1} />)}
                    {!dagens.length && !erIdag && (gjest ? <span className="flex min-h-[32px] items-center text-blekk-2">Ingen avtaler</span> : (
                      <button type="button" aria-label={`Ny avtale ${navn}`} onClick={() => onNy(iso)} className="flex min-h-[36px] w-full items-center justify-between text-left text-blekk-2">Ingen avtaler<Plus size={18} strokeWidth={2.4} aria-hidden /></button>
                    ))}
                  </div>
                </section>
              </div>
            );
          })}
          <div ref={bunn} className="py-6 text-center text-blekk-2">{feil ? <IkkeHentet igjen={merPaaVei} /> : antall(new Date(), innhold.til) < LENGST ? "Henter flere dager" : "Lenger fram går ikke agendaen. Bruk måneden."}</div>
        </>
      )}
    </>
  );
}
