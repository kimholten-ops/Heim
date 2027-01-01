"use client";

import { MapPin } from "lucide-react";
import { useHousehold } from "@/components/HouseholdContext";
import { Stempler } from "@/components/ui";
import { TegnFor } from "@/components/tegn";
import { klokke } from "@/lib/dato";
import type { Hendelse } from "@/lib/hendelser";
import { cn } from "@/lib/utils";

/** Én avtale: når, hva og hvem. «neste» er den familien skal rekke nå. */
export default function Avtalerad({ h, neste, onClick }: { h: Hendelse; neste?: boolean; onClick?: () => void }) {
  const { members } = useHousehold();
  const folk = members.filter((m) => h.event_members.some((x) => x.member_id === m.id));
  const ferdig = !h.all_day && Date.parse(h.end_at) < Date.now();
  return (
    <button type="button" onClick={onClick}
      className={cn("-mx-5 flex w-[calc(100%+40px)] items-center gap-3 px-5 py-2.5 text-left", neste && "naa", ferdig && "text-blekk-2")}>
      <span className="w-[54px] flex-shrink-0 font-bold tabular-nums leading-tight">
        {h.all_day ? <span className="text-[15px]">Hele dagen</span> : <span className="text-[19px]">{klokke(h.start_at)}</span>}
      </span>
      <TegnFor tekst={h.title} size={50} />
      <span className="min-w-0 flex-1">
        <span className="block break-words text-[18px] font-semibold leading-snug">{h.title}</span>
        {(h.location || !h.all_day) && (
          <span className={cn("flex flex-wrap items-center gap-x-3 text-[15px]", neste ? "text-blekk" : "text-blekk-2")}>
            {!h.all_day && <span>til {klokke(h.end_at)}</span>}
            {h.location && <span className="inline-flex items-center gap-1"><MapPin size={14} strokeWidth={2.2} />{h.location}</span>}
          </span>
        )}
      </span>
      {folk.length > 2 && folk.length === members.length ? <span className="font-bold">Alle</span> : <Stempler folk={folk} />}
    </button>
  );
}
