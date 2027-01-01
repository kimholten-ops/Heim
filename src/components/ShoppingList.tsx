"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Feil, Hake, IkkeHentet, Laster, Tomt } from "@/components/ui";
import { delVarer } from "@/lib/varer";

type Vare = { id: string; list_id: string; text: string; done: boolean; created_at: string };

export default function ShoppingList({ listId }: { listId: string }) {
  const [supabase] = useState(() => createClient());
  const [varer, setVarer] = useState<Vare[]>([]);
  const [tekst, setTekst] = useState("");
  const [laster, setLaster] = useState(true);
  const [feil, setFeil] = useState<string | null>(null);
  const [ikkeHentet, setIkkeHentet] = useState(false);
  const felt = useRef<HTMLInputElement>(null);

  const hent = useCallback(async () => {
    const { data, error } = await supabase.from("list_items").select("id, list_id, text, done, created_at").eq("list_id", listId).order("created_at");
    setIkkeHentet(Boolean(error));
    if (!error) { setVarer(data as Vare[]); setLaster(false); }
  }, [supabase, listId]);

  useEffect(() => {
    hent();
    // Telefonen kobler fra når den ligger i lomma. Det som skjedde imens, hentes når lista åpnes igjen.
    const synlig = () => { if (document.visibilityState === "visible") hent(); };
    document.addEventListener("visibilitychange", synlig); window.addEventListener("online", hent);
    const kanal = supabase.channel("list-items-" + listId)
      .on("postgres_changes", { event: "*", schema: "public", table: "list_items", filter: `list_id=eq.${listId}` }, (p) => {
        setVarer((alle) => {
          if (p.eventType === "INSERT") { const n = p.new as Vare; return alle.some((v) => v.id === n.id) ? alle : [...alle, n]; }
          if (p.eventType === "UPDATE") { const n = p.new as Vare; return alle.map((v) => (v.id === n.id ? n : v)); }
          if (p.eventType === "DELETE") { const o = p.old as { id: string }; return alle.filter((v) => v.id !== o.id); }
          return alle;
        });
      }).subscribe();
    return () => { supabase.removeChannel(kanal); document.removeEventListener("visibilitychange", synlig); window.removeEventListener("online", hent); };
  }, [supabase, listId, hent]);

  async function leggTil(e: React.FormEvent) {
    e.preventDefault();
    const nye = delVarer(tekst).map((text, i) => ({ id: crypto.randomUUID(), list_id: listId, text, done: false, created_at: new Date(Date.now() + i).toISOString() }));
    if (!nye.length) return;
    setTekst(""); setFeil(null); felt.current?.focus();
    setVarer((alle) => [...alle, ...nye]);
    const { error } = await supabase.from("list_items").insert(nye.map(({ id, list_id, text }) => ({ id, list_id, text })));
    if (error) { setVarer((alle) => alle.filter((v) => !nye.some((n) => n.id === v.id))); setTekst(tekst); setFeil("Varen ble ikke lagret. Sjekk nettet og prøv igjen."); }
  }
  async function kryss(v: Vare) {
    setFeil(null);
    setVarer((alle) => alle.map((x) => (x.id === v.id ? { ...x, done: !v.done } : x)));
    const { error } = await supabase.from("list_items").update({ done: !v.done, updated_at: new Date().toISOString() }).eq("id", v.id);
    if (error) { setVarer((alle) => alle.map((x) => (x.id === v.id ? { ...x, done: v.done } : x))); setFeil("Endringen ble ikke lagret. Prøv igjen."); }
  }
  async function fjern(ider: string[]) {
    const foer = varer;
    setVarer((alle) => alle.filter((v) => !ider.includes(v.id))); setFeil(null);
    const { error } = await supabase.from("list_items").delete().in("id", ider);
    if (error) { setVarer(foer); setFeil("Det ble ikke slettet. Prøv igjen."); }
  }

  const igjen = varer.filter((v) => !v.done), ferdig = varer.filter((v) => v.done);
  const Rad = ({ v }: { v: Vare }) => (
    <li className="flex items-center gap-3 border-b-2 border-strek">
      <div className="py-2"><Hake paa={v.done} onClick={() => kryss(v)} navn={v.text} /></div>
      {/* hele raden krysser av, så det går med én tommel i butikken */}
      <button type="button" tabIndex={-1} aria-hidden onClick={() => kryss(v)} className={v.done ? "min-h-[54px] flex-1 text-left text-[18px] text-blekk-2 line-through" : "min-h-[54px] flex-1 text-left text-[19px] font-semibold"}>{v.text}</button>
      <button type="button" aria-label={`Fjern ${v.text}`} onClick={() => fjern([v.id])} className="flex h-11 w-9 items-center justify-center text-blekk-2"><X size={19} /></button>
    </li>
  );

  return (
    <div>
      <form onSubmit={leggTil} className="flex gap-2">
        <input ref={felt} aria-label="Ny vare" className="felt text-[18px]" placeholder="Melk, brød og egg" autoComplete="off" enterKeyHint="done" value={tekst} onChange={(e) => setTekst(e.target.value)} />
        <button className="knapp !px-3.5" aria-label="Legg til"><Plus size={24} strokeWidth={2.8} /></button>
      </form>
      {feil && <Feil>{feil}</Feil>}
      {ikkeHentet && <div className="mt-4"><IkkeHentet hva="varene" igjen={hent} /></div>}
      {laster ? !ikkeHentet && <div className="mt-4"><Laster /></div> : !varer.length ? <div className="mt-4"><Tomt tegn="nett">Lista er tom. Skriv flere varer på én gang med komma mellom.</Tomt></div> : (
        <>
          <ul className="mt-3">{igjen.map((v) => <Rad key={v.id} v={v} />)}</ul>
          {!igjen.length && <Tomt tegn="nett">Alt er i kurven.</Tomt>}
          {ferdig.length > 0 && (
            <>
              <div className="mt-7 flex items-center justify-between">
                <h2 className="font-bold">I kurven</h2>
                <button type="button" className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => fjern(ferdig.map((v) => v.id))}>Tøm kurven</button>
              </div>
              <ul>{ferdig.map((v) => <Rad key={v.id} v={v} />)}</ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
