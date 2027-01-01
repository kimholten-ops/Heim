import type { Metadata } from "next";
import Tekstside, { Bolk } from "@/components/Tekstside";

export const metadata: Metadata = { title: "Vilkår" };

export default function TermsPage() {
  return (
    <Tekstside tittel="Vilkår" oppdatert="1. januar 2027">
      <Bolk title="Bruken"><p>Heim er gratis og under utvikling. Appen er for planlegging hjemme. Den skal ikke brukes til søppelpost, ulovlig innhold eller videresalg.</p></Bolk>
      <Bolk title="Det dere skriver, er deres"><p>Vi lagrer det bare for at appen skal virke. Dere kan be om å få det utlevert eller slettet når som helst.</p></Bolk>
      <Bolk title="Feil og nedetid"><p>Vi kan ikke love at appen alltid er oppe eller uten feil. Ha viktige avtaler, som timer på sykehus, et sted til.</p></Bolk>
      <Bolk title="Tegningene"><p>Tegnene i appen er laget med en bildegenerator (KI) og valgt ut og bearbeidet av oss.</p></Bolk>
      <Bolk title="Endringer"><p>Funksjoner kan endres eller fjernes. Gjelder det noe viktig, sier vi fra i god tid.</p></Bolk>
    </Tekstside>
  );
}
