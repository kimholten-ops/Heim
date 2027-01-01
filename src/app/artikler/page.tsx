import type { Metadata } from "next";
import Link from "next/link";
import Ramme from "@/components/Ramme";
import { articles } from "@/content/articles";

export const metadata: Metadata = {
  title: "Artikler om familieplanlegging",
  description: "Nøkterne guider om familiekalendere, delte handlelister og planlegging for norske familier.",
};

export default function ArtiklerPage() {
  return (
    <Ramme>
      <main className="mx-auto max-w-[680px] px-5 pt-8">
        <h1 className="text-[40px] font-bold leading-[1.02] tracking-[-0.02em]">Artikler</h1>
        {[...articles].sort((a, b) => b.date.localeCompare(a.date)).map((a) => (
          <Link key={a.slug} href={`/artikler/${a.slug}`} className="mt-5 block border-t-2 border-strek pt-4">
            <h2 className="text-[22px] font-bold leading-snug underline decoration-2 underline-offset-4">{a.title}</h2>
            <p className="mt-1.5 text-[17px]">{a.description}</p>
          </Link>
        ))}
      </main>
    </Ramme>
  );
}
