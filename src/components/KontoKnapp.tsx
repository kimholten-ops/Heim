import Link from "next/link";
import { HAR_DATABASE } from "@/lib/oppsett";

/** «Lag konto», eller en ærlig beskjed når innloggingen ikke er satt opp. */
export default function KontoKnapp({ tekst = "Lag konto gratis", stor }: { tekst?: string; stor?: boolean }) {
  if (!HAR_DATABASE) return <p className={stor ? "mt-6 text-[18px] font-semibold" : "font-semibold"}>Innloggingen er ikke åpnet ennå.</p>;
  return <Link href="/login?tab=signup" className={stor ? "knapp mt-6 !px-7 text-[18px]" : "knapp"}>{tekst}</Link>;
}
