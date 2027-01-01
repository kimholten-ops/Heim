import { finnes, tegnFor, type Slags } from "@/lib/tegn";
import { cn } from "@/lib/utils";

const KODETEGNET = ["rose", "stav"]; // tegnet i kode, like tydelige i alle størrelser

/** Et utskåret tegn i trykkfargen. Pynt for den som leser, hovedsaken for den som ikke gjør det.
    Små tegn har egne filer med bredere snitt. Tegn skal alltid stå mørke på lyst, aldri omvendt. */
export function Tegn({ navn, size = 48, className }: { navn: string; size?: number; className?: string }) {
  const fil = finnes(navn) ? navn : "rose";
  const mappe = size <= 90 && !KODETEGNET.includes(fil) ? "/tegn/liten" : "/tegn";
  return (
    <span aria-hidden className={cn("tegn", className)}
      style={{ width: size, height: size, "--tegn": `url(${mappe}/${fil}.svg)` } as React.CSSProperties} />
  );
}

export function TegnFor({ tekst, slags, ...resten }: { tekst: string; slags?: Slags; size?: number; className?: string }) {
  return <Tegn navn={tegnFor(tekst, slags)} {...resten} />;
}

export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 font-bold" style={{ fontSize: size, lineHeight: 1 }}>
      <Tegn navn="rose" size={size * 1.05} /> Heim
    </span>
  );
}
