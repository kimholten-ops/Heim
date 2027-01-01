"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { lenkeklient, lesLenke, paaNorsk } from "@/lib/epostlenke";
import { Feil, Merke } from "@/components/ui";
import { Logo, Tegn } from "@/components/tegn";

// Siden lenken i «Glemt passordet?»-e-posten åpner. Nøklene i lenken brukes bare til å bytte passordet,
// aldri til å logge inn. Da kan ingen lure noen inn på en fremmed konto ved å sende dem en slik lenke.
export default function NyttPassord() {
  const klient = useRef<ReturnType<typeof lenkeklient> | null>(null);
  const [steg, setSteg] = useState<"leser" | "ugyldig" | "klar" | "ferdig">("leser");
  const [epost, setEpost] = useState("");
  const [passord, setPassord] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  const [venter, setVenter] = useState(false);

  useEffect(() => {
    if (klient.current) return;
    klient.current = lenkeklient();
    const lenke = lesLenke(location.hash);
    history.replaceState(null, "", location.pathname);   // nøklene skal ikke bli liggende i adressefeltet
    if (!lenke) { setSteg("ugyldig"); return; }
    klient.current.auth.setSession(lenke).then(({ data, error }) => {
      if (error || !data.user) { setSteg("ugyldig"); return; }
      setEpost(data.user.email ?? ""); setSteg("klar");
    });
  }, []);

  async function lagre(e: React.FormEvent) {
    e.preventDefault();
    setVenter(true); setFeil(null);
    const { error } = await klient.current!.auth.updateUser({ password: passord });
    if (error) { setVenter(false); setFeil(paaNorsk(error.message)); return; }
    await klient.current!.auth.signOut({ scope: "global" });   // logger ut alle andre steder kontoen er åpen
    setVenter(false); setSteg("ferdig");
  }

  const tittel = { leser: "Et øyeblikk", ugyldig: "Lenken virker ikke", klar: "Nytt passord", ferdig: "Passordet er byttet" }[steg];
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col px-5 pb-10 pt-6">
      <Link href="/" aria-label="Heim, til forsiden"><Logo /></Link>
      <Tegn navn="nokkel" size={190} className="mx-auto mt-8" />
      <h1 className="mt-6 text-[36px] font-bold leading-none tracking-[-0.02em]">{tittel}</h1>
      {steg === "ugyldig" && <>
        <p className="mt-3 text-[17px]">Den er brukt før eller for gammel. Be om en ny, og bruk den siste e-posten du får.</p>
        <Link href="/login?tab=glemt" className="knapp mt-5">Be om ny lenke</Link>
      </>}
      {steg === "klar" && <form onSubmit={lagre} className="mt-5 space-y-3">
        <label className="block"><Merke>E-post</Merke><input className="felt" type="email" autoComplete="username" readOnly value={epost} /></label>
        <label className="block"><Merke>Nytt passord, minst 8 tegn</Merke><input className="felt" type="password" autoComplete="new-password" required minLength={8} value={passord} onChange={(e) => setPassord(e.target.value)} /></label>
        {feil && <Feil>{feil}</Feil>}
        <button className="knapp w-full" disabled={venter}>{venter ? "Vent litt" : "Lagre passordet"}</button>
      </form>}
      {steg === "ferdig" && <>
        <p role="status" className="mt-3 text-[17px]">Du er logget ut alle steder. Logg inn med det nye passordet.</p>
        <Link href="/login" className="knapp mt-5">Logg inn</Link>
      </>}
    </main>
  );
}
