"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, MapPin, Plus, Repeat, Rss } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, FolkFilter, IkonKnapp, Laster, Stempel, Topp } from "@/components/ui";
import { Tegn, TegnFor } from "@/components/tegn";
import Avtalerad from "@/components/Avtalerad";
import AvtaleSkjema from "./AvtaleSkjema";
import Ukestav from "@/components/Ukestav";
import { dagsnavn, fraIso, isoDag, klokke, mandag, plussDager, startAvDag, stor, ukenummer } from "@/lib/dato";
import { hentHendelser, paaDag, type Hendelse } from "@/lib/hendelser";
import { fornavn } from "@/lib/folk";
import { tegnFor } from "@/lib/tegn";
import { cn } from "@/lib/utils";

export const GJENTAS: Record<string, string> = { daily: "hver dag", weekly: "hver uke", biweekly: "annenhver uke", monthly: "hver måned", yearly: "hvert år" };

export default function KalenderClient() {
  const [supabase] = useState(() => createClient());
  const { household, members, myHouseholdRole } = useHousehold();
  const gjest = myHouseholdRole === "gjest";
  const fraLenke = useSearchParams().get("dag");

  const [visning, setVisning] = useState<"uke" | "maaned">("uke");
  const [dag, setDag] = useState(() => startAvDag(fraLenke && /^\d{4}-\d{2}-\d{2}$/.test(fraLenke) ? fraIso(fraLenke) : new Date()));
  const [hvem, setHvem] = useState<string[]>([]);
  const [hendelser, setHendelser] = useState<Hendelse[]>([]);
  const [laster, setLaster] = useState(true);
  const [skjema, setSkjema] = useState<{ dag: string; hendelse: Hendelse | null } | null>(null);
  const [vis, setVis] = useState<Hendelse | null>(null);

  const man = mandag(dag);
  const fra = visning === "uke" ? man : mandag(new Date(dag.getFullYear(), dag.getMonth(), 1));
  const antallDager = visning === "uke" ? 7 : 42;
  const fraMs = fra.getTime();

  const hent = useCallback(async () => {
    const f = new Date(fraMs);
    setHendelser(await hentHendelser(supabase, household.id, f, new Date(plussDager(f, antallDager).getTime() - 1)));
    setLaster(false);
  }, [supabase, household.id, fraMs, antallDager]);
  useEffect(() => { hent(); }, [hent]);

  const mine = hendelser.filter((h) => !hvem.length || !h.event_members.length || h.event_members.some((m) => hvem.includes(m.member_id)));
  const bla = (n: number) => setDag((d) => (visning === "uke" ? plussDager(d, 7 * n) : new Date(d.getFullYear(), d.getMonth() + n, 1)));
  const idag = isoDag(new Date());

  // Uka vi er i, begynner med i dag. Dagene som har vært, ligger bak en knapp.
  const dager = Array.from({ length: 7 }, (_, i) => plussDager(man, i));
  const tidligere = dager.some((d) => isoDag(d) === idag) ? dager.filter((d) => isoDag(d) < idag) : [];
  const valgtIso = isoDag(dag);
  const [visTidligere, setVisTidligere] = useState(valgtIso < idag);
  function gaaTil(d: Date) {
    setDag(d);
    if (isoDag(d) < idag) setVisTidligere(true);
    setTimeout(() => document.getElementById(`dag-${isoDag(d)}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  }
  const forst = useRef(true);
  useEffect(() => {
    if (laster || !forst.current) return;
    forst.current = false;
    if (fraLenke && fraLenke !== idag) document.getElementById(`dag-${fraLenke}`)?.scrollIntoView({ block: "start" });
  }, [laster, fraLenke, idag]);

  async function slett(h: Hendelse) {
    if (!confirm(h.recurrence === "none" ? `Slette «${h.title}»?` : `Slette «${h.title}»? Den gjentas ${GJENTAS[h.recurrence]}, og alle gangene blir borte.`)) return;
    await supabase.from("events").delete().eq("id", h.id);
    setVis(null); hent();
  }

  const overskrift = visning === "uke" ? `Uke ${ukenummer(man)}` : stor(dag.toLocaleDateString("nb-NO", { month: "long" }));
  const under = visning === "uke"
    ? `${man.toLocaleDateString("nb-NO", { day: "numeric", month: man.getMonth() === plussDager(man, 6).getMonth() ? undefined : "long" })}–${plussDager(man, 6).toLocaleDateString("nb-NO", { day: "numeric", month: "long" })}`
    : String(dag.getFullYear());

  return (
    <div className="px-5">
      <Topp tittel={overskrift} under={under}>
        <IkonKnapp navn={visning === "uke" ? "Forrige uke" : "Forrige måned"} onClick={() => bla(-1)}><ChevronLeft size={28} strokeWidth={2.4} /></IkonKnapp>
        <IkonKnapp navn={visning === "uke" ? "Neste uke" : "Neste måned"} onClick={() => bla(1)}><ChevronRight size={28} strokeWidth={2.4} /></IkonKnapp>
      </Topp>

      {visning === "uke"
        ? <div className="-mx-5"><Ukestav mandag={man} hendelser={mine} valgt={valgtIso} onVelg={gaaTil} /></div>
        : (
          <div className="-mx-5 bg-blekk px-px pb-px text-ark">
            <div className="grid grid-cols-7 py-2 text-center text-[14px] font-semibold">{["ma", "ti", "on", "to", "fr", "lø", "sø"].map((d) => <span key={d}>{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-px">
              {Array.from({ length: 42 }, (_, i) => plussDager(fra, i)).map((d) => {
                const iso = isoDag(d), dagens = paaDag(mine, d);
                return (
                  <button key={iso} type="button" onClick={() => { setDag(d); setVisning("uke"); }}
                    aria-label={`${d.toLocaleDateString("nb-NO", { day: "numeric", month: "long" })}, ${dagens.length} avtaler`}
                    className={cn("flex h-[62px] flex-col items-center gap-1 pt-1.5 text-blekk", iso === idag ? "bg-lys" : d.getMonth() === dag.getMonth() ? "bg-ark" : "bg-felt text-blekk-2")}>
                    <span className="text-[15px] font-bold leading-none tabular-nums">{d.getDate()}</span>
                    {dagens[0] && <Tegn navn={tegnFor(dagens[0].title)} size={26} />}
                    <span className="flex h-[5px] gap-[2px]">{dagens.slice(1, 5).map((h) => <span key={h.id + h.start_at} className="h-full w-[2.5px] bg-current" />)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      <div className="mt-4 flex gap-2">
        {(["uke", "maaned"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={visning === v} onClick={() => setVisning(v)}
            className={cn("min-h-[44px] flex-1 rounded-kant font-semibold", visning === v ? "bg-blekk text-ark" : "bg-felt")}>{v === "uke" ? "Uke" : "Måned"}</button>
        ))}
        {!gjest && <button type="button" className="knapp flex-[1.4]" style={{ minHeight: 44 }} onClick={() => setSkjema({ dag: isoDag(visning === "uke" ? dag : new Date()), hendelse: null })}><Plus size={20} strokeWidth={2.8} />Ny avtale</button>}
      </div>

      <div className="mt-3"><FolkFilter folk={members} valgt={hvem} onEndre={setHvem} /></div>

      {visning === "uke" && (laster ? <div className="mt-6"><Laster /></div> : (
        <div className="mt-4">
          {tidligere.length > 0 && !visTidligere && (
            <button type="button" className="mb-2 min-h-[44px] font-semibold underline underline-offset-4" onClick={() => setVisTidligere(true)}>
              {tidligere.length === 1 ? "Vis mandag" : `Vis mandag til ${tidligere.at(-1)!.toLocaleDateString("nb-NO", { weekday: "long" })}`}
            </button>
          )}
          {dager.filter((d) => visTidligere || !tidligere.includes(d)).map((d) => {
            const iso = isoDag(d), dagens = paaDag(mine, d);
            return (
              <section key={iso} id={`dag-${iso}`} className="scroll-mt-4 border-t-2 border-strek py-3">
                <div className="flex items-center justify-between">
                  <h2 className={cn("text-[18px] font-bold", iso < idag && "text-blekk-2")}>{dagsnavn(d)}</h2>
                  {!gjest && <IkonKnapp navn={`Ny avtale ${dagsnavn(d).toLowerCase()}`} onClick={() => setSkjema({ dag: iso, hendelse: null })}><Plus size={22} strokeWidth={2.6} /></IkonKnapp>}
                </div>
                {dagens.map((h) => <Avtalerad key={h.id + h.start_at} h={h} onClick={() => setVis(h)} />)}
              </section>
            );
          })}
        </div>
      ))}

      <Ark apent={!!vis} onLukk={() => setVis(null)} tittel={vis?.title ?? ""}>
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
            {vis.import_id ? <p className="mt-5 text-blekk-2">Endre eller slett den i kalenderen den kommer fra.</p> : !gjest && (
              <div className="mt-6 flex gap-2">
                <button className="knapp flex-1" onClick={() => { setSkjema({ dag: isoDag(new Date(vis.serie_start)), hendelse: vis }); setVis(null); }}>Endre</button>
                <button className="knapp knapp-lett flex-1" onClick={() => slett(vis)}>Slett</button>
              </div>
            )}
          </>
        )}
      </Ark>

      {skjema && <AvtaleSkjema dag={skjema.dag} hendelse={skjema.hendelse} onLukk={() => setSkjema(null)} onLagret={() => { setSkjema(null); hent(); }} />}
    </div>
  );
}
