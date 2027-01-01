// Uten database kan ingen logge inn. Da vises forsiden likevel, og den sier fra.
export const HAR_DATABASE = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

// Settes til true når appen er klar for andre enn de som prøver den. Til da holdes den utenfor søkemotorene.
export const KLAR_FOR_ALLE = false;

/** Adressen appen ligger på. Brukes bare på tjeneren. Vercel setter VERCEL_PROJECT_PRODUCTION_URL selv. */
export const ADRESSE = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";
