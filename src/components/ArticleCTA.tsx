import Link from "next/link";
import { Tegn } from "@/components/tegn";

export default function ArticleCTA() {
  return (
    <div className="my-9 flex flex-wrap items-center gap-5 bg-blekk px-5 py-5 text-ark">
      <Tegn navn="stav" size={72} />
      <div className="min-w-[200px] flex-1"><p className="text-[21px] font-bold">Prøv Heim</p><p>Felles kalender, middager, handleliste og gjøremål. Gratis og uten reklame.</p></div>
      <Link href="/login?tab=signup" className="knapp !bg-lys !text-blekk">Lag konto</Link>
    </div>
  );
}
