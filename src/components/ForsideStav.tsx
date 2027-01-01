"use client";

import { useState } from "react";
import { TegnFor } from "@/components/tegn";

// Uka til en oppdiktet familie
const UKE: { dag: string; navn: string; ting: [string, string, "avtale" | "middag"][] }[] = [
  { dag: "Mandag", navn: "ma", ting: [["08:45", "Svømming med klassen", "avtale"], ["17:00", "Pannekaker", "middag"]] },
  { dag: "Tirsdag", navn: "ti", ting: [["09:00", "Tannlege", "avtale"], ["17:00", "Fisk i form", "middag"]] },
  { dag: "Onsdag", navn: "on", ting: [["17:30", "Fotballkamp", "avtale"], ["19:00", "Tacolefse", "middag"]] },
  { dag: "Torsdag", navn: "to", ting: [["18:00", "Foreldremøte på skolen", "avtale"], ["16:30", "Suppe", "middag"]] },
  { dag: "Fredag", navn: "fr", ting: [["16:00", "Bursdag hos Ella", "avtale"], ["18:00", "Pizza", "middag"]] },
  { dag: "Lørdag", navn: "lø", ting: [["11:00", "Skitur", "avtale"], ["17:00", "Gryterett", "middag"]] },
  { dag: "Søndag", navn: "sø", ting: [["13:00", "Kaffe hos mormor", "avtale"], ["17:00", "Kylling", "middag"]] },
];

export default function ForsideStav() {
  const [valgt, setValgt] = useState(1);
  const d = UKE[valgt];
  return (
    <section aria-label="Slik ser en uke ut i Heim">
      <div className="bg-blekk text-ark">
        <div className="mx-auto grid max-w-[1040px] grid-cols-7">
          {UKE.map((u, i) => (
            <button key={u.dag} type="button" aria-pressed={i === valgt} aria-label={u.dag} onClick={() => setValgt(i)}
              className={i === valgt ? "relative flex flex-col items-center bg-lys pb-6 pt-4 text-blekk" : "relative flex flex-col items-center pb-6 pt-4"}>
              <span className="text-[16px] font-semibold sm:text-[20px]">{u.navn}</span>
              <TegnFor tekst={u.ting[0][1]} size={96} className="mt-3 !h-[10vw] !max-h-[96px] !w-[10vw] !max-w-[96px]" />
              <span aria-hidden className="absolute -bottom-px left-1/2 h-[13px] w-[24px] -translate-x-1/2 bg-papir" style={{ clipPath: "polygon(50% 0, 100% 100%, 0 100%)" }} />
            </button>
          ))}
        </div>
      </div>
      <div className="mx-auto max-w-[1040px] px-5 pt-5" aria-live="polite">
        <h2 className="text-[24px] font-bold">{d.dag}</h2>
        {d.ting.map(([kl, hva, slags]) => (
          <p key={hva} className="mt-2 flex items-center gap-4 text-[19px]"><span className="w-[52px] font-bold tabular-nums">{kl}</span><TegnFor tekst={hva} slags={slags} size={46} /><span className="font-semibold">{hva}</span></p>
        ))}
      </div>
    </section>
  );
}
