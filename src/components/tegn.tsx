import { finnes, tegnFor, type Slags } from "@/lib/tegn";
import { cn } from "@/lib/utils";

/** Et utskåret tegn i trykkfargen. Pynt for den som leser, hovedsaken for den som ikke gjør det. */
export function Tegn({ navn, size = 48, className }: { navn: string; size?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("tegn", className)}
      style={{ width: size, height: size, "--tegn": `url(/tegn/${finnes(navn) ? navn : "rose"}.svg)` } as React.CSSProperties} />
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
