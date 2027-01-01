// Chrome på Android tilbyr å legge appen på hjemskjermen. Tilbudet kommer før React er i gang, så det fanges i src/app/layout.tsx.
type Tilbud = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
declare global { interface Window { __heimTilbud?: Tilbud } }

export const TILBUD_KOM = "heim-tilbud";
export const FANG_TILBUD = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__heimTilbud=e;dispatchEvent(new Event("${TILBUD_KOM}"))});`;

export async function installer(): Promise<boolean> {
  const tilbud = window.__heimTilbud;
  if (!tilbud) return false;
  await tilbud.prompt();
  const ja = (await tilbud.userChoice).outcome === "accepted";
  window.__heimTilbud = undefined;   // Chrome lar et tilbud brukes bare én gang
  return ja;
}
