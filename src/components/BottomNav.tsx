"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useHousehold } from "@/components/HouseholdContext";
import { Tegn } from "@/components/tegn";
import { GUEST_HIDDEN_HREFS } from "@/lib/guest-access";
import { cn } from "@/lib/utils";

const FANER = [
  { href: "/app", navn: "I dag", tegn: "hus" },
  { href: "/app/kalender", navn: "Kalender", tegn: "stav" },
  { href: "/app/maaltider", navn: "Middag", tegn: "gryte" },
  { href: "/app/lister", navn: "Handle", tegn: "nett" },
  { href: "/app/gjoremal", navn: "Gjøremål", tegn: "kost" },
];

export default function BottomNav() {
  const sti = usePathname();
  const { myHouseholdRole } = useHousehold();
  const faner = FANER.filter((f) => myHouseholdRole !== "gjest" || !GUEST_HIDDEN_HREFS.has(f.href));
  return (
    <nav aria-label="Hovedmeny" className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-blekk bg-ark">
      <div className="mx-auto flex max-w-[460px]" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        {faner.map(({ href, navn, tegn }) => {
          const her = href === "/app" ? sti === href : sti.startsWith(href);
          return (
            <Link key={href} href={href} aria-current={her ? "page" : undefined}
              className={cn("flex flex-1 flex-col items-center gap-1 pb-2 pt-2.5", her && "naa-topp")}>
              <Tegn navn={tegn} size={36} />
              <span className={cn("text-[13px] leading-none", her ? "font-bold" : "font-medium")}>{navn}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
