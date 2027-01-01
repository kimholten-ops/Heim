"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarSearch, ChevronLeft, ChevronRight, MapPin, Plus, Repeat, Rss } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold, type Member } from "@/components/HouseholdContext";
import { Feil, IkkeHentet, Ark, IkonKnapp, Laster, Stempel, Topp } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import Avtalerad from "@/components/Avtalerad";
import AvtaleSkjema from "./AvtaleSkjema";
import Agenda, { type AgendaStyring } from "./Agenda";
import Maaned from "./Maaned";
import { dagsnavn, fraIso, isoDag, klokke, mandag, plussDager, startAvDag, stor, ukenummer } from "@/lib/dato";
import { provHendelser, type Hendelse } from "@/lib/hendelser";
import { perDag } from "@/lib/kalender";
import { useFerskt } from "@/lib/ferskt";
import { fornavn } from "@/lib/folk";
import { cn } from "@/lib/utils";

export const GJENTAS: Record<string, string> = { daily: "hver dag", weekly: "hver uke", biweekly: "annenhver uke", monthly: "hver måned", yearly: "hvert år" };
type Visning = "agenda" | "maaned";
const HUSK = "heim-kalender";

/** Se bare én eller noen få. Bokstavene er de samme som på avtalene. */
function Hvem({ folk, valgt, onEndre }: { folk: Member[]; valgt: string[]; onEndre: (ids: string[]) => void }) {
  if (folk.length < 2) return null;
  return (
    <div role="group" aria-label="Vis bare for" className="scrollbar-none -my-1 flex min-w-0 overflow-x-auto py-1">
      {folk.map((p) => {
        const paa = valgt.includes(p.id);
        return (
          <button key={p.id} type="button" aria-pressed={paa} aria-label={fornavn(p.name)} title={fornavn(p.name)} onClick={() => onEndre(paa ? valgt.filter((x) => x !== p.id) : [...valgt, p.id])}
            className={cn("flex h-11 w-[42px] flex-shrink-0 items-center justify-center", valgt.length > 0 && !paa && "opacity-35")}><Stempel person={p} size={32} /></button>
        );
      })}
    </div>
  );
}

