"use client";

import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Del, Feil } from "@/components/ui";

/** Familiens avtaler i kalenderen som alt ligger på telefonen. Bare én vei: Heim til telefonen. */
export default function IosCalendarFeed() {
  const [supabase] = useState(() => createClient());
  const { household } = useHousehold();
  const [token, setToken] = useState<string | null>(null);
  const [klar, setKlar] = useState(false);
  const [venter, setVenter] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);
  const [kopiert, setKopiert] = useState(false);

  useEffect(() => {
    let med = true;
    supabase.from("calendar_feeds").select("token").eq("household_id", household.id).is("revoked_at", null).order("created_at").limit(1).maybeSingle()
      .then(({ data }) => { if (med) { setToken(data?.token ?? null); setKlar(true); } });
    return () => { med = false; };
  }, [household.id, supabase]);

  async function lag() {
    setVenter(true); setFeil(null);
    const { data, error } = await supabase.rpc("create_calendar_feed", { p_label: "Heim-kalender" });
    setVenter(false);
    if (error) setFeil("Lenken ble ikke laget. Prøv igjen."); else setToken(data as string);
  }
  async function trekk() {
    if (!confirm("Trekke tilbake lenken? Kalendere som bruker den, slutter å bli oppdatert.")) return;
    const { error } = await supabase.from("calendar_feeds").update({ revoked_at: new Date().toISOString() }).eq("token", token!);
    if (error) { setFeil("Lenken ble ikke trukket tilbake. Prøv igjen."); return; }
    setToken(null); setKopiert(false);
  }
  if (!klar) return null;
  const https = token ? `${window.location.origin}/api/ics/${token}` : "";

  return (
    <Del tittel="Avtalene i telefonens kalender">
      <p className="text-blekk-2">Se familiens avtaler sammen med dine egne i Apple, Google eller Outlook.</p>
      {feil && <Feil>{feil}</Feil>}
      {!token ? <button className="knapp knapp-lett mt-3" disabled={venter} onClick={lag}>{venter ? "Lager lenke" : "Lag en lenke"}</button> : (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="knapp" href={https.replace(/^https?:/, "webcal:")}>Åpne i kalenderen</a>
            <button className="knapp knapp-lett" onClick={async () => { try { await navigator.clipboard.writeText(https); setKopiert(true); } catch { setFeil("Fikk ikke kopiert lenken."); } }}>{kopiert ? <Check size={19} strokeWidth={3} /> : <Copy size={19} />}{kopiert ? "Kopiert" : "Kopier lenken"}</button>
          </div>
          <p className="mt-2 text-blekk-2">Alle som har lenken, kan lese avtalene. <button className="font-semibold underline underline-offset-4" onClick={trekk}>Trekk den tilbake</button></p>
        </>
      )}
    </Del>
  );
}
