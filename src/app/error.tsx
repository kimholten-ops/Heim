"use client";

import { useEffect } from "react";
import { Tegn } from "@/components/tegn";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Heim:", error); }, [error]);
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col items-start justify-center px-5">
      <Tegn navn="oppvask" size={130} />
      <h1 className="mt-5 text-[34px] font-bold leading-none tracking-[-0.02em]">Siden gikk i stykker</h1>
      <p className="mt-3 text-[17px]">Det dere har lagret, er der fortsatt.</p>
      <button onClick={reset} className="knapp mt-5">Prøv igjen</button>
      {error.digest && <p className="mt-6 text-[15px] text-blekk-2">Feilkode {error.digest}</p>}
    </main>
  );
}
