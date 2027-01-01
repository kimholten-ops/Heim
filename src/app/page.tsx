import Link from "next/link";
import Ramme from "@/components/Ramme";
import ForsideStav from "@/components/ForsideStav";
import { Tegn } from "@/components/tegn";

export default function Forside() {
  return (
    <Ramme>
      <main>
        <section className="mx-auto max-w-[1040px] px-5 pb-8 pt-8 sm:pt-14">
          <h1 className="max-w-[15ch] text-[44px] font-bold leading-[0.98] tracking-[-0.03em] sm:text-[72px]">Hvem skal hvor, og hva er til middag?</h1>
          <p className="mt-5 max-w-[46ch] text-[19px] leading-snug sm:text-[21px]">Heim samler avtaler, middager, handleliste og gjøremål for hele familien. Alle ser det samme, med en gang.</p>
          <Link href="/login?tab=signup" className="knapp mt-7 !px-7 text-[18px]">Lag konto gratis</Link>
        </section>

        <ForsideStav />

        <section className="mx-auto grid max-w-[1040px] items-center gap-6 px-5 pt-16 sm:grid-cols-[1fr_auto]">
          <div>
            <h2 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] sm:text-[42px]">Et tegn for alt som skjer</h2>
            <p className="mt-3 max-w-[52ch] text-[18px] leading-relaxed">Før hadde husene en primstav, en kalender av tre med utskårne tegn for viktige dager. Heim bruker den samme ideen. Skriv «tannlege», og dagen får en tann. Da skjønner også de som ikke kan lese ennå, hva de skal.</p>
          </div>
          <div className="flex justify-between gap-3 sm:gap-5"><Tegn navn="tann" size={80} /><Tegn navn="ball" size={80} /><Tegn navn="kake" size={80} /></div>
        </section>

        <section className="mt-16 bg-blekk text-ark">
          <div className="mx-auto flex max-w-[1040px] flex-wrap items-center gap-x-12 gap-y-4 px-5 py-10">
            <Tegn navn="gryte" size={200} />
            <div className="min-w-[260px] flex-1">
              <h2 className="text-[32px] font-bold leading-[1.05] tracking-[-0.02em] sm:text-[42px]">Fra ukas middager til handleliste</h2>
              <p className="mt-3 max-w-[48ch] text-[18px] leading-relaxed">Velg rettene, ta bort det dere har hjemme, og resten står på lista. Kryss av i butikken, så ser de hjemme det samtidig.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-[1040px] gap-x-12 gap-y-10 px-5 pt-16 sm:grid-cols-2">
          <div><Tegn navn="boker" size={76} /><h3 className="mt-3 text-[24px] font-bold">Lim inn ukeplanen fra skolen</h3><p className="mt-1.5 text-[17px] leading-relaxed">Dager og klokkeslett blir til avtaler som du ser over før de lagres.</p></div>
          <div><Tegn navn="soppel" size={76} /><h3 className="mt-3 text-[24px] font-bold">Husarbeid på rundgang</h3><p className="mt-1.5 text-[17px] leading-relaxed">Søppel og oppvask går videre til neste i familien av seg selv.</p></div>
        </section>

        <section className="mx-auto max-w-[1040px] px-5 pt-16">
          <h2 className="text-[28px] font-bold tracking-[-0.02em]">Det Heim ikke har</h2>
          <p className="mt-2 max-w-[56ch] text-[18px] leading-relaxed">Ingen reklame. Ingen poeng eller streaker. Ingen kunstig intelligens som leser det dere skriver. Appen er gratis.</p>
          <Link href="/login?tab=signup" className="knapp mt-6 !px-7 text-[18px]">Lag konto gratis</Link>
        </section>
      </main>
    </Ramme>
  );
}
