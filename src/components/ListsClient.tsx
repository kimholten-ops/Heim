"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import ShoppingList from "@/components/ShoppingList";
import { Ark, Feil, Tomt, Topp, Valg } from "@/components/ui";

type Liste = { id: string; name: string };

export default function ListsClient({ initialLists }: { initialLists: Liste[] }) {
  const [supabase] = useState(() => createClient());
  const { household } = useHousehold();
  const [lister, setLister] = useState(initialLists);
  const [valgt, setValgt] = useState<string | null>(initialLists[0]?.id ?? null);
  const [ny, setNy] = useState(false);
  const [navn, setNavn] = useState("");
  const [feil, setFeil] = useState<string | null>(null);
  const aktiv = lister.find((l) => l.id === valgt);

  async function lag(n: string) {
    setFeil(null);
    const { data } = await supabase.from("lists").insert({ household_id: household.id, name: n, type: "shopping" }).select("id, name").single();
    if (!data) { setFeil("Lista ble ikke laget. Prøv igjen."); return; }
    setLister((alle) => [...alle, data]); setValgt(data.id); setNy(false); setNavn("");
  }
  async function slett(l: Liste) {
    if (!confirm(`Slette lista «${l.name}» og alt som står på den?`)) return;
    setFeil(null);
    await supabase.from("list_items").delete().eq("list_id", l.id);
    const { error } = await supabase.from("lists").delete().eq("id", l.id);
    if (error) { setFeil("Lista ble ikke slettet. Prøv igjen."); return; }
    const igjen = lister.filter((x) => x.id !== l.id);
    setLister(igjen); setValgt(igjen[0]?.id ?? null);
  }

  return (
    <div className="px-5">
      <Topp tittel={lister.length === 1 ? lister[0].name : "Handle"}>
        <button className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold" onClick={() => setNy(true)}><Plus size={20} strokeWidth={2.6} />Ny liste</button>
      </Topp>
      {lister.length > 1 && (
        <div className="scrollbar-none -mx-5 mb-4 flex gap-2 overflow-x-auto px-5">
          {lister.map((l) => <span key={l.id} className="flex-shrink-0"><Valg paa={l.id === valgt} onClick={() => setValgt(l.id)}>{l.name}</Valg></span>)}
        </div>
      )}
      {aktiv ? (
        <>
          <ShoppingList key={aktiv.id} listId={aktiv.id} />
          {feil && !ny && <Feil>{feil}</Feil>}
          {lister.length > 1 && <button className="mt-10 min-h-[44px] font-semibold text-hast" onClick={() => slett(aktiv)}>Slett lista «{aktiv.name}»</button>}
        </>
      ) : (
        <>
          <Tomt tegn="nett">Her kommer alt dere må huske å kjøpe. Alle i familien ser den samme lista.</Tomt>
          <button className="knapp mt-3 w-full" onClick={() => lag("Handleliste")}>Lag handleliste</button>
          {feil && <Feil>{feil}</Feil>}
        </>
      )}
      <Ark apent={ny} onLukk={() => setNy(false)} tittel="Ny liste">
        <form onSubmit={(e) => { e.preventDefault(); if (navn.trim()) lag(navn.trim()); }}>
          <input aria-label="Navn på lista" className="felt" autoFocus placeholder="Byggvarer, apotek, hytta" value={navn} onChange={(e) => setNavn(e.target.value)} />
          {feil && <Feil>{feil}</Feil>}
          <button className="knapp mt-3 w-full" disabled={!navn.trim()}>Lag lista</button>
        </form>
      </Ark>
    </div>
  );
}