export default function KalenderClient() {
  const [supabase] = useState(() => createClient());
  const { household, members, myHouseholdRole } = useHousehold();
  const gjest = myHouseholdRole === "gjest";
  const fraLenke = useSearchParams().get("dag");

  const [visning, setVisning] = useState<Visning>("agenda");
  const [dag, setDag] = useState(() => startAvDag(fraLenke && /^\d{4}-\d{2}-\d{2}$/.test(fraLenke) ? fraIso(fraLenke) : new Date()));
  const [start, setStart] = useState(dag);   // der agendaen åpnes
  const [topp, setTopp] = useState(() => isoDag(dag));   // dagen agendaen viser øverst nå
  const [hvem, setHvem] = useState<string[]>([]);
  const [versjon, setVersjon] = useState(0);
  const [maaned, setMaaned] = useState<{ fraMs: number; hendelser: Hendelse[] | null; feil: boolean } | null>(null);
  const [skjema, setSkjema] = useState<{ dag: string; hendelse: Hendelse | null } | null>(null);
  const [vis, setVis] = useState<Hendelse | null>(null);
  const agenda = useRef<AgendaStyring>(null);

  useEffect(() => { try { if (!fraLenke && localStorage.getItem(HUSK) === "maaned") setVisning("maaned"); } catch { /* da brukes agendaen */ } }, [fraLenke]);
  function bytt(v: Visning) {
    if (v === visning) return;
    if (v === "agenda") { setStart(dag); setTopp(isoDag(dag)); } else setDag(fraIso(topp));
    setVisning(v); window.scrollTo(0, 0);
    try { localStorage.setItem(HUSK, v); } catch { /* huskes ikke, og det er greit */ }
  }

  const vises = useCallback((h: Hendelse) => !hvem.length || !h.event_members.length || h.event_members.some((m) => hvem.includes(m.member_id)), [hvem]);
  const idag = isoDag(new Date());
  const igjen = useCallback(() => setVersjon((n) => n + 1), []);
  useFerskt(igjen);
  const [feil, setFeil] = useState<string | null>(null);

  // Måneden: bare ukene som trengs
  const forste = new Date(dag.getFullYear(), dag.getMonth(), 1), fra = mandag(forste), fraMs = fra.getTime();
  const uker = Math.ceil((Math.round((new Date(dag.getFullYear(), dag.getMonth() + 1, 1).getTime() - fraMs) / 86_400_000)) / 7);
  useEffect(() => {
    if (visning !== "maaned") return;
    let med = true;
    const f = new Date(fraMs);
    provHendelser(supabase, household.id, f, new Date(plussDager(f, 7 * uker).getTime() - 1)).then((hendelser) => {
      // Går det galt, blir det som alt vises stående
      if (med) setMaaned((m) => ({ fraMs, feil: !hendelser, hendelser: hendelser ?? (m?.fraMs === fraMs ? m.hendelser : null) }));
    });
    return () => { med = false; };
  }, [supabase, household.id, visning, fraMs, uker, versjon]);
  const mine = useMemo(() => (maaned?.fraMs === fraMs ? maaned.hendelser ?? [] : []).filter(vises), [maaned, fraMs, vises]);
  const fordelt = useMemo(() => perDag(mine, new Date(fraMs), 7 * uker), [mine, fraMs, uker]);
  const bla = (n: number) => { const d = new Date(dag.getFullYear(), dag.getMonth() + n, 1); setDag(isoDag(d).slice(0, 7) === idag.slice(0, 7) ? startAvDag(new Date()) : d); };
  const dagens = fordelt.get(isoDag(dag)) ?? [];

  async function slett(h: Hendelse) {
    if (!confirm(h.recurrence === "none" ? `Slette «${h.title}»?` : `Slette «${h.title}»? Den gjentas ${GJENTAS[h.recurrence]}, og alle gangene blir borte.`)) return;
    const { error } = await supabase.from("events").delete().eq("id", h.id);
    if (error) { setFeil("Avtalen ble ikke slettet. Sjekk nettet og prøv igjen."); return; }
    setVis(null); igjen();
  }

  const vist = visning === "agenda" ? fraIso(topp) : dag;
  const borte = visning === "agenda" ? topp !== idag : isoDag(dag) !== idag;
  const tilIdag = () => { const n = startAvDag(new Date()); if (visning === "agenda") agenda.current?.gaaTil(n); else setDag(n); };

  return (
    <div className="px-5 pb-16">
      <Topp tittel={stor(vist.toLocaleDateString("nb-NO", { month: "long" }))} under={visning === "agenda" ? `${vist.getFullYear()}, uke ${ukenummer(vist)}` : String(vist.getFullYear())}>
        {visning === "agenda" ? (
          <label className="relative flex h-11 w-11 items-center justify-center rounded-kant focus-within:outline focus-within:outline-[3px] focus-within:outline-blekk" title="Gå til en dato">
            <CalendarSearch size={25} strokeWidth={2.2} aria-hidden />
            <input type="date" aria-label="Gå til en dato" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={topp} onChange={(e) => e.target.value && agenda.current?.gaaTil(fraIso(e.target.value))} />
          </label>
        ) : <>
          <IkonKnapp navn="Forrige måned" onClick={() => bla(-1)}><ChevronLeft size={28} strokeWidth={2.4} /></IkonKnapp>
          <IkonKnapp navn="Neste måned" onClick={() => bla(1)}><ChevronRight size={28} strokeWidth={2.4} /></IkonKnapp>
        </>}
      </Topp>

      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex flex-shrink-0 gap-1">
          {([["agenda", "Agenda"], ["maaned", "Måned"]] as const).map(([v, navn]) => (
            <button key={v} type="button" aria-pressed={visning === v} onClick={() => bytt(v)} className={cn("min-h-[44px] rounded-kant px-4 font-semibold", visning === v ? "bg-blekk text-ark" : "bg-felt")}>{navn}</button>
          ))}
        </div>
        <Hvem folk={members} valgt={hvem} onEndre={setHvem} />
      </div>

      {visning === "agenda"
        ? <Agenda styring={agenda} start={start} vises={vises} versjon={versjon} gjest={gjest} onVis={setVis} onNy={(iso) => setSkjema({ dag: iso, hendelse: null })} onTopp={setTopp} />
        : <>
          <Maaned forste={forste} mandag={fra} uker={uker} hendelser={mine} fordelt={fordelt} valgt={isoDag(dag)} onVelg={setDag} onBla={bla} />
          <section aria-live="polite" className="mt-4">
            <h2 className="text-[19px] font-bold">{dagsnavn(dag)}</h2>
            {maaned?.fraMs === fraMs && maaned.feil && <IkkeHentet hva="avtalene" igjen={igjen} />}
            {maaned?.fraMs !== fraMs ? <Laster /> : !maaned.hendelser ? null : dagens.length ? dagens.map((h) => <Avtalerad key={h.id + h.start_at} h={h} onClick={() => setVis(h)} />) : <p className="mt-1 text-blekk-2">Ingen avtaler.</p>}
          </section>
        </>}

      <div className="pointer-events-none fixed inset-x-0 z-20 mx-auto flex max-w-[460px] items-end justify-end gap-2 px-4" style={{ bottom: "calc(92px + env(safe-area-inset-bottom, 0px))" }}>
        {borte && <button type="button" onClick={tilIdag} className="knapp pointer-events-auto !min-h-[56px] border-2 border-blekk !bg-ark !text-blekk">I dag</button>}
        {!gjest && <button type="button" aria-label="Ny avtale" title="Ny avtale" onClick={() => setSkjema({ dag: visning === "agenda" ? topp : isoDag(dag), hendelse: null })} className="knapp pointer-events-auto !min-h-[56px] w-[56px] !px-0"><Plus size={28} strokeWidth={2.8} /></button>}
      </div>

      <Ark apent={!!vis} onLukk={() => { setVis(null); setFeil(null); }} tittel={vis?.title ?? ""}>
        {vis && (
          <>
            <div className="flex items-start gap-4">
              <TegnFor tekst={vis.title} size={96} />
              <div className="space-y-1.5 pt-1 text-[17px]">
                <p className="font-semibold">{stor(new Date(vis.start_at).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" }))}</p>
                <p>{vis.all_day ? "Hele dagen" : `${klokke(vis.start_at)} til ${klokke(vis.end_at)}`}</p>
                {vis.location && <p className="flex items-center gap-1.5"><MapPin size={17} />{vis.location}</p>}
                {GJENTAS[vis.recurrence] && <p className="flex items-center gap-1.5"><Repeat size={17} />Gjentas {GJENTAS[vis.recurrence]}</p>}
                {vis.import_id && <p className="flex items-center gap-1.5"><Rss size={17} />Hentet fra en annen kalender</p>}
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              {members.filter((m) => vis.event_members.some((x) => x.member_id === m.id)).map((m) => (
                <span key={m.id} className="inline-flex items-center gap-2 font-semibold"><Stempel person={m} size={30} />{fornavn(m.name)}</span>
              ))}
            </div>
            {feil && <Feil>{feil}</Feil>}
            {vis.import_id ? <p className="mt-5 text-blekk-2">Endre eller slett den i kalenderen den kommer fra.</p> : !gjest && (
              <div className="mt-6 flex gap-2">
                <button className="knapp flex-1" onClick={() => { setSkjema({ dag: isoDag(new Date(vis.serie_start)), hendelse: vis }); setVis(null); }}>Endre</button>
                <button className="knapp knapp-lett flex-1" onClick={() => slett(vis)}>Slett</button>
              </div>
            )}
          </>
        )}
      </Ark>

      {skjema && <AvtaleSkjema dag={skjema.dag} hendelse={skjema.hendelse} onLukk={() => setSkjema(null)} onLagret={() => { setSkjema(null); igjen(); }} />}
    </div>
  );
}
