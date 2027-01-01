import type { Metadata } from "next";
import Tekstside, { Bolk } from "@/components/Tekstside";

export const metadata: Metadata = { title: "Personvern" };

export default function PrivacyPage() {
  return (
    <Tekstside tittel="Personvern" oppdatert="1. januar 2027">
      <Bolk title="Dette lagrer vi">
        <ul>
          <li>Konto: navn, e-postadresse og passord. Passordet lagres kryptert.</li>
          <li>Det familien skriver inn: avtaler, gjøremål, handlelister, middager, oppskrifter og navn på medlemmene.</li>
          <li>Lenker til kalendere dere henter inn, og hendelsene i dem.</li>
          <li>Om du slår på varsler: adressen telefonen din gir oss for å sende dem, og hva du vil ha beskjed om. Sendte varsler slettes etter 30 dager.</li>
          <li>Tekniske logger hos dem som drifter tjenesten, med blant annet IP-adresse.</li>
        </ul>
      </Bolk>
      <Bolk title="Hvem ser det?">
        <p>Bare de som er med i husholdningen deres. Gjester ser kalenderen og middagene, men ikke handlelister og gjøremål.</p>
        <p>Den som har lenken til kalenderabonnementet, kan lese avtalene deres. Lenken kan trekkes tilbake under Familien.</p>
      </Bolk>
      <Bolk title="Hvor ligger det?">
        <p>Databasen ligger hos Supabase i Frankfurt. Nettsiden kjører hos Vercel. Vi selger ikke opplysninger, viser ikke reklame og sender ikke det dere skriver til noen KI-tjeneste.</p>
        <p>Varsler går gjennom Apple, Google eller den som har laget nettleseren din. Innholdet er kryptert, så bare telefonen din kan lese det. På låst skjerm vises det slik telefonen er innstilt.</p>
      </Bolk>
      <Bolk title="Barn">
        <p>Barn legges til av en voksen og trenger ikke egen konto. Skriv gjerne bare fornavnet.</p>
      </Bolk>
      <Bolk title="Informasjonskapsler">
        <p>Vi bruker bare den som holder deg innlogget.</p>
      </Bolk>
      <Bolk title="Se, rette eller slette">
        <p>Dere kan rette og slette det dere har skrevet i appen. Dere har også rett til å få det utlevert og til å få slettet hele kontoen.</p>
      </Bolk>
    </Tekstside>
  );
}
