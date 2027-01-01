"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Feil, Merke } from "@/components/ui";
import { Logo, Tegn } from "@/components/tegn";
import { fornavn } from "@/lib/folk";

export default function NoHousehold({ meName }: { meName: string }) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [navn, setNavn] = useState("");
  const [kode, setKode] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  const [venter, setVenter] = useState(false);

  async function lag(e: React.FormEvent) {
    e.preventDefault(); setVenter(true); setFeil(null);
    const { error } = await supabase.rpc("create_household", { p_name: navn.trim() || "Hjemme" });
    setVenter(false);
    if (error) setFeil("Det gikk ikke. Prøv igjen."); else router.refresh();
  }
  async function bliMed(e: React.FormEvent) {
    e.preventDefault(); if (!kode.trim()) return;
    setVenter(true); setFeil(null);
    const { error } = await supabase.rpc("join_household", { p_code: kode.trim() });
    setVenter(false);
    if (error) setFeil("Koden virker ikke. Den kan være brukt, eller eldre enn sju dager. Be om en ny."); else router.refresh();
  }

  return (
    <main className="mx-auto max-w-[420px] px-5 pb-10 pt-6">
      <Logo />
      <Tegn navn="hus" size={170} className="mx-auto mt-8" />
      <h1 className="mt-6 text-[34px] font-bold leading-none tracking-[-0.02em]">Hei, {fornavn(meName)}</h1>
      <form onSubmit={lag} className="mt-6"><label className="block"><Merke>Hva heter familien?</Merke><input className="felt" placeholder="Familien Ugleberg" value={navn} onChange={(e) => setNavn(e.target.value)} /></label><button className="knapp mt-3 w-full" disabled={venter}>Start en ny familie</button></form>
      <form onSubmit={bliMed} className="mt-8 border-t-2 border-strek pt-6"><label className="block"><Merke>Har du fått en kode?</Merke><input className="felt uppercase" value={kode} onChange={(e) => setKode(e.target.value)} /></label><button className="knapp knapp-lett mt-3 w-full" disabled={venter || !kode.trim()}>Bli med i familien</button></form>
      {feil && <Feil>{feil}</Feil>}
    </main>
  );
}
