"use client";

import { useState } from "react";
import { ClipboardPaste } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, Feil, FolkValg, Hake, Merke, Valg } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import { isoDag } from "@/lib/dato";
import { norskDagAv } from "@/lib/gjentakelse";
import { langDag } from "./AvtaleArk";
import { endreGang, enTimeEtter, flyttSlutt, lagreAvtale, lagreHendelse, type Hendelse, type Omfang } from "@/lib/hendelser";
import { parseSmartAddText, type SmartAddCandidate } from "@/lib/smart-add-parse";

const GJENTA = [["none", "Nei"], ["weekly", "Hver uke"], ["biweekly", "Annenhver uke"], ["monthly", "Hver måned"], ["yearly", "Hvert år"]] as const;
const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

type Rad = SmartAddCandidate & { med: boolean; nr: number };

export default function AvtaleSkjema({ dag, hendelse, omfang = "alle", onLukk, onLagret }: {
  dag: string; hendelse: Hendelse | null; omfang?: Omfang; onLukk: () => void; onLagret: () => void;
}) {
  const [supabase] = useState(() => createClient());
  const { household, members } = useHousehold();

  // Skal alle gangene endres, viser skjemaet den første. Ellers viser det gangen man trykket på.
  const start0 = hendelse && (omfang === "alle" ? hendelse.serie_start : hendelse.start_at), slutt0 = hendelse && (omfang === "alle" ? hendelse.serie_slutt : hendelse.end_at);
  const gang = hendelse ? norskDagAv(hendelse.start_at) : "", fast = Boolean(hendelse && hendelse.recurrence !== "none");
  const [tittel, setTittel] = useState(hendelse?.title ?? "");
  const [fra, setFra] = useState(start0 ? isoDag(new Date(start0)) : dag);
  const [til, setTil] = useState(slutt0 ? isoDag(new Date(slutt0)) : dag);
  const [heldag, setHeldag] = useState(hendelse?.all_day ?? false);
  const [kl, setKl] = useState(start0 && !hendelse!.all_day ? hhmm(start0) : "17:00");
  const [klTil, setKlTil] = useState(slutt0 && !hendelse!.all_day ? hhmm(slutt0) : "18:00");
  const [sted, setSted] = useState(hendelse?.location ?? "");
  const [gjenta, setGjenta] = useState(omfang === "denne" ? "none" : hendelse?.recurrence ?? "none");
  const [slutter, setSlutter] = useState(omfang === "denne" ? "" : hendelse?.slutter ?? "");
  const [folk, setFolk] = useState<string[]>(hendelse?.event_members.map((m) => m.member_id) ?? []);
  const [lagrer, setLagrer] = useState(false);
  const [feil, setFeil] = useState<string | null>(null);

  const [limInn, setLimInn] = useState(false);
  const [skriv, setSkriv] = useState("");
  const [rader, setRader] = useState<Rad[] | null>(null);

  async function lagre(e: React.FormEvent) {
    e.preventDefault();
    const start = new Date(`${fra}T${heldag ? "00:00:00" : kl}`), slutt = new Date(`${til || fra}T${heldag ? "23:59:59" : klTil}`);
    if (slutt < start) { setFeil("Sluttiden er før starttiden."); return; }
    if (gjenta !== "none" && slutter && slutter < fra) { setFeil("Siste dag er før den første."); return; }
    setLagrer(true); setFeil(null);
    const avtale = { title: tittel.trim(), start, slutt, heldag, sted: sted.trim() || null, gjenta, slutter: gjenta === "none" ? null : slutter || null, folk };
    const ok = hendelse && omfang !== "alle"
      ? await endreGang(supabase, hendelse.id, gang, omfang, avtale)
      : await lagreAvtale(supabase, household.id, { ...avtale, id: hendelse?.id });
    if (!ok) { setLagrer(false); setFeil("Avtalen ble ikke lagret. Sjekk nettet og prøv igjen."); return; }
    onLagret();
  }

  async function lagreRader() {
    setLagrer(true); setFeil(null);
    for (const r of rader!.filter((x) => x.med && x.date)) {
      if (!(await lagreHendelse(supabase, household.id, { ...r, date: r.date!, members: folk }))) {
        setLagrer(false); setFeil(`«${r.title}» ble ikke lagret. Prøv igjen.`); return;
      }
      setRader((alle) => alle!.filter((x) => x.nr !== r.nr));
    }
    onLagret();
  }
  const endre = (nr: number, d: Partial<Rad>) => setRader((alle) => alle!.map((r) => (r.nr === nr ? { ...r, ...d } : r)));
  const klare = rader?.filter((r) => r.med && r.date).length ?? 0;

  if (limInn) return (
    <Ark apent onLukk={onLukk} tittel="Lim inn fra skolen">
      {!rader ? (
        <>
          <label htmlFor="skriv" className="mb-1.5 block text-blekk-2">Lim inn ukeplanen eller meldingen. Dager og klokkeslett blir til avtaler du kan se over.</label>
          <textarea id="skriv" rows={8} autoFocus className="felt" value={skriv} onChange={(e) => setSkriv(e.target.value)} placeholder={"Mandag:\nSvømming kl. 09.00–10.30"} />
          <div className="mt-3 flex gap-2">
            <button className="knapp flex-1" disabled={!skriv.trim()} onClick={() => setRader(parseSmartAddText(skriv).map((r, nr) => ({ ...r, nr, med: r.confidence === "high" })))}>Finn avtalene</button>
            <button className="knapp knapp-lett" onClick={() => setLimInn(false)}>Tilbake</button>
          </div>
        </>
      ) : !rader.length ? (
        <><p>Fant ingen avtaler i teksten.</p><button className="knapp mt-4 w-full" onClick={() => setRader(null)}>Prøv en annen tekst</button></>
      ) : (
        <>
          {rader.map((r) => (
            <div key={r.nr} className="flex items-start gap-3 border-b-2 border-strek py-3">
              <div className="pt-2"><Hake paa={r.med && !!r.date} onClick={() => endre(r.nr, { med: !r.med })} navn={`Ta med ${r.title}`} /></div>
              <div className="min-w-0 flex-1 space-y-2">
                <input aria-label="Tittel" className="felt font-semibold" value={r.title} onChange={(e) => endre(r.nr, { title: e.target.value })} />
                <div className="flex gap-2">
                  <input aria-label="Dag" type="date" className="felt !px-2" value={r.date ?? ""} onChange={(e) => endre(r.nr, { date: e.target.value || null, med: !!e.target.value })} />
                  <input aria-label="Klokkeslett" type="time" className="felt !w-[112px] !px-2" value={r.startTime ?? ""} onChange={(e) => endre(r.nr, { startTime: e.target.value || null, endTime: flyttSlutt(r.startTime, r.endTime, e.target.value || null) })} />
                </div>
                {r.startTime && r.endTime && <p className="text-blekk-2">til {r.endTime}</p>}
                {!r.date && <p className="text-blekk-2">Velg en dag for å ta den med.</p>}
              </div>
              <TegnFor tekst={r.title} size={42} className="mt-1" />
            </div>
          ))}
          <div className="mt-4"><Merke>Hvem gjelder det?</Merke><FolkValg folk={members} valgt={folk} onEndre={setFolk} />{!folk.length && <p className="mt-1.5 text-blekk-2">Velger du ingen, gjelder de hele familien.</p>}</div>
          {feil && <Feil>{feil}</Feil>}
          <button className="knapp mt-5 w-full" disabled={!klare || lagrer} onClick={lagreRader}>{lagrer ? "Lagrer" : klare === 1 ? "Legg til 1 avtale" : `Legg til ${klare} avtaler`}</button>
        </>
      )}
    </Ark>
  );

  return (
    <Ark apent onLukk={onLukk} tittel={hendelse ? "Endre avtale" : "Ny avtale"}>
      <form onSubmit={lagre} className="space-y-4">
        {fast && <p className="bg-felt px-3 py-2 font-semibold">{omfang === "denne" ? `Gjelder bare ${langDag(gang)}.` : omfang === "resten" ? `Gjelder fra og med ${langDag(gang)}.` : "Gjelder alle gangene, også de som har vært."}</p>}
        <div className="flex items-center gap-3">
          <input aria-label="Hva skjer?" className="felt text-[18px]" placeholder="Hva skjer?" required autoFocus value={tittel} onChange={(e) => setTittel(e.target.value)} />
          <TegnFor tekst={tittel} size={48} />
        </div>
        <div className="flex gap-2">
          <label className="min-w-0 flex-1"><Merke>Dag</Merke><input type="date" required className="felt !px-2" value={fra} onChange={(e) => { setFra(e.target.value); if (til < e.target.value) setTil(e.target.value); }} /></label>
          <label className="min-w-0 flex-1"><Merke>Til og med</Merke><input type="date" className="felt !px-2" min={fra} value={til} onChange={(e) => setTil(e.target.value)} /></label>
        </div>
        <div className="flex items-end gap-2">
          {!heldag && <>
            <label className="min-w-0 flex-1"><Merke>Fra kl.</Merke><input type="time" required className="felt !px-2" value={kl} onChange={(e) => { setKl(e.target.value); if (fra === til && e.target.value >= klTil) setKlTil(enTimeEtter(e.target.value)); }} /></label>
            <label className="min-w-0 flex-1"><Merke>Til kl.</Merke><input type="time" required className="felt !px-2" value={klTil} onChange={(e) => setKlTil(e.target.value)} /></label>
          </>}
          <Valg paa={heldag} onClick={() => setHeldag(!heldag)}>Hele dagen</Valg>
        </div>
        <div><Merke>Hvem?</Merke><FolkValg folk={members} valgt={folk} onEndre={setFolk} />{!folk.length && <p className="mt-1.5 text-blekk-2">Velger du ingen, gjelder den hele familien.</p>}</div>
        {omfang !== "denne" && <div><Merke>Gjentas?</Merke><div className="flex flex-wrap gap-2">{GJENTA.map(([v, navn]) => <Valg key={v} paa={gjenta === v} onClick={() => setGjenta(v)}>{navn}</Valg>)}</div></div>}
        {gjenta !== "none" && <label className="block"><Merke>Siste dag, hvis den tar slutt</Merke><input type="date" className="felt" min={fra} value={slutter} onChange={(e) => setSlutter(e.target.value)} /></label>}
        <label className="block"><Merke>Sted</Merke><input className="felt" value={sted} onChange={(e) => setSted(e.target.value)} /></label>
        {feil && <Feil>{feil}</Feil>}
        <button type="submit" className="knapp w-full" disabled={lagrer || !tittel.trim()}>{lagrer ? "Lagrer" : hendelse ? "Lagre endringen" : "Lagre avtalen"}</button>
      </form>
      {!hendelse && <button type="button" className="mt-5 inline-flex min-h-[44px] items-center gap-2 font-semibold underline underline-offset-4" onClick={() => setLimInn(true)}><ClipboardPaste size={18} />Lim inn en ukeplan fra skolen</button>}
    </Ark>
  );
}
