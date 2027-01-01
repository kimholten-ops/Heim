import Ramme from "@/components/Ramme";

export function Bolk({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-[22px] font-bold">{title}</h2>
      <div className="mt-2 space-y-2 text-[17px] leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">{children}</div>
    </section>
  );
}
export default function Tekstside({ tittel, oppdatert, children }: { tittel: string; oppdatert: string; children: React.ReactNode }) {
  return (
    <Ramme>
      <main className="mx-auto max-w-[680px] px-5 pt-8">
        <h1 className="text-[36px] font-bold leading-[1.05] tracking-[-0.02em]">{tittel}</h1>
        <p className="mt-2 text-blekk-2">Sist oppdatert {oppdatert}</p>
        {children}
      </main>
    </Ramme>
  );
}
