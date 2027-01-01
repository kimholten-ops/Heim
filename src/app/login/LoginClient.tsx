"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Feil, Merke } from "@/components/ui";
import { Logo, Tegn } from "@/components/tegn";

const PAA_NORSK: [RegExp, string][] = [
  [/invalid login credentials/i, "E-posten eller passordet stemmer ikke."],
  [/email not confirmed/i, "Bekreft e-posten din først. Lenken ligger i innboksen."],
  [/already registered/i, "Det finnes alt en konto med denne e-posten. Logg inn i stedet."],
  [/rate limit|too many/i, "For mange forsøk. Vent litt og prøv igjen."],
  [/valid email|invalid email/i, "Sjekk at e-posten er skrevet riktig."],
];

export default function LoginClient() {
  const [supabase] = useState(() => createClient());
  const router = useRouter();
  const [ny, setNy] = useState(useSearchParams().get("tab") === "signup");
  const [navn, setNavn] = useState("");
  const [epost, setEpost] = useState("");
  const [passord, setPassord] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  const [beskjed, setBeskjed] = useState<string | null>(null);
  const [venter, setVenter] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setVenter(true); setFeil(null); setBeskjed(null);
    const { data, error } = ny
      ? await supabase.auth.signUp({ email: epost, password: passord, options: { data: { display_name: navn.trim() } } })
      : await supabase.auth.signInWithPassword({ email: epost, password: passord });
    setVenter(false);
    if (error) { setFeil(PAA_NORSK.find(([re]) => re.test(error.message))?.[1] ?? "Det gikk ikke. Prøv igjen om litt."); return; }
    if (ny && !data.session) { setBeskjed("Kontoen er laget. Åpne lenken i e-posten du har fått, og logg inn."); setNy(false); return; }
    router.push("/app"); router.refresh();
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col px-5 pb-10 pt-6">
      <Link href="/" aria-label="Heim, til forsiden"><Logo /></Link>
      <Tegn navn="hus" size={190} className="mx-auto mt-8" />
      <h1 className="mt-6 text-[36px] font-bold leading-none tracking-[-0.02em]">{ny ? "Lag konto" : "Logg inn"}</h1>
      <form onSubmit={send} className="mt-5 space-y-3">
        {ny && <label className="block"><Merke>Fornavn</Merke><input className="felt" autoComplete="given-name" required value={navn} onChange={(e) => setNavn(e.target.value)} /></label>}
        <label className="block"><Merke>E-post</Merke><input className="felt" type="email" autoComplete="email" required value={epost} onChange={(e) => setEpost(e.target.value)} /></label>
        <label className="block"><Merke>{ny ? "Passord, minst 8 tegn" : "Passord"}</Merke><input className="felt" type="password" autoComplete={ny ? "new-password" : "current-password"} required minLength={ny ? 8 : undefined} value={passord} onChange={(e) => setPassord(e.target.value)} /></label>
        {feil && <Feil>{feil}</Feil>}
        {beskjed && <p role="status" className="font-semibold">{beskjed}</p>}
        <button className="knapp w-full" disabled={venter}>{venter ? "Vent litt" : ny ? "Lag konto" : "Logg inn"}</button>
      </form>
      <button type="button" className="mt-3 min-h-[44px] font-semibold underline underline-offset-4" onClick={() => { setNy(!ny); setFeil(null); setBeskjed(null); }}>{ny ? "Jeg har konto fra før" : "Jeg er ny her"}</button>
    </main>
  );
}
