"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Repeat, SkipForward, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, Del, Feil, FolkFilter, FolkValg, Hake, IkkeHentet, IkonKnapp, Laster, Merke, Stempel, Stempler, Tomt, Topp, Valg } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import { checkRotations, skipRotationRound, type TodoRotation } from "@/lib/rotations";
import { dagsnavn, fraIso, isoDag, plussDager } from "@/lib/dato";
import { forsteListe } from "@/lib/hendelser";
import { grupper } from "@/lib/gjoremal";
import { fornavn } from "@/lib/folk";
import { useFerskt } from "@/lib/ferskt";

type Gjoremal = { id: string; title: string; due_date: string | null; assigned_to: string | null; completed: boolean; rotation_id: string | null; created_at: string };

export default function GjoremalClient() {
  const [supabase] = useState(() => createClient());
  const { household, members } = useHousehold();
  const [alle, setAlle] = useState<Gjoremal[]>([]);
  const [runder, setRunder] = useState<TodoRotation[]>([]);
  const [laster, setLaster] = useState(true);
  const [hvem, setHvem] = useState<string[]>([]);
  const [ikkeHentet, setIkkeHentet] = useState(false);
  const [visFerdig, setVisFerdig] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);

  const [apent, setApent] = useState(false);
  const [tittel, setTittel] = useState("");
  const [frist, setFrist] = useState("");
  const [folk, setFolk] = useState<string[]>([]);
  const [rundgang, setRundgang] = useState<"nei" | "daily" | "weekly">("nei");
  const [lagrer, setLagrer] = useState(false);
  const [skjemaFeil, setSkjemaFeil] = useState<string | null>(null);

  const idag = isoDag(new Date()), imorgen = isoDag(plussDager(new Date(), 1));

  const hent = useCallback(async () => {
    const siden = plussDager(new Date(), -14).toISOString();
    const felt = "id,title,due_date,assigned_to,completed,rotation_id,created_at";
    const [apne, ferdige, r] = await Promise.all([
      supabase.from("todos").select(felt).eq("household_id", household.id).eq("completed", false).order("created_at"),
      supabase.from("todos").select(felt).eq("household_id", household.id).eq("completed", true).gte("completed_at", siden).order("completed_at", { ascending: false }).limit(30),
      supabase.from("todo_rotations").select("*").eq("household_id", household.id).eq("active", true).order("created_at"),
    ]);
    if (apne.error || ferdige.error || r.error) { setIkkeHentet(true); return; }
    setIkkeHentet(false);
    setAlle([...apne.data, ...ferdige.data] as Gjoremal[]);
    setRunder(r.data as TodoRotation[]);
    setLaster(false);
  }, [supabase, household.id]);
  useEffect(() => { (async () => { await checkRotations(supabase, household.id); await hent(); })(); }, [hent, supabase, household.id]);
  useFerskt(hent);

  const min = (t: Gjoremal) => !hvem.length || !t.assigned_to || hvem.includes(t.assigned_to);
  const apne = alle.filter((t) => !t.completed && min(t)), ferdige = alle.filter((t) => t.completed && min(t));

  async function kryss(t: Gjoremal) {
    const completed = !t.completed;
    setFeil(null);
    setAlle((a) => a.map((x) => (x.id === t.id ? { ...x, completed } : x)));
    const { error } = await supabase.from("todos").update({ completed, completed_at: completed ? new Date().toISOString() : null }).eq("id", t.id);
    if (error) { setAlle((a) => a.map((x) => (x.id === t.id ? { ...x, completed: t.completed } : x))); setFeil("Endringen ble ikke lagret. Prøv igjen."); }
  }
  async function slett(t: Gjoremal) {
    if (!confirm(`Slette «${t.title}»?`)) return;
    setFeil(null);
    const { error } = await supabase.from("todos").delete().eq("id", t.id);
    if (error) { setFeil("Gjøremålet ble ikke slettet. Prøv igjen."); return; }
    setAlle((a) => a.filter((x) => x.id !== t.id));
  }

  async function lagre(e: React.FormEvent) {
    e.preventDefault();
    setLagrer(true); setSkjemaFeil(null);
    const liste = await forsteListe(supabase, household.id, "gjoremal");
    let ok = !!liste;
    if (liste && rundgang !== "nei") {
      const { error } = await supabase.from("todo_rotations").insert({
        household_id: household.id, todo_list_id: liste, title: tittel.trim(), member_order: folk, frequency: rundgang, next_due: frist || idag,
      });
      ok = !error;
      if (ok) await checkRotations(supabase, household.id);
    } else if (liste) {
      // Flere valgt betyr at alle skal gjøre det: ett gjøremål på hver.
      const { error } = await supabase.from("todos").insert((folk.length ? folk : [null]).map((assigned_to) => (
        { todo_list_id: liste, household_id: household.id, title: tittel.trim(), due_date: frist || null, assigned_to })));
      ok = !error;
    }
    setLagrer(false);
    if (!ok) { setSkjemaFeil("Gjøremålet ble ikke lagret. Sjekk nettet og prøv igjen."); return; }
    setTittel(""); setFrist(""); setFolk([]); setRundgang("nei"); setApent(false); hent();
  }

  async function hopp(r: TodoRotation) { await skipRotationRound(supabase, r); hent(); }
  async function stopp(r: TodoRotation) {
    if (!confirm(`Stoppe rundgangen «${r.title}»? Det som alt står på lista, blir stående.`)) return;
    const { error } = await supabase.from("todo_rotations").delete().eq("id", r.id);
    if (error) setFeil("Rundgangen ble ikke stoppet. Prøv igjen."); else hent();
  }

  return (
    <div className="px-5">
      <Topp tittel="Gjøremål"><button className="knapp" style={{ minHeight: 44 }} onClick={() => setApent(true)}><Plus size={20} strokeWidth={2.8} />Nytt</button></Topp>
      <FolkFilter folk={members} valgt={hvem} onEndre={setHvem} />
      {feil && <Feil>{feil}</Feil>}

      {ikkeHentet && <div className="mt-4"><IkkeHentet hva="gjøremålene" igjen={hent} /></div>}
      {laster ? !ikkeHentet && <div className="mt-6"><Laster /></div> : !apne.length ? (
        <div className="mt-4"><Tomt tegn="kopp">{hvem.length ? `${fornavn(members.find((m) => m.id === hvem[0])?.name ?? "")} har ingenting å gjøre.` : ferdige.length ? "Alt er gjort." : "Her kommer det som må gjøres hjemme. Husarbeid kan gå på rundgang i familien."}</Tomt></div>
      ) : grupper(apne).map((g) => (
        <Del key={g.navn} tittel={g.navn} className="mt-7">
          {g.rader.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-1.5">
              <Hake paa={false} onClick={() => kryss(t)} navn={t.title} />
              <TegnFor tekst={t.title} slags="gjoremal" size={42} />
              <span className="min-w-0 flex-1">
                <span className="block text-[18px] font-semibold leading-snug">{t.title}</span>
                {t.due_date && t.due_date !== idag && <span className={t.due_date < idag ? "text-[15px] font-semibold text-hast" : "text-[15px] text-blekk-2"}>{dagsnavn(fraIso(t.due_date))}</span>}
              </span>
              {t.rotation_id && <Repeat size={17} className="text-blekk-2" aria-label="Går på rundgang" />}
              <Stempler folk={members.filter((m) => m.id === t.assigned_to)} />
              <button type="button" aria-label={`Slett ${t.title}`} onClick={() => slett(t)} className="-mr-2 flex h-11 w-8 items-center justify-center text-blekk-2"><X size={18} /></button>
            </div>
          ))}
        </Del>
      ))}

      {runder.length > 0 && (
        <Del tittel="Går på rundgang">
          {runder.map((r) => {
            const n = r.member_order.length, hvis = members.find((m) => m.id === r.member_order[r.current_index % n]);
            return (
              <div key={r.id} className="flex items-center gap-3 border-t-2 border-strek py-2">
                <TegnFor tekst={r.title} slags="gjoremal" size={42} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{r.title}</span>
                  <span className="text-[15px] text-blekk-2">{r.frequency === "daily" ? "Hver dag" : "Hver uke"}. {hvis ? `Neste er ${fornavn(hvis.name)}.` : ""}</span>
                </span>
                {hvis && <Stempel person={hvis} />}
                <IkonKnapp navn={`Hopp over ${hvis ? fornavn(hvis.name) : "denne gangen"}`} onClick={() => hopp(r)}><SkipForward size={20} /></IkonKnapp>
                <IkonKnapp navn={`Stopp ${r.title}`} onClick={() => stopp(r)}><X size={20} /></IkonKnapp>
              </div>
            );
          })}
        </Del>
      )}

      {ferdige.length > 0 && (
        <div className="mt-8">
          <button type="button" aria-expanded={visFerdig} className="min-h-[44px] font-semibold underline underline-offset-4" onClick={() => setVisFerdig(!visFerdig)}>{visFerdig ? "Skjul det som er gjort" : `Vis det som er gjort (${ferdige.length})`}</button>
          {visFerdig && ferdige.map((t) => (
            <div key={t.id} className="flex items-center gap-3 py-1.5"><Hake paa onClick={() => kryss(t)} navn={t.title} /><span className="flex-1 text-[17px] text-blekk-2 line-through">{t.title}</span><Stempler folk={members.filter((m) => m.id === t.assigned_to)} /></div>
          ))}
        </div>
      )}

      <Ark apent={apent} onLukk={() => setApent(false)} tittel="Nytt gjøremål">
        <form onSubmit={lagre} className="space-y-4">
          <div className="flex items-center gap-3">
            <input aria-label="Hva skal gjøres?" className="felt text-[18px]" placeholder="Hva skal gjøres?" required autoFocus value={tittel} onChange={(e) => setTittel(e.target.value)} />
            <TegnFor tekst={tittel} slags="gjoremal" size={48} />
          </div>
          <div><Merke>{rundgang === "nei" ? "Hvem gjør det?" : "Hvem går det på rundgang hos? Den første du velger, begynner."}</Merke><FolkValg folk={members} valgt={folk} onEndre={setFolk} /></div>
          <div>
            <Merke>{rundgang === "nei" ? "Når?" : "Første gang"}</Merke>
            <div className="flex flex-wrap gap-2">
              {rundgang === "nei" && <Valg paa={!frist} onClick={() => setFrist("")}>Når det passer</Valg>}
              <Valg paa={frist === idag || (rundgang !== "nei" && !frist)} onClick={() => setFrist(idag)}>I dag</Valg>
              <Valg paa={frist === imorgen} onClick={() => setFrist(imorgen)}>I morgen</Valg>
              <input aria-label="Annen dag" type="date" className="felt !w-auto !min-h-[44px] !py-1" value={frist} onChange={(e) => setFrist(e.target.value)} />
            </div>
          </div>
          <div>
            <Merke>Gå på rundgang i familien?</Merke>
            <div className="flex flex-wrap gap-2">
              <Valg paa={rundgang === "nei"} onClick={() => setRundgang("nei")}>Nei</Valg>
              <Valg paa={rundgang === "weekly"} onClick={() => setRundgang("weekly")}>Ny person hver uke</Valg>
              <Valg paa={rundgang === "daily"} onClick={() => setRundgang("daily")}>Ny person hver dag</Valg>
            </div>
          </div>
          {skjemaFeil && <Feil>{skjemaFeil}</Feil>}
          <button className="knapp w-full" disabled={lagrer || !tittel.trim() || (rundgang !== "nei" && folk.length < 2)}>
            {lagrer ? "Lagrer" : rundgang !== "nei" && folk.length < 2 ? "Velg minst to" : rundgang === "nei" && folk.length > 1 ? `Legg til ett hos hver (${folk.length})` : "Legg til"}
          </button>
        </form>
      </Ark>
    </div>
  );
}
