"use client";

import { useEffect, useState } from "react";
import { MapPin, Repeat, Rss } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, Feil, Stempel } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import { fraIso, isoDag, klokke, stor } from "@/lib/dato";
import { slettAvtale, type Hendelse, type Omfang } from "@/lib/hendelser";
import { norskDagAv } from "@/lib/gjentakelse";
import { fornavn } from "@/lib/folk";

const GJENTAS: Record<string, string> = { daily: "hver dag", weekly: "hver uke", biweekly: "annenhver uke", monthly: "hver måned", yearly: "hvert år" };
const MAKS_AVLYST = 4;
export const langDag = (iso: string) => fraIso(iso).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });

/** Én avtale åpnet. I en fast avtale velger man om endringen gjelder den ene gangen, resten eller alle. */
export default function AvtaleArk({ h, gjest, onLukk, onEndre, onAvlyst, onEndret }: {
  h: Hendelse; gjest: boolean; onLukk: () => void; onEndre: (omfang: Omfang) => void; onAvlyst: (dag: string) => void; onEndret: () => void;
}) {
  const [supabase] = useState(() => createClient());
  const { members } = useHousehold();
  const fast = Boolean(GJENTAS[h.recurrence]), dag = norskDagAv(h.start_at), forste = dag === norskDagAv(h.serie_start);
  const [velger, setVelger] = useState<"endre" | "slette" | null>(null);
  const [jobber, setJobber] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);

  // Ganger som er avlyst framover. De som er endret, har sin egen avtale og skal ikke settes opp igjen her.
  const [avlyst, setAvlyst] = useState<string[]>([]);
  useEffect(() => {
    const framover = (h.unntak ?? []).filter((d) => d >= isoDag(new Date())).sort();
    if (gjest || !fast || !framover.length) return;
    let med = true;
    supabase.from("events").select("serie_dag").eq("serie_id", h.id).then(({ data }) => {
      if (med && data) setAvlyst(framover.filter((d) => !data.some((e) => e.serie_dag === d)));
    });
    return () => { med = false; };
  }, [supabase, h.id, h.unntak, fast, gjest]);

  async function slett(omfang: Omfang) {
    if (omfang === "alle" && !confirm(fast ? `Slette alle gangene med «${h.title}», også de som har vært?` : `Slette «${h.title}»?`)) return;
    setJobber(true); setFeil(null);
    const ok = await slettAvtale(supabase, h, omfang);
    setJobber(false);
    if (!ok) { setFeil("Avtalen ble ikke slettet. Sjekk nettet og prøv igjen."); return; }
    if (omfang === "denne") onAvlyst(dag); else onEndret();
  }
  async function settOpp(d: string) {
    setFeil(null);
    const { error } = await supabase.rpc("angre_avlysning", { p_id: h.id, p_dag: d });
    if (error) setFeil("Den ble ikke satt opp igjen. Prøv igjen."); else onEndret();
  }
  const velg = (omfang: Omfang) => (velger === "endre" ? onEndre(omfang) : slett(omfang));

  return (
    <Ark apent onLukk={onLukk} tittel={h.title}>
      <div className="flex items-start gap-4">
        <TegnFor tekst={h.title} size={96} />
        <div className="space-y-1.5 pt-1 text-[17px]">
          <p className="font-semibold">{stor(new Date(h.start_at).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" }))}</p>
          <p>{h.all_day ? "Hele dagen" : `${klokke(h.start_at)} til ${klokke(h.end_at)}`}</p>
          {h.location && <p className="flex items-center gap-1.5"><MapPin size={17} />{h.location}</p>}
          {fast && <p className="flex items-center gap-1.5"><Repeat size={17} className="flex-shrink-0" />Gjentas {GJENTAS[h.recurrence]}{h.slutter && ` til ${fraIso(h.slutter).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" })}`}</p>}
          {h.serie_id && <p className="flex items-center gap-1.5"><Repeat size={17} className="flex-shrink-0" />Endret bare denne gangen</p>}
          {h.import_id && <p className="flex items-center gap-1.5"><Rss size={17} />Hentet fra en annen kalender</p>}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        {members.filter((m) => h.event_members.some((x) => x.member_id === m.id)).map((m) => (
          <span key={m.id} className="inline-flex items-center gap-2 font-semibold"><Stempel person={m} size={30} />{fornavn(m.name)}</span>
        ))}
      </div>
      {feil && <Feil>{feil}</Feil>}

      {h.import_id ? <p className="mt-5 text-blekk-2">Endre eller slett den i kalenderen den kommer fra.</p> : gjest ? null : velger ? (
        <div role="group" aria-labelledby="omfang" className="mt-6 space-y-2">
          <h3 id="omfang" className="text-[19px] font-bold">{velger === "endre" ? "Hva vil du endre?" : "Hva vil du slette?"}</h3>
          <button className="knapp w-full" autoFocus disabled={jobber} onClick={() => velg("denne")}>Bare {langDag(dag)}</button>
          {!forste && <button className="knapp knapp-lett w-full" disabled={jobber} onClick={() => velg("resten")}>Denne og alle senere</button>}
          <button className="knapp knapp-lett w-full" disabled={jobber} onClick={() => velg("alle")}>Alle gangene</button>
          <button className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => setVelger(null)}>Tilbake</button>
        </div>
      ) : (
        <div className="mt-6 flex gap-2">
          <button className="knapp flex-1" onClick={() => (fast ? setVelger("endre") : onEndre("alle"))}>Endre</button>
          <button className="knapp knapp-lett flex-1" disabled={jobber} onClick={() => (fast ? setVelger("slette") : slett("alle"))}>Slett</button>
        </div>
      )}

      {!velger && avlyst.length > 0 && (
        <div className="mt-6">
          <h3 className="font-bold">Avlyst</h3>
          {avlyst.slice(0, MAKS_AVLYST).map((d) => (
            <div key={d} className="flex items-center justify-between gap-3 border-b-2 border-strek">
              <span>{stor(langDag(d))}</span>
              <button className="min-h-[44px] flex-shrink-0 font-semibold underline underline-offset-4" onClick={() => settOpp(d)}>Sett opp igjen</button>
            </div>
          ))}
          {avlyst.length > MAKS_AVLYST && <p className="mt-2 text-blekk-2">Og {avlyst.length - MAKS_AVLYST} senere.</p>}
        </div>
      )}
    </Ark>
  );
}
