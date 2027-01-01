"use client";

import { useEffect, useRef } from "react";
import { Check, X } from "lucide-react";
import { Tegn } from "@/components/tegn";
import { fornavn } from "@/lib/folk";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string; color: string };

/** Overskrift på en side, med plass til knapper til høyre. */
export function Topp({ tittel, under, children }: { tittel: string; under?: string; children?: React.ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 pt-5 pb-4">
      <div className="min-w-0">
        <h1 className="text-[34px] font-bold leading-[1] tracking-[-0.02em]">{tittel}</h1>
        {under && <p className="mt-1.5 text-blekk-2">{under}</p>}
      </div>
      {children && <div className="flex flex-shrink-0 items-center gap-1">{children}</div>}
    </header>
  );
}

export function Del({ tittel, hoyre, children, className }: { tittel: string; hoyre?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("mt-8", className)}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="text-[21px] font-bold leading-tight tracking-[-0.01em]">{tittel}</h2>
        {hoyre}
      </div>
      {children}
    </section>
  );
}

/** Tom liste: et tegn, hva det betyr, og hva man kan gjøre. */
export function Tomt({ tegn, children }: { tegn: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 py-3 text-blekk-2">
      <Tegn navn={tegn} size={64} className="text-blekk" />
      <div>{children}</div>
    </div>
  );
}

/** Når noe ikke lot seg hente. Skal stå i stedet for «Ingen avtaler», for det vet vi ikke. */
export function IkkeHentet({ hva, igjen }: { hva: string; igjen: () => void }) {
  return (
    <div role="alert" className="text-left text-blekk">
      <p>Fikk ikke hentet {hva}. Sjekk at telefonen har nett.</p>
      <button type="button" onClick={igjen} className="min-h-[44px] font-semibold underline underline-offset-4">Prøv igjen</button>
    </div>
  );
}

