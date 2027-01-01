import { Suspense } from "react";
import Link from "next/link";
import LoginClient from "./LoginClient";
import { HAR_DATABASE } from "@/lib/oppsett";
import { Logo, Tegn } from "@/components/tegn";

export default function LoginPage() {
  if (!HAR_DATABASE) return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col px-5 pb-10 pt-6">
      <Link href="/" aria-label="Heim, til forsiden"><Logo /></Link>
      <Tegn navn="nokkel" size={190} className="mx-auto mt-8" />
      <h1 className="mt-6 text-[36px] font-bold leading-none tracking-[-0.02em]">Ikke åpnet ennå</h1>
      <p className="mt-3 text-[17px]">Heim er under arbeid, og innloggingen er ikke satt opp.</p>
      <Link href="/" className="knapp mt-5">Til forsiden</Link>
    </main>
  );
  return <Suspense><LoginClient /></Suspense>;
}
