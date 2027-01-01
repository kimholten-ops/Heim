"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { lesTilstand } from "@/lib/push-client";
import { Tegn } from "@/components/tegn";

const HUSK = "heim-varseltips";

/** Sier fra én gang om at Heim kan varsle. Vises bare på telefoner der det går an og ikke alt er på. */
export default function VarselTips() {
  const [supabase] = useState(() => createClient());
  const [vis, setVis] = useState(false);
  useEffect(() => {
    try { if (localStorage.getItem(HUSK)) return; } catch { return; }
    lesTilstand(supabase).then((t) => setVis(t.steg === "av" || t.steg === "hjemskjerm")).catch(() => {});
  }, [supabase]);
  if (!vis) return null;
  const skjul = () => { setVis(false); try { localStorage.setItem(HUSK, "1"); } catch { /* da spør vi igjen neste gang */ } };
  return (
    <aside aria-label="Varsler" className="mt-6 flex items-center gap-4 bg-felt px-4 py-3">
      <Tegn navn="trompet" size={52} />
      <div className="min-w-0">
        <p className="font-semibold">Få beskjed før avtalene begynner</p>
        <div className="flex flex-wrap gap-x-6">
          <Link href="/app/familie#telefonen" className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4">Slå på varsler</Link>
          <button className="min-h-[44px] font-semibold underline underline-offset-4" onClick={skjul}>Ikke nå</button>
        </div>
      </div>
    </aside>
  );
}
