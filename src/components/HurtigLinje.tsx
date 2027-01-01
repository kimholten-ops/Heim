"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Feil } from "@/components/ui";
import { Tegn } from "@/components/tegn";
import { parseSmartAddText } from "@/lib/smart-add-parse";
import { dagsnavn, fraIso } from "@/lib/dato";
import { forsteListe, lagreHendelse } from "@/lib/hendelser";

/** Ett felt for alt. Skriv det, og si om det er en avtale, et gjøremål eller noe som skal handles. */
export default function HurtigLinje({ onLagret }: { onLagret: () => void }) {
  const [supabase] = useState(() => createClient());
  const { household } = useHousehold();
  const [tekst, setTekst] = useState("");
  const [lagrer, setLagrer] = useState(false);
  const [svar, setSvar] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);

  const t = tekst.trim();
  const tolket = t ? parseSmartAddText(t)[0] : undefined;
  const naar = tolket?.date ? `${dagsnavn(fraIso(tolket.date))}${tolket.startTime ? ` kl. ${tolket.startTime}` : ""}` : null;

  async function lagre(slags: "avtale" | "gjoremal" | "handle") {
    if (!t || lagrer) return;
    setLagrer(true); setFeil(null); setSvar(null);
    let ok = false, beskjed = "";
    if (slags === "avtale" && tolket?.date) {
      ok = await lagreHendelse(supabase, household.id, { ...tolket, date: tolket.date });
      beskjed = `${tolket.title} står i kalenderen, ${naar!.toLowerCase()}.`;
    } else {
      const liste = await forsteListe(supabase, household.id, slags === "handle" ? "handle" : "gjoremal");
      if (liste && slags === "handle") {
        ok = !(await supabase.from("list_items").insert({ list_id: liste, text: t })).error;
        beskjed = `${t} står på handlelista.`;
      } else if (liste) {
        const tittel = tolket?.date ? tolket.title : t;
        ok = !(await supabase.from("todos").insert({ todo_list_id: liste, household_id: household.id, title: tittel, due_date: tolket?.date ?? null })).error;
        beskjed = `${tittel} står under gjøremål.`;
      }
    }
    setLagrer(false);
    if (!ok) { setFeil("Det ble ikke lagret. Sjekk nettet og prøv igjen."); return; }
    setTekst(""); setSvar(beskjed); onLagret();
  }

  const Mot = ({ slags, tegn, navn, av }: { slags: "avtale" | "gjoremal" | "handle"; tegn: string; navn: string; av?: boolean }) => (
    <button type="button" disabled={lagrer || av} onClick={() => lagre(slags)}
      className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-kant bg-stav px-2 font-semibold disabled:opacity-40">
      <Tegn navn={tegn} size={30} />{navn}
    </button>
  );

  return (
    <div>
      <label htmlFor="hurtig" className="sr-only">Legg til noe</label>
      <input id="hurtig" className="felt text-[17px]" autoComplete="off" enterKeyHint="done" placeholder="Legg til: Tannlege torsdag kl 9"
        value={tekst} onChange={(e) => { setTekst(e.target.value); setSvar(null); setFeil(null); }}
        onKeyDown={(e) => { if (e.key === "Enter") lagre(tolket?.date && tolket.startTime ? "avtale" : "gjoremal"); }} />
      {t && (
        <div className="mt-2">
          <p className="mb-2 text-blekk-2">{naar ? <>{tolket!.title}, <b className="text-blekk">{naar.toLowerCase()}</b>. Avtalen gjelder hele familien.</> : "Skriv en dag, så kan det bli en avtale."}</p>
          <div className="flex gap-2">
            <Mot slags="avtale" tegn="stav" navn="Avtale" av={!naar} />
            <Mot slags="gjoremal" tegn="rose" navn="Gjøremål" />
            <Mot slags="handle" tegn="nett" navn="Handle" />
          </div>
        </div>
      )}
      <div aria-live="polite">{svar && <p className="mt-2 font-semibold">{svar}</p>}</div>
      {feil && <Feil>{feil}</Feil>}
    </div>
  );
}
