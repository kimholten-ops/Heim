"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";
import { Ark, IkonKnapp, Tomt } from "@/components/ui";
import Telefonen from "@/components/Telefonen";

type Varsel = { id: string; title: string; body: string | null; read_at: string | null; created_at: string };

export default function NotificationBell() {
  const [supabase] = useState(() => createClient());
  const { myMemberId } = useHousehold();
  const [varsler, setVarsler] = useState<Varsel[]>([]);
  const [apent, setApent] = useState(false);

  const hent = useCallback(async () => {
    if (!myMemberId) return;
    const { data } = await supabase.from("notifications").select("id,title,body,read_at,created_at")
      .eq("member_id", myMemberId).order("created_at", { ascending: false }).limit(30);
    setVarsler((data ?? []) as Varsel[]);
  }, [myMemberId, supabase]);
  useEffect(() => { hent(); }, [hent]);

  async function aapne() {
    setApent(true);
    const uleste = varsler.filter((n) => !n.read_at);
    if (!uleste.length) return;
    const naa = new Date().toISOString();
    setVarsler((alle) => alle.map((n) => (n.read_at ? n : { ...n, read_at: naa })));
    await supabase.from("notifications").update({ read_at: naa }).in("id", uleste.map((n) => n.id));
  }

  return (
    <>
      <IkonKnapp navn="Varsler" onClick={aapne} prikk={varsler.some((n) => !n.read_at)}><Bell size={23} strokeWidth={2.2} /></IkonKnapp>
      <Ark apent={apent} onLukk={() => setApent(false)} tittel="Varsler">
        <details className="mb-4 bg-felt px-4" open={!varsler.length}>
          <summary className="flex min-h-[48px] cursor-pointer items-center font-semibold">Varsler på denne telefonen</summary>
          <div className="pb-3"><Telefonen /></div>
        </details>
        {!varsler.length ? <Tomt tegn="rose">Ingen varsler ennå.</Tomt> : varsler.map((n) => (
          <div key={n.id} className="border-t-2 border-strek py-3">
            <p className="font-semibold">{n.title}</p>{n.body && <p>{n.body}</p>}
            <p className="text-[15px] text-blekk-2">{new Date(n.created_at).toLocaleString("nb-NO", { weekday: "long", hour: "2-digit", minute: "2-digit" })}</p>
          </div>
        ))}
      </Ark>
    </>
  );
}
