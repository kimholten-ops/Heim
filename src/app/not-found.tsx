import Link from "next/link";
import { Tegn } from "@/components/tegn";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col items-start justify-center px-5">
      <Tegn navn="hus" size={130} />
      <h1 className="mt-5 text-[34px] font-bold leading-none tracking-[-0.02em]">Her bor det ingen</h1>
      <p className="mt-3 text-[17px]">Siden finnes ikke, eller den er flyttet.</p>
      <Link href="/app" className="knapp mt-5">Gå til I dag</Link>
    </main>
  );
}
