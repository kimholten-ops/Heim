"use client";

import { useCallback, useEffect, useState } from "react";
import { EllipsisVertical, Share, SquarePlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Feil, Hake } from "@/components/ui";
import { erAndroid, erApple, erInstallert, lesTilstand, prov, slaaAv, slaaPaa, type Tilstand, type Valg } from "@/lib/push-client";
import { installer, TILBUD_KOM } from "@/lib/installer";

const VALG: [keyof Valg, string, string][] = [
  ["avtaler", "Avtaler", "En halvtime før de begynner"],
  ["dagen", "Dagen i dag", "Kl. 7 på hverdager og kl. 9 i helgen"],
];

function Trinn({ nr, children }: { nr: number; children: React.ReactNode }) {
  return <li className="flex gap-3 border-t-2 border-strek py-2.5"><span className="w-6 flex-shrink-0 text-[19px] font-bold">{nr}</span><span>{children}</span></li>;
}
const Ikon = ({ av: I }: { av: typeof Share }) => <I size={20} strokeWidth={2.2} className="mx-0.5 inline align-[-4px]" aria-hidden />;

/** Heim på hjemskjermen og varsler på denne telefonen. Viser bare det neste steget for telefonen den står på. */
export default function Telefonen({ onEndret }: { onEndret?: (t: Tilstand) => void }) {
  const [supabase] = useState(() => createClient());
  const [tilstand, setTilstand] = useState<Tilstand | null>(null);
  const [installert, setInstallert] = useState(true);
  const [tilbud, setTilbud] = useState(false);
  const [venter, setVenter] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);
  const [beskjed, setBeskjed] = useState<string | null>(null);

  const les = useCallback(async () => {
    const t = await lesTilstand(supabase).catch((): Tilstand => ({ steg: "mangler" }));
    setTilstand(t); setInstallert(erInstallert()); onEndret?.(t);
  }, [supabase, onEndret]);
  useEffect(() => {
    les();
    const kom = () => setTilbud(!!window.__heimTilbud);
    kom();
    window.addEventListener(TILBUD_KOM, kom);
    document.addEventListener("visibilitychange", les);   // kommer tilbake fra telefonens innstillinger
    return () => { window.removeEventListener(TILBUD_KOM, kom); document.removeEventListener("visibilitychange", les); };
  }, [les]);

  async function gjor(hva: () => Promise<string | null>, gikk?: string) {
    setVenter(true); setFeil(null); setBeskjed(null);
    const f = await hva();
    await les();
    setVenter(false);
    if (f) setFeil(f); else if (gikk) setBeskjed(gikk);
  }
  async function velg(navn: keyof Valg) {
    if (tilstand?.steg !== "paa") return;
    const valg = { ...tilstand.valg, [navn]: !tilstand.valg[navn] };
    setTilstand({ ...tilstand, valg }); setFeil(null);
    const { error } = await supabase.from("push_subscriptions").update(valg).eq("endpoint", tilstand.adresse);
    if (error) { setTilstand(tilstand); setFeil("Valget ble ikke lagret. Prøv igjen."); }
  }

  if (!tilstand) return null;
  return (
    <div>
      {tilstand.steg === "hjemskjerm" && <>
        <p>iPhone viser varsler når Heim ligger på hjemskjermen:</p>
        <ol className="mt-3">
          <Trinn nr={1}>Trykk på del-knappen <Ikon av={Share} /> i Safari. Ser du den ikke, åpne menyen ved adressefeltet først.</Trinn>
          <Trinn nr={2}>Bla ned til «Legg til på Hjem-skjerm» <Ikon av={SquarePlus} />. La valget om å åpne den som app stå på.</Trinn>
          <Trinn nr={3}>Åpne Heim fra hjemskjermen og logg inn. Slå på varsler der.</Trinn>
        </ol>
      </>}

      {!installert && !erApple() && (tilbud
        ? <button className="knapp mb-4 w-full" onClick={() => installer().then((ja) => { setTilbud(false); if (ja) setInstallert(true); })}>Legg Heim på hjemskjermen</button>
        : erAndroid() && <p className="mb-4">Vil du ha Heim på hjemskjermen? Trykk på <Ikon av={EllipsisVertical} /> i nettleseren og velg «Legg til på startsiden» eller «Installer app».</p>)}

      {tilstand.steg === "av" && <button className="knapp w-full" disabled={venter} onClick={() => gjor(slaaPaa, "Varsler er på.")}>{venter ? "Slår på" : "Slå på varsler"}</button>}
      {tilstand.steg === "sperret" && <p>Varsler er stengt for Heim på denne telefonen. {erApple() ? "Åpne Innstillinger, velg Varslinger og deretter Heim." : erAndroid() ? "Hold fingeren på Heim-ikonet, velg Appinfo og deretter Varsler." : "Åpne innstillingene for siden i nettleseren, og tillat varsler."}</p>}
      {tilstand.steg === "mangler" && <p>Denne nettleseren kan ikke vise varsler. Bruk Safari på iPhone eller Chrome på Android.</p>}

      {tilstand.steg === "paa" && <>
        {VALG.map(([navn, hva, naar]) => (
          <div key={navn} className="flex items-center gap-4 border-t-2 border-strek py-2.5">
            <Hake paa={tilstand.valg[navn]} onClick={() => velg(navn)} navn={`${hva}: ${naar}`} />
            <span><span className="block text-[19px] font-semibold">{hva}</span><span className="text-blekk-2">{naar}</span></span>
          </div>
        ))}
        <div className="flex flex-wrap gap-x-7 border-t-2 border-strek pt-1">
          <button className="min-h-[44px] font-semibold underline underline-offset-4" disabled={venter} onClick={() => gjor(() => prov(tilstand.adresse), "Sendt. Det kommer om et øyeblikk.")}>Send et prøvevarsel</button>
          <button className="min-h-[44px] font-semibold underline underline-offset-4" disabled={venter} onClick={() => gjor(async () => { await slaaAv(); return null; })}>Slå av her</button>
        </div>
      </>}
      {feil && <Feil>{feil}</Feil>}
      {beskjed && <p role="status" className="mt-2 font-semibold">{beskjed}</p>}
    </div>
  );
}
