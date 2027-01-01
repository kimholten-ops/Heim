import type { Metadata } from "next";
import Link from "next/link";
import { Logo, Tegn } from "@/components/tegn";

export const metadata: Metadata = { title: "Ingen dekning", robots: { index: false, follow: false } };

// Vises av tjenestearbeideren når siden ikke er åpnet før og telefonen er uten nett.
export default function UtenNett() {
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col px-5 pb-10 pt-6">
      <Logo />
      <Tegn navn="telt" size={190} className="mx-auto mt-8" />
      <h1 className="mt-6 text-[36px] font-bold leading-none tracking-[-0.02em]">Ingen dekning</h1>
      <p className="mt-3 text-[17px]">Heim trenger nett for å hente denne siden. Prøv igjen når du har dekning.</p>
      <Link href="/app" className="knapp mt-5">Prøv igjen</Link>
    </main>
  );
}
