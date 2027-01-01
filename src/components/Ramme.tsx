import Link from "next/link";
import { Logo } from "@/components/tegn";

/** Topp og bunn på sidene man ser uten å være logget inn. */
export default function Ramme({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-[1040px] items-center justify-between px-5 py-4">
        <Link href="/" aria-label="Heim, til forsiden"><Logo /></Link>
        <Link href="/login" className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4">Logg inn</Link>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="mt-20 bg-blekk text-ark">
        <div className="mx-auto flex max-w-[1040px] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-7">
          <Logo size={24} />
          <nav className="flex flex-wrap gap-x-6 font-semibold">
            <Link className="inline-flex min-h-[44px] items-center" href="/artikler">Artikler</Link>
            <Link className="inline-flex min-h-[44px] items-center" href="/privacy">Personvern</Link>
            <Link className="inline-flex min-h-[44px] items-center" href="/terms">Vilkår</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
