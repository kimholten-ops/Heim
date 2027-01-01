// Samler migrasjonene en ny database trenger, i én fil: supabase/ny-database.sql
// Kjør: node scripts/lag-ny-database.mjs
//
// Utelatt: 0013 (feiler på en tom database og er erstattet av 0014) og 0017-0025 (trening, mat, KI og Strava, som er ute av appen).
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const MAPPE = new URL("../supabase/migrations/", import.meta.url).pathname;
const UTELATT = (nr) => nr === 13 || (nr >= 17 && nr <= 25);
const filer = readdirSync(MAPPE).filter((f) => f.endsWith(".sql") && !UTELATT(Number(f.slice(0, 4)))).sort();

writeFileSync(new URL("../supabase/ny-database.sql", import.meta.url).pathname,
  "-- Hele databasen til Heim, for et nytt og tomt Supabase-prosjekt. Laget av scripts/lag-ny-database.mjs, ikke rediger for hånd.\n"
  + "-- Skal ikke kjøres mot en database som er i bruk.\nbegin;\n"
  + filer.map((f) => `\n-- ===== ${f} =====\n${readFileSync(MAPPE + f, "utf8").trim()}\n`).join("") + "\ncommit;\n");
console.log(`${filer.length} filer samlet`);
