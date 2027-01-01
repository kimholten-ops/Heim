# Heim

Felles kalender, middager, handleliste og gjøremål for en familie. Next.js 15, Supabase og Tailwind.

Heim er laget for å svare på tre spørsmål: hvem skal hvor, hva er til middag, og hva mangler vi.
Alt som ikke hjelper med det, hører hjemme i en annen app. Det er ingen KI-funksjoner her.

## Skjermene

| Adresse | Hva |
|---|---|
| `/app` | I dag: uka, ett felt for å legge til, avtaler, middag, gjøremål og handleliste |
| `/app/kalender` | Agenda som ruller dag for dag, og måned. Avtaler som gjentas, og flere avtaler på én gang fra en ukeplan |
| `/app/maaltider` | Ukas middager, oppskrifter og handleliste av dem |
| `/app/lister` | Handlelister som oppdateres hos alle samtidig |
| `/app/gjoremal` | Gjøremål med frist, og husarbeid som går på rundgang |
| `/app/familie` | Hvem som er med, invitasjoner og kalendere fra skole og lag |

## Prøv appen uten database

```bash
npm ci
npm run demo:data   # den oppdiktede familien Ugleberg, på port 54321
npm run demo        # i et annet vindu, åpne http://localhost:3000
```

Logg inn med hvilken som helst e-post og passord. Alt ligger i minnet og er borte når du stopper.
Det finnes ingen ekte opplysninger i `tests/`, og det skal det aldri gjøre.

```bash
npm test            # regler for datoer, gjentakelser, tegn, oppskrifter og kalenderfiler
npx tsc --noEmit
npm run build
```

## Tegnene

Hver avtale, hvert gjøremål og hver middag får et utskåret tegn, som på en primstav. Da kan også de som ikke
leser ennå, følge dagen. Tegnet velges av ord i tittelen, med vanlige regler i `src/lib/tegn.ts`.

Nye tegn: legg svart-hvite PNG-er i en mappe og kjør `python3 scripts/tegn/lag_svg.py <mappe>`. Da oppdateres
`public/tegn/` og `src/lib/tegn-filer.ts`. Legg så inn ordene som skal gi tegnet, og en linje i `tests/tegn.test.ts`.
Tegningene er laget med en bildegenerator (KI) og gjort om til enfargede SVG-er. Appikonene lages med `node scripts/gen-icons.mjs`.

## Utseende

- Tegnene står alltid mørke på lyst, aldri omvendt. Små tegn har egne filer med bredere snitt (`public/tegn/liten`). Fargene er champagne, gul, rosa og brun (#f7e6ca, #e8d59e, #d9bbb0, #ad9c8e) med mørk brun til tekst og tegn. Det som gjelder nå, har alltid en mørk kant i tillegg til fargen. Fargene står i `src/app/globals.css`.
- Primstaven hadde en sommerside fra 14. april og en vinterside fra 14. oktober. Det har Heim også: rosa og gul bytter plass (`src/lib/sesong.ts`).
- Hver i familien har sin farge og sin forbokstav (`src/lib/folk.ts`). Farge står aldri alene.
- Skrift: Familjen Grotesk. Rette hjørner, ingen skygger, ingen kort.

## Med ekte database

1. Lag et Supabase-prosjekt i EU og kjør `supabase/ny-database.sql` i SQL-vinduet. Den er laget av migrasjonene med
   `node scripts/lag-ny-database.mjs`, og `tests/database.test.ts` prøver den mot en tom Postgres.
2. Legg appens adresse med `/login` og `/nytt-passord` under «Redirect URLs» (Authentication → URL Configuration).
   Appen oppgir selv adressen i hver e-post, og Supabase godtar bare dem som står i lista.
3. Kopier `.env.local.example` til `.env.local` og fyll inn adressen og nøklene.
4. `npm run dev`

I Vercel setter koblingen mellom Supabase og Vercel nøklene selv. Legg ut på nytt når de er endret, for
adressen bygges inn i appen.

**Etter hver utlegging** skriver den samme koblingen over «Site URL» og legger `heim-*-kim-heim.vercel.app` i
«Redirect URLs». Ta bort de linjene igjen. Hvem som helst kan lage en side med et navn som passer, og da kunne en
lenke for nytt passord havnet hos dem.

Databasen som er i bruk, er opprettet med `ny-database.sql` 1. januar 2027. Kjør bare nye migrasjoner mot den, aldri hele fila.

Hver endring i databasen er en ny nummerert fil i `supabase/migrations/`. Radnivå-sikkerhet (RLS) gjør at hver
familie bare ser sitt eget.

## Ferske data

- Alle skjermer henter på nytt når noen i familien endrer noe, når appen åpnes igjen, og når nettet kommer tilbake
  (`src/lib/ferskt.ts`). Databasen skriver tidspunktet i `endringer`, én rad per familie, og appen lytter på den.
- Det som ikke lot seg hente, skal aldri vises som tomt. Bruk `IkkeHentet` i `src/components/ui.tsx`.
- Avtalen og hvem den gjelder, lagres i ett med `lagre_avtale`. Ingen valgt betyr hele familien.

## Faste avtaler

Serien er én rad i `events`. `src/lib/gjentakelse.ts` regner ut gangene i appen, i varslene og i telefonens kalender.
`slutter` er siste dag, og `unntak` er dagene som er avlyst eller endret, alltid som norsk dato. En endret gang er en egen
avtale med `serie_id` og `serie_dag`. Endre og avlys bare med `endre_gang`, `avlys_gang` og `angre_avlysning` i databasen,
så begge deler lagres samlet.

## Kalendere med lenke

Legges inn under Familien. Tidsplanen for varsler henter hver av dem på nytt omtrent hver sjette time
(`src/lib/calendar-import-sync.ts`). Avlyste avtaler blir ikke med, og det som er tatt ut av kalenderen, forsvinner her også.
Svikter lenken, blir avtalene stående, og feilen vises på kalenderen.

## På hjemskjermen, med varsler

Heim er en nettside som kan legges på hjemskjermen. iPhone viser varsler bare når den ligger der (iOS 16.4 eller nyere).
Android og PC viser dem også fra nettleseren.

- Databasen kaller `/api/varsler/send` hvert femte minutt. Det settes opp én gang med `supabase/tidsplan.sql`, etter at
  appen er lagt ut. Flytter appen, må adressen i fila byttes og fila kjøres på nytt.
- `src/lib/varsler.ts` regner ut hva som skal sendes: avtaler en halvtime før, og dagen i dag om morgenen. Alt regnes i
  norsk tid. Har avtalen et barn uten egen konto, får de voksne beskjed.
- Nøklene ligger i Supabase Vault og lages av seg selv første gang. Slettes de, må alle slå på varsler på nytt.
- Oppstartsbildene og varselikonet lages av `scripts/app/lag_bilder.py`.
- Hver telefon velger selv under Familien. Logger noen ut, slutter telefonen å få varsler.
