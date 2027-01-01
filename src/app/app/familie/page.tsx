"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Pencil, UserMinus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold, type Member } from "@/components/HouseholdContext";
import { Ark, Del, Feil, IkonKnapp, Merke, Stempel, Topp, Valg } from "@/components/ui";
import CalendarImports from "@/components/CalendarImports";
import IosCalendarFeed from "@/components/IosCalendarFeed";
import Telefonen from "@/components/Telefonen";
import { ryddTelefonen } from "@/lib/push-client";
import { signOut } from "@/app/app/actions";

export default function FamilieSide() {
  const { household, members, myHouseholds, myHouseholdRole } = useHousehold();
  const gjest = myHouseholdRole === "gjest";
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [venter, setVenter] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);
  const [ark, setArk] = useState<"inviter" | "barn" | "kode" | null>(null);
  const [rolle, setRolle] = useState<"medlem" | "gjest">("medlem");
  const [kode, setKode] = useState<string | null>(null);
  const [kopiert, setKopiert] = useState(false);
  const [tekst, setTekst] = useState("");
  const [endre, setEndre] = useState<Member | null>(null);

  const aapne = (a: typeof ark) => { setArk(a); setFeil(null); setTekst(""); setKode(null); setKopiert(false); };

  async function lagKode() {
    setVenter(true); setFeil(null);
    const { data, error } = await supabase.rpc("create_invite", { p_ttl_hours: 168, p_role: rolle });
    setVenter(false);
    if (error) setFeil("Koden ble ikke laget. Prøv igjen."); else setKode(data as string);
  }
  async function kopier() {
    try { await navigator.clipboard.writeText(kode!); setKopiert(true); } catch { setFeil("Hold fingeren på koden for å kopiere den."); }
  }
  async function leggTilBarn(e: React.FormEvent) {
    e.preventDefault(); setVenter(true); setFeil(null);
    const { error } = await supabase.rpc("add_child", { p_name: tekst.trim(), p_color: "#15324d" });
    setVenter(false);
    if (error) { setFeil("Barnet ble ikke lagt til. Prøv igjen."); return; }
    setArk(null); router.refresh();
  }
  async function bliMed(e: React.FormEvent) {
    e.preventDefault(); setVenter(true); setFeil(null);
    const { error } = await supabase.rpc("join_household", { p_code: tekst.trim().toUpperCase() });
    setVenter(false);
    if (error) { setFeil("Koden virker ikke. Den kan være brukt, eller eldre enn sju dager."); return; }
    setArk(null); router.push("/app"); router.refresh();
  }
  async function bytt(id: string) { await supabase.rpc("set_active_household", { p_hid: id }); router.push("/app"); router.refresh(); }
  async function endreNavn(e: React.FormEvent) {
    e.preventDefault(); setVenter(true); setFeil(null);
    const { error } = await supabase.rpc("rename_member", { p_member_id: endre!.id, p_name: tekst.trim() });
    setVenter(false);
    if (error) { setFeil("Navnet ble ikke endret. Prøv igjen."); return; }
    setEndre(null); router.refresh();
  }
  async function fjernGjest(m: Member) {
    if (!confirm(`Fjerne ${m.name}? Da ser ${m.name} ikke lenger kalenderen og middagene deres. Avtaler som bare gjaldt ${m.name}, gjelder etterpå hele familien.`)) return;
    setFeil(null);
    const { data, error } = await supabase.from("members").delete().eq("id", m.id).eq("household_role", "gjest").select("id");
    if (error || !data?.length) { setFeil(`${m.name} ble ikke fjernet. Prøv igjen.`); return; }
    router.refresh();
  }
  async function forlat() {
    if (!confirm(`Forlate ${household.name}? Da ser du ikke lenger avtalene og listene deres.`)) return;
    const { error } = await supabase.rpc("leave_household", { p_hid: household.id });
    if (error) setFeil("Det gikk ikke. Prøv igjen."); else { router.push("/app"); router.refresh(); }
  }

  return (
    <div className="px-5">
      <Topp tittel={household.name} />

      {members.map((m) => (
        <div key={m.id} className="flex items-center gap-4 border-t-2 border-strek py-2.5">
          <Stempel person={m} size={44} />
          <span className="min-w-0 flex-1"><span className="block text-[19px] font-semibold">{m.name}</span>{(m.role === "child" || m.household_role === "gjest") && <span className="text-blekk-2">{m.household_role === "gjest" ? "Gjest" : "Barn"}</span>}</span>
          {!gjest && <IkonKnapp navn={`Endre navnet til ${m.name}`} onClick={() => { setEndre(m); setTekst(m.name); setFeil(null); }}><Pencil size={19} /></IkonKnapp>}
          {!gjest && m.household_role === "gjest" && <IkonKnapp navn={`Fjern ${m.name}`} onClick={() => fjernGjest(m)}><UserMinus size={19} /></IkonKnapp>}
        </div>
      ))}
      {!gjest && (
        <div className="mt-4 flex gap-2">
          <button className="knapp flex-1" onClick={() => aapne("inviter")}>Inviter en voksen</button>
          <button className="knapp knapp-lett flex-1" onClick={() => aapne("barn")}>Legg til barn</button>
        </div>
      )}

      <div id="telefonen" className="scroll-mt-4"><Del tittel="Varsler på denne telefonen"><Telefonen /></Del></div>

      {!gjest && <CalendarImports />}
      {!gjest && <IosCalendarFeed />}

      <Del tittel="Flere familier">
        {myHouseholds.length > 1 && <div className="mb-3 flex flex-wrap gap-2">{myHouseholds.map((h) => <Valg key={h.id} paa={h.id === household.id} onClick={() => h.id !== household.id && bytt(h.id)}>{h.name}</Valg>)}</div>}
        <button className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => aapne("kode")}>Bli med i en familie med kode</button>
      </Del>

      {feil && !ark && !endre && <Feil>{feil}</Feil>}
      <div className="mt-8 flex flex-wrap gap-x-7 border-t-2 border-strek pt-3">
        <button className="min-h-[44px] font-semibold" disabled={venter} onClick={async () => { setVenter(true); await ryddTelefonen(); await signOut(); }}>Logg ut</button>
        <button className="min-h-[44px] font-semibold text-hast" onClick={forlat}>Forlat familien</button>
      </div>

      <Ark apent={ark === "inviter"} onLukk={() => setArk(null)} tittel="Inviter en voksen">
        {!kode ? (
          <>
            <div className="flex gap-2"><Valg paa={rolle === "medlem"} onClick={() => setRolle("medlem")}>Med i familien</Valg><Valg paa={rolle === "gjest"} onClick={() => setRolle("gjest")}>Gjest</Valg></div>
            <p className="mt-3">{rolle === "medlem" ? "Ser og endrer alt, på lik linje med deg." : "Ser kalenderen og middagene, men ikke handlelister og gjøremål. Passer for besteforeldre og barnevakt."}</p>
            {feil && <Feil>{feil}</Feil>}
            <button className="knapp mt-4 w-full" disabled={venter} onClick={lagKode}>{venter ? "Lager kode" : "Lag kode"}</button>
          </>
        ) : (
          <>
            <p>Send koden til den du vil ha med. Den virker én gang, i sju dager.</p>
            <p className="my-4 bg-felt py-4 text-center text-[36px] font-bold tracking-[0.12em]">{kode}</p>
            {feil && <Feil>{feil}</Feil>}
            <button className="knapp w-full" onClick={kopier}>{kopiert ? <Check size={19} strokeWidth={3} /> : <Copy size={19} />}{kopiert ? "Kopiert" : "Kopier koden"}</button>
          </>
        )}
      </Ark>
      <Ark apent={ark === "barn"} onLukk={() => setArk(null)} tittel="Legg til barn">
        <form onSubmit={leggTilBarn}><label className="block"><Merke>Fornavn</Merke><input className="felt" autoFocus required value={tekst} onChange={(e) => setTekst(e.target.value)} /></label>{feil && <Feil>{feil}</Feil>}<button className="knapp mt-4 w-full" disabled={venter || !tekst.trim()}>Legg til barnet</button></form>
      </Ark>
      <Ark apent={ark === "kode"} onLukk={() => setArk(null)} tittel="Bli med i en familie">
        <form onSubmit={bliMed}><label className="block"><Merke>Koden du har fått</Merke><input className="felt uppercase tracking-[0.1em]" autoFocus required maxLength={10} value={tekst} onChange={(e) => setTekst(e.target.value)} /></label>{feil && <Feil>{feil}</Feil>}<button className="knapp mt-4 w-full" disabled={venter || !tekst.trim()}>Bli med</button></form>
      </Ark>
      <Ark apent={!!endre} onLukk={() => setEndre(null)} tittel="Endre navn">
        <form onSubmit={endreNavn}><label className="block"><Merke>Navn</Merke><input className="felt" autoFocus required value={tekst} onChange={(e) => setTekst(e.target.value)} /></label>{feil && <Feil>{feil}</Feil>}<button className="knapp mt-4 w-full" disabled={venter || !tekst.trim()}>Lagre navnet</button></form>
      </Ark>
    </div>
  );
}
