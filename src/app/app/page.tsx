"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Del, Hake, IkkeHentet, Laster, Stempler, Tomt, Topp } from "@/components/ui";
import { Tegn, TegnFor } from "@/components/tegn";
import Avtalerad from "@/components/Avtalerad";
import HurtigLinje from "@/components/HurtigLinje";
import NotificationBell from "@/components/NotificationBell";
import Ukestav from "@/components/Ukestav";
import VarselTips from "@/components/VarselTips";
import { checkRotations } from "@/lib/rotations";
import { isoDag, mandag, plussDager, startAvDag, stor } from "@/lib/dato";
import { paaDag, provHendelser, type Hendelse } from "@/lib/hendelser";
import { fornavn } from "@/lib/folk";
import { useFerskt } from "@/lib/ferskt";

type Gjoremal = { id: string; title: string; due_date: string | null; assigned_to: string | null; completed: boolean };
type Middag = { title: string | null; cook_id: string | null; recipes: { title: string } | { title: string }[] | null };

export default function IdagSide() {
  const [supabase] = useState(() => createClient());
  const { household, members, myHouseholdRole } = useHousehold();
  const router = useRouter();
  const gjest = myHouseholdRole === "gjest";

  const [hendelser, setHendelser] = useState<Hendelse[]>([]);
  const [gjoremal, setGjoremal] = useState<Gjoremal[]>([]);
  const [middag, setMiddag] = useState<Middag | null>(null);
  const [varer, setVarer] = useState(0);
  const [laster, setLaster] = useState(true);
  const [feil, setFeil] = useState(false);

  const naa = new Date(), idag = isoDag(naa), man = mandag(naa);

  const hent = useCallback(async () => {
    const n = new Date(), i = isoDag(n), m = mandag(n);
    const slutt = new Date(Math.max(plussDager(m, 7).getTime(), plussDager(startAvDag(n), 2).getTime()) - 1);
    const [h, g, mid, l] = await Promise.all([
      provHendelser(supabase, household.id, m, slutt),
      gjest ? null : supabase.from("todos").select("id,title,due_date,assigned_to,completed").eq("household_id", household.id)
        .eq("completed", false).lte("due_date", i).order("due_date"),
      supabase.from("meals").select("title,cook_id,recipes(title)").eq("household_id", household.id).eq("date", i).limit(1).maybeSingle(),
      gjest ? null : supabase.from("lists").select("list_items(done)").eq("household_id", household.id),
    ]);
    // Noe lot seg ikke hente. Da blir det som alt vises stående, for tomt ville betydd at dere ikke har noe.
    if (!h || g?.error || mid.error || l?.error) { setFeil(true); return; }
    setFeil(false);
    setHendelser(h);
    setGjoremal((g?.data ?? []) as Gjoremal[]);
    setMiddag(mid.data as unknown as Middag | null);
    setVarer(((l?.data ?? []) as unknown as { list_items: { done: boolean }[] }[]).flatMap((x) => x.list_items).filter((x) => !x.done).length);
    setLaster(false);
  }, [supabase, household.id, gjest]);

  useEffect(() => {
    (async () => {
      await hent();
      if (!gjest) { await checkRotations(supabase, household.id); await hent(); }
    })();
  }, [hent, household.id, gjest, supabase]);

  useFerskt(hent);

  async function kryss(t: Gjoremal) {
    const completed = !t.completed;
    setGjoremal((alle) => alle.map((x) => (x.id === t.id ? { ...x, completed } : x)));
    const { error } = await supabase.from("todos").update({ completed, completed_at: completed ? new Date().toISOString() : null }).eq("id", t.id);
    if (error) setGjoremal((alle) => alle.map((x) => (x.id === t.id ? { ...x, completed: t.completed } : x)));
  }

  const dagens = paaDag(hendelser, naa), morgen = paaDag(hendelser, plussDager(naa, 1));
  const neste = dagens.find((h) => !h.all_day && Date.parse(h.end_at) > naa.getTime());
  const oppskrift = Array.isArray(middag?.recipes) ? middag?.recipes[0] : middag?.recipes;
  const rett = middag?.title || oppskrift?.title;
  const kokk = members.find((m) => m.id === middag?.cook_id);

  return (
    <div className="px-5">
      <Topp tittel={stor(naa.toLocaleDateString("nb-NO", { weekday: "long" }))}
        under={naa.toLocaleDateString("nb-NO", { day: "numeric", month: "long" })}>
        <NotificationBell />
        <Link href="/app/familie" aria-label="Familien" title="Familien" className="flex h-11 w-11 items-center justify-center rounded-kant"><Users size={23} strokeWidth={2.2} /></Link>
      </Topp>

      <div className="-mx-5"><Ukestav mandag={man} hendelser={hendelser} onVelg={(d) => router.push(`/app/kalender?dag=${isoDag(d)}`)} /></div>

      {!gjest && <div className="mt-4"><HurtigLinje onLagret={hent} /></div>}

      <VarselTips />

      <Del tittel="I dag" className="mt-6">
        {feil && <IkkeHentet hva={laster ? "dagen" : "det siste"} igjen={hent} />}
        {laster ? !feil && <Laster /> : dagens.length ? dagens.map((h) => (
          <Avtalerad key={h.id + h.start_at} h={h} neste={h === neste} onClick={() => router.push(`/app/kalender?dag=${idag}`)} />
        )) : <Tomt tegn="kopp">Ingen avtaler i dag.</Tomt>}
      </Del>

      {!(laster && feil) && <>
      <Link href="/app/maaltider" className="-mx-5 mt-6 flex items-center gap-4 bg-plate px-5 py-4">
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Middag</span>
          <span className="mt-0.5 block text-[25px] font-bold leading-[1.1] tracking-[-0.01em]">{rett ?? (laster ? "\u00a0" : "Ikke bestemt")}</span>
          <span className="mt-1.5 block">{laster ? "" : rett ? (kokk ? `${fornavn(kokk.name)} lager mat` : "Hvem lager mat?") : gjest ? "" : "Velg en rett"}</span>
        </span>
        <TegnFor tekst={rett ?? ""} slags="middag" size={104} />
      </Link>

      {!gjest && (
        <>
          <Del tittel="Må gjøres i dag" hoyre={<Link href="/app/gjoremal" className="font-semibold underline underline-offset-4">Alle gjøremål</Link>}>
            {laster ? <Laster /> : gjoremal.length ? gjoremal.map((t) => (
              <div key={t.id} className="flex items-center gap-3 py-2">
                <Hake paa={t.completed} onClick={() => kryss(t)} navn={t.title} />
                <TegnFor tekst={t.title} slags="gjoremal" size={42} className={t.completed ? "opacity-40" : ""} />
                <span className="min-w-0 flex-1">
                  <span className={t.completed ? "text-[17px] text-blekk-2 line-through" : "text-[17px] font-semibold"}>{t.title}</span>
                  {!t.completed && t.due_date! < idag && <span className="block text-[15px] font-semibold text-hast">Skulle vært gjort {new Date(`${t.due_date}T12:00`).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" })}</span>}
                </span>
                <Stempler folk={members.filter((m) => m.id === t.assigned_to)} />
              </div>
            )) : <Tomt tegn="rose">Ingenting må gjøres i dag.</Tomt>}
          </Del>

          <Link href="/app/lister" className="mt-6 flex items-center gap-4 border-y-2 border-strek py-3">
            <Tegn navn="nett" size={50} />
            <span className="flex-1 text-[18px] font-semibold">{laster ? "Handlelista" : varer === 0 ? "Handlelista er tom" : varer === 1 ? "1 vare å handle" : `${varer} varer å handle`}</span>
          </Link>
        </>
      )}

      {morgen.length > 0 && (
        <Del tittel="I morgen">
          {morgen.map((h) => <Avtalerad key={h.id + h.start_at} h={h} onClick={() => router.push(`/app/kalender?dag=${isoDag(plussDager(naa, 1))}`)} />)}
        </Del>
      )}
      </>}
    </div>
  );
}
