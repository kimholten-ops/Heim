"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { lenkeklient, paaNorsk } from "@/lib/epostlenke";
import { Feil, Merke } from "@/components/ui";
import { Logo, Tegn } from "@/components/tegn";

type Skjema = "inn" | "ny" | "glemt";
const TEKST: Record<Skjema, [tittel: string, knapp: string]> = { inn: ["Logg inn", "Logg inn"], ny: ["Lag konto", "Lag konto"], glemt: ["Glemt passordet?", "Send lenke"] };

export default function LoginClient() {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const tab = useSearchParams().get("tab");
  const [skjema, setSkjema] = useState<Skjema>(tab === "signup" ? "ny" : tab === "glemt" ? "glemt" : "inn");
  const [navn, setNavn] = useState("");
  const [epost, setEpost] = useState("");
  const [passord, setPassord] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  const [beskjed, setBeskjed] = useState<string | null>(null);
  const [venter, setVenter] = useState(false);
  const ny = skjema === "ny", glemt = skjema === "glemt";

  function bytt(til: Skjema) { setSkjema(til); setFeil(null); setBeskjed(null); }

  async function sendLenke() {
    const { error } = await lenkeklient().auth.resetPasswordForEmail(epost, { redirectTo: `${location.origin}/nytt-passord` });
    if (error) setFeil(paaNorsk(error.message));
    // Samme svar enten kontoen finnes eller ikke, så ingen kan bruke skjemaet til å sjekke hvem som bruker Heim.
    else setBeskjed("Finnes det en konto med denne e-posten, kommer det snart en lenke. Se også i søppelposten.");
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setVenter(true); setFeil(null); setBeskjed(null);
    if (glemt) { await sendLenke(); setVenter(false); return; }
    const { data, error } = ny
      ? await supabase.auth.signUp({ email: epost, password: passord, options: { data: { display_name: navn.trim() }, emailRedirectTo: `${location.origin}/login` } })
      : await supabase.auth.signInWithPassword({ email: epost, password: passord });
    setVenter(false);
    if (error) { setFeil(paaNorsk(error.message)); return; }
    if (ny && !data.session) { setSkjema("inn"); setBeskjed("Åpne lenken i e-posten du har fått, og logg inn. Kommer det ingen e-post, har du kanskje konto fra før."); return; }
    router.push("/app"); router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col px-5 pb-10 pt-6">
      <Link href="/" aria-label="Heim, til forsiden"><Logo /></Link>
      <Tegn navn={glemt ? "nokkel" : "hus"} size={190} className="mx-auto mt-8" />
      <h1 className="mt-6 text-[36px] font-bold leading-none tracking-[-0.02em]">{TEKST[skjema][0]}</h1>
      {glemt && <p className="mt-3 text-[17px]">Skriv e-posten du bruker i Heim. Du får en lenke der du velger et nytt passord.</p>}
      <form onSubmit={send} className="mt-5 space-y-3">
        {ny && <label className="block"><Merke>Fornavn</Merke><input className="felt" autoComplete="given-name" required value={navn} onChange={(e) => setNavn(e.target.value)} /></label>}
        <label className="block"><Merke>E-post</Merke><input className="felt" type="email" autoComplete="email" required value={epost} onChange={(e) => setEpost(e.target.value)} /></label>
        {!glemt && <label className="block"><Merke>{ny ? "Passord, minst 8 tegn" : "Passord"}</Merke><input className="felt" type="password" autoComplete={ny ? "new-password" : "current-password"} required minLength={ny ? 8 : undefined} value={passord} onChange={(e) => setPassord(e.target.value)} /></label>}
        {feil && <Feil>{feil}</Feil>}
        {beskjed && <p role="status" className="font-semibold">{beskjed}</p>}
        <button className="knapp w-full" disabled={venter}>{venter ? "Vent litt" : TEKST[skjema][1]}</button>
      </form>
      <div className="mt-3 flex flex-wrap justify-between gap-x-6">
        {skjema === "inn" && <button type="button" className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => bytt("glemt")}>Glemt passordet?</button>}
        <button type="button" className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => bytt(skjema === "inn" ? "ny" : "inn")}>{skjema === "inn" ? "Jeg er ny her" : glemt ? "Tilbake til innlogging" : "Jeg har konto fra før"}</button>
      </div>
    </main>
  );
}
