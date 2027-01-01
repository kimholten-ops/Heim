// Tjenestene Apple, Google, Mozilla og Microsoft bruker til å levere varsler. Tjeneren sender aldri noe til andre adresser,
// for adressen kommer fra nettleseren og kunne ellers vært brukt til å nå steder den ikke skal.
const TJENESTER = ["fcm.googleapis.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

export function gyldigEndepunkt(adresse: string): boolean {
  try {
    const u = new URL(adresse);
    return u.protocol === "https:" && !u.port && !u.username && TJENESTER.some((t) => u.hostname === t || u.hostname.endsWith(`.${t}`));
  } catch { return false; }
}
