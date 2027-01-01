"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, Del, Feil, IkonKnapp, Merke } from "@/components/ui";

type Kalender = { id: string; label: string; last_synced_at: string | null; last_error: string | null };
const FELT = "id, label, last_synced_at, last_error";

function sist(iso: string | null): string {
  if (!iso) return "Ikke hentet ennå";
  const min = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 2) return "Hentet nå nettopp";
  if (min < 60) return `Hentet for ${min} minutter siden`;
  const t = Math.round(min / 60);
  if (t < 24) return t === 1 ? "Hentet for en time siden" : `Hentet for ${t} timer siden`;
  const d = Math.round(t / 24);
  return d === 1 ? "Hentet i går" : `Hentet for ${d} dager siden`;
}

/** Kalendere fra skole, lag og jobb, lagt inn med lenke. */
export default function CalendarImports() {
  const [supabase] = useState(() => createClient());
  const { household } = useHousehold();
  const [alle, setAlle] = useState<Kalender[]>([]);
  const [apent, setApent] = useState(false);
  const [navn, setNavn] = useState("");
  const [lenke, setLenke] = useState("");
  const [henter, setHenter] = useState<string | null>(null);
  const [feil, setFeil] = useState<string | null>(null);

  const last = useCallback(async () => {
    const { data } = await supabase.from("calendar_imports").select(FELT).eq("household_id", household.id).order("created_at");
    setAlle((data ?? []) as Kalender[]);
  }, [supabase, household.id]);
  useEffect(() => { last(); }, [last]);

  async function hent(id: string) {
    setHenter(id);
    await fetch("/api/calendar-imports/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ importId: id }) }).catch(() => null);
    await last(); setHenter(null);
  }
  async function leggTil(e: React.FormEvent) {
    e.preventDefault(); setFeil(null);
    const { data, error } = await supabase.from("calendar_imports").insert({ household_id: household.id, label: navn.trim(), source_url: lenke.trim(), color: "#15324d" }).select("id").single();
    if (error || !data) { setFeil("Kalenderen ble ikke lagret. Prøv igjen."); return; }
    setApent(false); setNavn(""); setLenke(""); await last(); hent(data.id);
  }
  async function fjern(k: Kalender) {
    if (!confirm(`Fjerne «${k.label}»? Avtalene derfra forsvinner fra Heim.`)) return;
    await supabase.from("calendar_imports").delete().eq("id", k.id); last();
  }

  return (
    <Del tittel="Hent inn andre kalendere">
      <p className="text-blekk-2">Skolen, fotballaget og jobben har ofte en kalenderlenke. Lim den inn, så kommer avtalene hit. Heim ser etter endringer flere ganger om dagen.</p>
      {alle.map((k) => (
        <div key={k.id} className="mt-2 flex items-center border-t-2 border-strek pt-2">
          <span className="min-w-0 flex-1"><span className="block text-[17px] font-semibold">{k.label}</span><span className={k.last_error ? "font-semibold text-hast" : "text-blekk-2"}>{henter === k.id ? "Henter avtalene" : k.last_error ?? sist(k.last_synced_at)}</span></span>
          <IkonKnapp navn={`Hent ${k.label} på nytt`} onClick={() => hent(k.id)}><RefreshCw size={20} className={henter === k.id ? "animate-spin" : ""} /></IkonKnapp>
          <IkonKnapp navn={`Fjern ${k.label}`} onClick={() => fjern(k)}><Trash2 size={20} /></IkonKnapp>
        </div>
      ))}
      <button className="knapp knapp-lett mt-3" onClick={() => { setApent(true); setFeil(null); }}>Legg til en kalender</button>
      <Ark apent={apent} onLukk={() => setApent(false)} tittel="Legg til en kalender">
        <form onSubmit={leggTil} className="space-y-3">
          <label className="block"><Merke>Navn</Merke><input className="felt" autoFocus required placeholder="Skolen" value={navn} onChange={(e) => setNavn(e.target.value)} /></label>
          <label className="block"><Merke>Lenke</Merke><input className="felt" type="url" required placeholder="webcal:// eller https://" value={lenke} onChange={(e) => setLenke(e.target.value)} /></label>
          {feil && <Feil>{feil}</Feil>}
          <button className="knapp w-full" disabled={!navn.trim() || !lenke.trim()}>Hent avtalene</button>
        </form>
      </Ark>
    </Del>
  );
}
