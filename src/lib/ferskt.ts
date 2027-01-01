"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useHousehold } from "@/components/HouseholdContext";

/** Henter på nytt når noen andre i familien endrer noe, når appen åpnes igjen, og når nettet kommer tilbake. */
export function useFerskt(hent: () => void) {
  const [supabase] = useState(() => createClient());
  const { household } = useHousehold();
  const siste = useRef(hent);
  siste.current = hent;

  useEffect(() => {
    let vent: ReturnType<typeof setTimeout> | undefined;
    const naa = () => { clearTimeout(vent); vent = setTimeout(() => siste.current(), 250); };   // flere endringer på rad blir én henting
    const synlig = () => { if (document.visibilityState === "visible") naa(); };
    const kanal = supabase.channel(`endringer-${household.id}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "endringer", filter: `household_id=eq.${household.id}` }, naa)
      .subscribe();
    document.addEventListener("visibilitychange", synlig);
    window.addEventListener("online", naa);
    return () => {
      clearTimeout(vent); supabase.removeChannel(kanal);
      document.removeEventListener("visibilitychange", synlig); window.removeEventListener("online", naa);
    };
  }, [supabase, household.id]);
}