/** Forbokstaven til en person, som et stempel. */
export function Stempel({ person, size = 26 }: { person: Person; size?: number }) {
  return (
    <span title={person.name} aria-label={person.name} role="img"
      className="inline-flex flex-shrink-0 items-center justify-center rounded-kant font-bold text-white"
      style={{ width: size, height: size, background: person.color, fontSize: size * 0.56 }}>
      {person.name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}
export function Stempler({ folk, maks = 4 }: { folk: Person[]; maks?: number }) {
  if (!folk.length) return null;
  return <span className="flex flex-shrink-0 gap-1">{folk.slice(0, maks).map((p) => <Stempel key={p.id} person={p} />)}</span>;
}

export function Valg({ paa, onClick, children, farge, type = "button" }: {
  paa: boolean; onClick: () => void; children: React.ReactNode; farge?: string; type?: "button" | "submit";
}) {
  return (
    <button type={type} aria-pressed={paa} onClick={onClick}
      className={cn("inline-flex min-h-[44px] items-center gap-2 rounded-kant px-3.5 font-semibold", paa ? "text-white" : "bg-felt text-blekk")}
      style={paa ? { background: farge ?? "var(--blekk)" } : undefined}>
      {children}
    </button>
  );
}

/** Velg én eller flere i familien. */
export function FolkValg({ folk, valgt, onEndre, flere = true }: {
  folk: Person[]; valgt: string[]; onEndre: (ids: string[]) => void; flere?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {folk.map((p) => {
        const paa = valgt.includes(p.id);
        return (
          <Valg key={p.id} paa={paa} farge={p.color}
            onClick={() => onEndre(paa ? valgt.filter((x) => x !== p.id) : flere ? [...valgt, p.id] : [p.id])}>
            {!paa && <Stempel person={p} size={22} />}{fornavn(p.name)}
          </Valg>
        );
      })}
    </div>
  );
}

/** Se bare én i familien. Én linje, så den ikke skyver innholdet nedover. */
export function FolkFilter({ folk, valgt, onEndre }: { folk: Person[]; valgt: string[]; onEndre: (ids: string[]) => void }) {
  if (folk.length < 2) return null;
  const Knapp = ({ paa, farge, onClick, children }: { paa: boolean; farge: string; onClick: () => void; children: React.ReactNode }) => (
    <button type="button" aria-pressed={paa} onClick={onClick}
      className={cn("min-h-[44px] min-w-fit flex-1 whitespace-nowrap border-b-[5px] px-1.5 pt-1 text-[16px] font-semibold", paa ? "text-white" : "text-blekk")}
      style={{ borderColor: farge, background: paa ? farge : undefined }}>{children}</button>
  );
  return (
    <div role="group" aria-label="Vis bare for" className="flex gap-1.5 overflow-x-auto">
      <Knapp paa={!valgt.length} farge="var(--blekk)" onClick={() => onEndre([])}>Alle</Knapp>
      {folk.map((p) => <Knapp key={p.id} paa={valgt.includes(p.id)} farge={p.color} onClick={() => onEndre(valgt.includes(p.id) ? [] : [p.id])}>{fornavn(p.name)}</Knapp>)}
    </div>
  );
}

/** Stor avkryssing. Haken trykkes ned som et stempel. */
export function Hake({ paa, onClick, navn }: { paa: boolean; onClick: () => void; navn: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={paa} aria-label={navn} onClick={onClick}
      className="-m-2 flex flex-shrink-0 items-center justify-center p-2">
      <span className={cn("flex h-[30px] w-[30px] items-center justify-center rounded-kant border-[2.5px] border-blekk", paa && "bg-blekk")}>
        {paa && <Check size={20} strokeWidth={3.5} className="trykk text-ark" />}
      </span>
    </button>
  );
}

export function IkonKnapp({ navn, onClick, children, prikk }: { navn: string; onClick?: () => void; children: React.ReactNode; prikk?: boolean }) {
  return (
    <button type="button" aria-label={navn} title={navn} onClick={onClick} className="relative flex h-11 w-11 items-center justify-center rounded-kant">
      {children}
      {prikk && <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-hast" />}
    </button>
  );
}

/** Ark som kommer opp nedenfra. Lukkes med krysset, utenfor arket eller Esc. */
export function Ark({ apent, onLukk, tittel, children }: { apent: boolean; onLukk: () => void; tittel: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const lukk = useRef(onLukk);
  lukk.current = onLukk;
  useEffect(() => {
    if (!apent) return;
    const foer = document.activeElement as HTMLElement | null;
    const tast = (e: KeyboardEvent) => { if (e.key === "Escape") lukk.current(); };
    document.addEventListener("keydown", tast);
    document.body.style.overflow = "hidden";
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
    return () => { document.removeEventListener("keydown", tast); document.body.style.overflow = ""; foer?.focus?.(); };
  }, [apent]);
  if (!apent) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" style={{ background: "color-mix(in srgb, var(--blekk) 55%, transparent)" }} onClick={onLukk}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={tittel} tabIndex={-1} onClick={(e) => e.stopPropagation()}
        className="ark-opp max-h-[92dvh] w-full max-w-[460px] overflow-y-auto bg-ark px-5 pb-10 pt-4 outline-none">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[24px] font-bold leading-tight tracking-[-0.01em]">{tittel}</h2>
          <IkonKnapp navn="Lukk" onClick={onLukk}><X size={24} strokeWidth={2.4} /></IkonKnapp>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Et skrivefelt som er så høyt som teksten, så man ser alt uten å rulle inne i feltet. */
export function VoksendeFelt({ verdi, onEndre, rader, placeholder }: { verdi: string; onEndre: (v: string) => void; rader: number; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto"; el.style.height = `${el.scrollHeight + 4}px`;
  }, [verdi]);
  return <textarea ref={ref} rows={rader} className="felt resize-none overflow-hidden leading-relaxed" placeholder={placeholder} value={verdi} onChange={(e) => onEndre(e.target.value)} />;
}

export function Merke({ children }: { children: React.ReactNode }) {
  return <p className="mb-1.5 font-semibold">{children}</p>;
}
export function Feil({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="mt-2 font-semibold text-hast">{children}</p>;
}
export function Laster() {
  return <div aria-hidden className="space-y-3 py-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-kant bg-felt" style={{ opacity: 1 - i * 0.3 }} />)}</div>;
}
