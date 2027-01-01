import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/supabase";

/**
 * Klient for lenker i e-post. Den vanlige klienten lager lenker som bare virker i nettleseren som ba om dem,
 * og på telefonen åpnes e-posten ofte et annet sted enn appen. Denne husker ingenting og rører ikke innloggingen.
 */
export const lenkeklient = () => createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { flowType: "implicit", persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "heim-epostlenke" } },
);

/** Det Supabase legger bak # når noen åpner lenken for nytt passord. Null når lenken mangler, er brukt eller er for gammel. */
export function lesLenke(hash: string): { access_token: string; refresh_token: string } | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const access_token = p.get("access_token"), refresh_token = p.get("refresh_token");
  return p.get("type") === "recovery" && access_token && refresh_token ? { access_token, refresh_token } : null;
}

const PAA_NORSK: [RegExp, string][] = [
  [/invalid login credentials/i, "E-posten eller passordet stemmer ikke."],
  [/email not confirmed/i, "Bekreft e-posten din først. Lenken ligger i innboksen."],
  [/already registered/i, "Det finnes alt en konto med denne e-posten. Logg inn i stedet."],
  [/only request this after/i, "Vent et minutt og prøv igjen."],
  [/rate limit|too many/i, "For mange forsøk. Vent en time og prøv igjen."],
  [/not authorized/i, "Heim kan ikke sende e-post til denne adressen ennå."],
  [/valid email|invalid email|validate email/i, "Sjekk at e-posten er skrevet riktig."],
  [/different from the old/i, "Dette er passordet du har fra før. Velg et nytt, eller logg inn med det."],
  [/password should|weak/i, "Passordet er for enkelt. Velg et lengre."],
  [/session|jwt|expired/i, "Lenken er for gammel. Be om en ny."],
];
export const paaNorsk = (melding: string) => PAA_NORSK.find(([re]) => re.test(melding))?.[1] ?? "Det gikk ikke. Prøv igjen om litt.";
