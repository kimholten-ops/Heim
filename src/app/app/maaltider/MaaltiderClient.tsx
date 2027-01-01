"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Plus, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, Del, Feil, FolkValg, Hake, IkkeHentet, IkonKnapp, Laster, Merke, Stempler, Tomt, Topp, Valg } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import { dagsnavn, fraIso, isoDag, mandag, plussDager, stor, ukenummer } from "@/lib/dato";
import { forsteListe } from "@/lib/hendelser";
import { ingredientLines, mergeIngredients, staarPaaLista, type Ingredient } from "@/lib/ingredients";
import { fornavn } from "@/lib/folk";
import { useFerskt } from "@/lib/ferskt";
import { cn } from "@/lib/utils";

type Oppskrift = {
  id: string; title: string; body: string | null; url: string | null; image_url: string | null;
  servings: number | null; total_time_minutes: number | null; ingredients: Ingredient[]; times_used: number;
};
type Middag = { id: string; date: string; title: string | null; cook_id: string | null; recipe_id: string | null };
const TOM = { title: "", body: "", url: "", image_url: null as string | null, servings: "", tid: "", ingredients: [] as Ingredient[] };

export default function MaaltiderClient() {
  const [supabase] = useState(() => createClient());
  const { household, members, myHouseholdRole } = useHousehold();
  const gjest = myHouseholdRole === "gjest";
  const [man, setMan] = useState(() => mandag(new Date()));
  const [middager, setMiddager] = useState<Middag[]>([]);
  const [oppskrifter, setOppskrifter] = useState<Oppskrift[]>([]);
  const [laster, setLaster] = useState(true);
  const manMs = man.getTime();

  const [ikkeHentet, setIkkeHentet] = useState(false);
  const hentUke = useCallback(async () => {
    const [uke, retter] = await Promise.all([
      supabase.from("meals").select("id, date, title, cook_id, recipe_id").eq("household_id", household.id)
        .gte("date", isoDag(new Date(manMs))).lte("date", isoDag(plussDager(new Date(manMs), 6))),
      supabase.from("recipes").select("id, title, body, url, image_url, servings, total_time_minutes, ingredients, times_used")
        .eq("household_id", household.id).order("times_used", { ascending: false }),
    ]);
    if (uke.error || retter.error) { setIkkeHentet(true); return; }
    setMiddager(uke.data as Middag[]); setOppskrifter(retter.data as unknown as Oppskrift[]); setIkkeHentet(false); setLaster(false);
  }, [supabase, household.id, manMs]);
  useEffect(() => { hentUke(); }, [hentUke]);
  useFerskt(hentUke);

  const rettFor = (m?: Middag) => m?.title || oppskrifter.find((o) => o.id === m?.recipe_id)?.title;

  /* ── Velg middag for en dag ── */
  const [dag, setDag] = useState<string | null>(null);
  const [rett, setRett] = useState("");
  const [oppskriftId, setOppskriftId] = useState<string | null>(null);
  const [kokk, setKokk] = useState<string[]>([]);
  const [feil, setFeil] = useState<string | null>(null);
  const dagens = middager.find((m) => m.date === dag);

  function velgDag(iso: string) {
    if (gjest) return;
    const m = middager.find((x) => x.date === iso);
    setDag(iso); setRett(rettFor(m) ?? ""); setOppskriftId(m?.recipe_id ?? null); setKokk(m?.cook_id ? [m.cook_id] : []); setFeil(null);
  }
  async function lagreMiddag(e: React.FormEvent) {
    e.preventDefault();
    const felt = { household_id: household.id, date: dag!, title: rett.trim(), recipe_id: oppskriftId, cook_id: kokk[0] ?? null };
    const { error } = dagens ? await supabase.from("meals").update(felt).eq("id", dagens.id) : await supabase.from("meals").insert(felt);
    if (error) { setFeil("Middagen ble ikke lagret. Prøv igjen."); return; }
    const o = oppskrifter.find((x) => x.id === oppskriftId);
    if (o && dagens?.recipe_id !== o.id) {
      const times_used = o.times_used + 1;
      setOppskrifter((alle) => alle.map((x) => (x.id === o.id ? { ...x, times_used } : x)));
      await supabase.from("recipes").update({ times_used }).eq("id", o.id);
    }
    setDag(null); hentUke();
  }
  async function fjernMiddag() {
    const { error } = await supabase.from("meals").delete().eq("id", dagens!.id);
    if (error) { setFeil("Middagen ble ikke fjernet. Prøv igjen."); return; }
    setDag(null); hentUke();
  }
  const forslag = oppskrifter.filter((o) => !rett.trim() || o.id === oppskriftId || o.title.toLowerCase().includes(rett.trim().toLowerCase())).slice(0, 8);

  /* ── Fra middag til handleliste ── */
  const [handle, setHandle] = useState<{ tekst: string; med: boolean; finnes: boolean }[] | null>(null);
  const [legger, setLegger] = useState(false);
  const [lagtTil, setLagtTil] = useState<string | null>(null);
  /** Det som alt står på lista og ikke er kjøpt, er ikke huket av. Da blir ikke ukas varer lagt inn to ganger. */
  async function aapneHandle(ing: Ingredient[]) {
    setFeil(null); setLagtTil(null);
    const { data, error } = await supabase.from("lists").select("list_items(text, done)").eq("household_id", household.id)
      .eq("type", "shopping").order("created_at").limit(1);   // samme liste som varene legges på, se forsteListe
    if (error) { setLagtTil("Fikk ikke sett hva som står på handlelista. Sjekk nettet og prøv igjen."); return; }
    const staar = (data as unknown as { list_items: { text: string; done: boolean }[] }[]).flatMap((l) => l.list_items).filter((v) => !v.done).map((v) => v.text);
    setHandle(mergeIngredients(ing).map((i) => ({ tekst: ingredientLines([i])[0], finnes: staarPaaLista(i.name, staar) })).map((v) => ({ ...v, med: !v.finnes })));
  }
  // Middager som er spist, skal ikke handles til.
  const ukasIngredienser = middager.filter((m) => m.date >= isoDag(new Date())).flatMap((m) => oppskrifter.find((o) => o.id === m.recipe_id)?.ingredients ?? []);
  async function lagreHandle() {
    const valgt = handle!.filter((x) => x.med).map((x) => x.tekst);
    setLegger(true);
    const liste = await forsteListe(supabase, household.id, "handle");
    const feilet = !liste || (await supabase.from("list_items").insert(valgt.map((text) => ({ id: crypto.randomUUID(), list_id: liste, text })))).error;
    setLegger(false);
    if (feilet) { setFeil("Varene ble ikke lagt til. Prøv igjen."); return; }
    setHandle(null); setLagtTil(valgt.length === 1 ? "1 vare står på handlelista." : `${valgt.length} varer står på handlelista.`);
  }

  /* ── Oppskrifter ── */
  const [vis, setVis] = useState<Oppskrift | null>(null);
  const [skjema, setSkjema] = useState<{ id: string | null } | null>(null);
  const [o, setO] = useState(TOM);
  const [henter, setHenter] = useState(false);
  const [sok, setSok] = useState("");
  function rediger(x: Oppskrift | null) {
    setFeil(null); setVis(null); setSkjema({ id: x?.id ?? null });
    setO(x ? { title: x.title, body: x.body ?? "", url: x.url ?? "", image_url: x.image_url, servings: x.servings ? String(x.servings) : "", tid: x.total_time_minutes ? String(x.total_time_minutes) : "", ingredients: [...(x.ingredients ?? [])] } : TOM);
  }
  async function hentFraLenke() {
    setHenter(true); setFeil(null);
    try {
      const svar = await fetch("/api/recipe-import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: o.url.trim() }) });
      const d = await svar.json();
      if (!svar.ok) { setFeil(d?.error === "no_structured_data" ? "Siden har ikke oppskriften i et format vi kan lese. Skriv den inn under. Lenken er lagret." : d?.error ?? "Fikk ikke hentet oppskriften."); return; }
      const r = d.recipe;
      setO((x) => ({ ...x, title: r.title ?? x.title, body: r.body ?? "", image_url: r.image_url ?? null, servings: r.servings ? String(r.servings) : "", tid: r.total_time_minutes ? String(r.total_time_minutes) : "", ingredients: r.ingredients ?? [] }));
    } catch { setFeil("Fikk ikke hentet oppskriften. Sjekk lenken og prøv igjen."); } finally { setHenter(false); }
  }
  async function lagreOppskrift(e: React.FormEvent) {
    e.preventDefault();
    const felt = { household_id: household.id, title: o.title.trim(), body: o.body.trim() || null, url: o.url.trim() || null, image_url: o.image_url, servings: Number(o.servings) || null, total_time_minutes: Number(o.tid) || null, ingredients: o.ingredients.filter((i) => i.name.trim()) };
    const { data, error } = skjema!.id
      ? await supabase.from("recipes").update(felt).eq("id", skjema!.id).select().single()
      : await supabase.from("recipes").insert({ ...felt, times_used: 0 }).select().single();
    if (error || !data) { setFeil("Oppskriften ble ikke lagret. Prøv igjen."); return; }
    setOppskrifter((alle) => (skjema!.id ? alle.map((x) => (x.id === data.id ? (data as Oppskrift) : x)) : [data as Oppskrift, ...alle])); setSkjema(null);
  }
  async function slettOppskrift(x: Oppskrift) {
    if (!confirm(`Slette oppskriften «${x.title}»?`)) return;
    const { error } = await supabase.from("recipes").delete().eq("id", x.id);
    if (error) { setFeil("Oppskriften ble ikke slettet. Prøv igjen."); return; }
    setOppskrifter((alle) => alle.filter((y) => y.id !== x.id)); setVis(null);
  }
  const ing = (i: number, d: Partial<Ingredient>) => setO((x) => ({ ...x, ingredients: x.ingredients.map((y, n) => (n === i ? { ...y, ...d } : y)) }));
  const treff = oppskrifter.filter((x) => x.title.toLowerCase().includes(sok.trim().toLowerCase()));
  const idag = isoDag(new Date());

  return (
    <div className="px-5">
      <Topp tittel="Middag" under={`Uke ${ukenummer(man)}`}>
        <IkonKnapp navn="Forrige uke" onClick={() => setMan(plussDager(man, -7))}><ChevronLeft size={28} strokeWidth={2.4} /></IkonKnapp>
        <IkonKnapp navn="Neste uke" onClick={() => setMan(plussDager(man, 7))}><ChevronRight size={28} strokeWidth={2.4} /></IkonKnapp>
      </Topp>

      {ikkeHentet && <IkkeHentet hva="middagene" igjen={hentUke} />}
      {laster ? !ikkeHentet && <Laster /> : Array.from({ length: 7 }, (_, i) => plussDager(man, i)).map((d) => {
        const iso = isoDag(d), m = middager.find((x) => x.date === iso), navn = rettFor(m), her = iso === idag;
        return (
          <button key={iso} type="button" onClick={() => velgDag(iso)}
            className={cn("-mx-5 flex w-[calc(100%+40px)] items-center gap-4 px-5 text-left", her ? "naa py-4" : "border-t-2 border-strek py-2.5", iso < idag && "text-blekk-2")}>
            <span className="w-[74px] flex-shrink-0 font-semibold">{her ? "I dag" : stor(d.toLocaleDateString("nb-NO", { weekday: "long" }))}</span>
            <span className="min-w-0 flex-1">
              {navn ? <span className={cn("block font-bold leading-tight", her ? "text-[24px]" : "text-[19px]")}>{navn}</span> : <span className={her ? "" : "text-blekk-2"}>{gjest ? "Ikke bestemt" : "Velg middag"}</span>}
            </span>
            <Stempler folk={members.filter((x) => x.id === m?.cook_id)} />
            {navn ? <TegnFor tekst={navn} slags="middag" size={her ? 76 : 48} /> : <span className="flex h-[48px] w-[48px] items-center justify-center">{!gjest && <Plus size={22} strokeWidth={2.6} />}</span>}
          </button>
        );
      })}

      {!gjest && ukasIngredienser.length > 0 && <button className="knapp mt-5 w-full" onClick={() => aapneHandle(ukasIngredienser)}>Lag handleliste for uka</button>}
      <div aria-live="polite">{lagtTil && <p className="mt-3 font-semibold">{lagtTil}</p>}</div>

      <Del tittel="Oppskrifter" hoyre={!gjest && <button className="inline-flex min-h-[44px] items-center gap-1.5 font-semibold" onClick={() => rediger(null)}><Plus size={20} strokeWidth={2.6} />Ny</button>}>
        {laster ? null : !oppskrifter.length ? <Tomt tegn="visp">Legg inn rettene dere lager ofte. Da kan uka bli en handleliste med ett trykk.</Tomt> : (
          <>
            {oppskrifter.length > 8 && <input aria-label="Søk i oppskriftene" className="felt mb-2" placeholder="Søk" value={sok} onChange={(e) => setSok(e.target.value)} />}
            {treff.map((x) => (
              <button key={x.id} type="button" onClick={() => setVis(x)} className="flex w-full items-center gap-3 border-t-2 border-strek py-2 text-left">
                <TegnFor tekst={x.title} slags="middag" size={42} /><span className="flex-1 text-[18px] font-semibold">{x.title}</span>
                {x.total_time_minutes && <span className="text-blekk-2">{x.total_time_minutes} min</span>}
              </button>
            ))}
          </>
        )}
      </Del>

      <Ark apent={!!dag} onLukk={() => setDag(null)} tittel={dag ? `Middag ${dagsnavn(fraIso(dag)).toLowerCase()}` : ""}>
        <form onSubmit={lagreMiddag} className="space-y-4">
          <div className="flex items-center gap-3">
            <input aria-label="Hva blir det til middag?" className="felt text-[18px]" autoFocus placeholder="Hva blir det til middag?" value={rett} onChange={(e) => { setRett(e.target.value); setOppskriftId(null); }} />
            <TegnFor tekst={rett} slags="middag" size={52} />
          </div>
          {forslag.length > 0 && <div><Merke>Fra oppskriftene</Merke><div className="flex flex-wrap gap-2">{forslag.map((x) => <Valg key={x.id} paa={x.id === oppskriftId} onClick={() => { setOppskriftId(x.id); setRett(x.title); }}>{x.title}</Valg>)}</div></div>}
          <div><Merke>Hvem lager mat?</Merke><FolkValg folk={members} valgt={kokk} onEndre={setKokk} flere={false} /></div>
          {feil && <Feil>{feil}</Feil>}
          <div className="flex gap-2"><button className="knapp flex-1" disabled={!rett.trim()}>Lagre middagen</button>{dagens && <button type="button" className="knapp knapp-lett" onClick={fjernMiddag}>Fjern</button>}</div>
        </form>
      </Ark>

      <Ark apent={!!handle} onLukk={() => setHandle(null)} tittel="Hva mangler dere?">
        <p className="text-blekk-2">Ta bort det dere har hjemme.</p>
        {handle?.map((v, i) => (
          <label key={v.tekst} className="flex min-h-[50px] cursor-pointer items-center gap-3 border-b-2 border-strek">
            <Hake paa={v.med} navn={v.tekst} onClick={() => setHandle((alle) => alle!.map((x, n) => (n === i ? { ...x, med: !x.med } : x)))} /><span className={v.med ? "text-[18px] font-semibold" : v.finnes ? "text-[18px] text-blekk-2" : "text-[18px] text-blekk-2 line-through"}>{v.tekst}</span>{v.finnes && !v.med && <span className="ml-auto text-right text-[15px] text-blekk-2">Står på lista</span>}
          </label>
        ))}
        {feil && <Feil>{feil}</Feil>}
        <button className="knapp mt-5 w-full" disabled={legger || !handle?.some((x) => x.med)} onClick={lagreHandle}>Legg {handle?.filter((x) => x.med).length} på handlelista</button>
      </Ark>

      <Ark apent={!!vis} onLukk={() => setVis(null)} tittel={vis?.title ?? ""}>
        {vis && (
          <>
            <div className="flex items-center gap-4"><TegnFor tekst={vis.title} slags="middag" size={92} /><div className="text-[17px]">{vis.servings && <p>{vis.servings} porsjoner</p>}{vis.total_time_minutes && <p>{vis.total_time_minutes} minutter</p>}
              {vis.url && <a href={vis.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">Åpne siden<ExternalLink size={16} /></a>}</div></div>
            {vis.ingredients?.length > 0 && <><h3 className="mt-5 text-[19px] font-bold">Ingredienser</h3><ul className="mt-1 text-[17px]">{ingredientLines(vis.ingredients).map((l, i) => <li key={i} className="border-b border-strek py-1.5">{l}</li>)}</ul></>}
            {vis.body && <><h3 className="mt-5 text-[19px] font-bold">Slik gjør du</h3><p className="mt-1 whitespace-pre-wrap text-[17px] leading-relaxed">{vis.body}</p></>}
            {!gjest && <div className="mt-6 space-y-2">
              {vis.ingredients?.length > 0 && <button className="knapp w-full" onClick={() => { aapneHandle(vis.ingredients); setVis(null); }}>Legg på handlelista</button>}
              <div className="flex gap-2"><button className="knapp knapp-lett flex-1" onClick={() => rediger(vis)}>Endre</button><button className="knapp knapp-lett flex-1" onClick={() => slettOppskrift(vis)}>Slett</button></div>
            </div>}
          </>
        )}
      </Ark>

      <Ark apent={!!skjema} onLukk={() => setSkjema(null)} tittel={skjema?.id ? "Endre oppskrift" : "Ny oppskrift"}>
        <form onSubmit={lagreOppskrift} className="space-y-4">
          <div><Merke>Lenke til oppskriften</Merke><div className="flex gap-2"><input aria-label="Lenke" type="url" className="felt" placeholder="https://" value={o.url} onChange={(e) => setO({ ...o, url: e.target.value })} /><button type="button" className="knapp" disabled={henter || !/^https?:\/\//.test(o.url.trim())} onClick={hentFraLenke}>{henter ? "Henter" : "Hent"}</button></div></div>
          {feil && <Feil>{feil}</Feil>}
          <label className="block"><Merke>Navn</Merke><input className="felt" required value={o.title} onChange={(e) => setO({ ...o, title: e.target.value })} /></label>
          <div className="flex gap-2">
            <label className="flex-1"><Merke>Porsjoner</Merke><input inputMode="numeric" className="felt" value={o.servings} onChange={(e) => setO({ ...o, servings: e.target.value.replace(/\D/g, "") })} /></label>
            <label className="flex-1"><Merke>Minutter</Merke><input inputMode="numeric" className="felt" value={o.tid} onChange={(e) => setO({ ...o, tid: e.target.value.replace(/\D/g, "") })} /></label>
          </div>
          <div><Merke>Ingredienser</Merke>
            <div className="space-y-2">{o.ingredients.map((x, i) => (
              <div key={i} className="flex gap-1.5">
                <input aria-label="Mengde" className="felt !w-[64px] !px-2" placeholder="2" value={x.amount ?? ""} onChange={(e) => ing(i, { amount: e.target.value })} />
                <input aria-label="Enhet" className="felt !w-[58px] !px-2" placeholder="dl" value={x.unit ?? ""} onChange={(e) => ing(i, { unit: e.target.value })} />
                <input aria-label="Ingrediens" className="felt !px-2" placeholder="melk" value={x.name} onChange={(e) => ing(i, { name: e.target.value })} />
                <button type="button" aria-label="Fjern ingrediensen" onClick={() => setO({ ...o, ingredients: o.ingredients.filter((_, n) => n !== i) })} className="flex w-9 flex-shrink-0 items-center justify-center"><X size={19} /></button>
              </div>))}</div>
            <button type="button" className="mt-1 inline-flex min-h-[44px] items-center gap-1.5 font-semibold" onClick={() => setO({ ...o, ingredients: [...o.ingredients, { name: "", amount: "", unit: "" }] })}><Plus size={19} strokeWidth={2.6} />Legg til en ingrediens</button>
          </div>
          <label className="block"><Merke>Slik gjør du</Merke><textarea rows={5} className="felt" value={o.body} onChange={(e) => setO({ ...o, body: e.target.value })} /></label>
          <button className="knapp w-full" disabled={!o.title.trim()}>Lagre oppskriften</button>
        </form>
      </Ark>
    </div>
  );
}
