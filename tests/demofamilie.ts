// Familien Ugleberg er oppdiktet. Navn, avtaler og oppskrifter er funnet på til testing.
// Ekte familiedata skal aldri inn i tester, i repoet eller til språkmodeller som prøver ut appen.
import type { BriefingEvent, BriefingTodo } from "@/lib/daily-briefing";
import type { Ingredient } from "@/lib/ingredients";
import type { TodoRotation } from "@/lib/rotations";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const HUSHOLDNING = { id: id(1), name: "Familien Ugleberg" };

export const MEDLEMMER = {
  turid: { id: id(11), display_name: "Turid", role: "adult" },
  ragnar: { id: id(12), display_name: "Ragnar", role: "adult" },
  pernille: { id: id(13), display_name: "Pernille", role: "child" },
  sander: { id: id(14), display_name: "Sander", role: "child" },
  solveig: { id: id(15), display_name: "Solveig", role: "guest" },
} as const;

// Testene later som det er mandag 1. februar 2027 kl. 07.15 i Norge.
export const NAA = new Date("2027-02-01T07:15:00+01:00");

export const HENDELSER: BriefingEvent[] = [
  { title: "Foreldremøte", start_at: "2027-02-01T17:30:00.000Z", all_day: false },
  { title: "Tannlege for Sander", start_at: "2027-02-01T08:00:00.000Z", all_day: false },
];

export const GJOREMAL: BriefingTodo[] = [
  { title: "Levere bøker på biblioteket", due_date: "2027-02-01" },
  { title: "Bestille skiundertøy", due_date: "2027-02-01" },
];

export const ROTASJON: TodoRotation = {
  id: id(31),
  household_id: HUSHOLDNING.id,
  todo_list_id: id(21),
  title: "Tømme oppvaskmaskinen",
  member_order: [MEDLEMMER.turid.id, MEDLEMMER.ragnar.id, MEDLEMMER.pernille.id],
  current_index: 0,
  frequency: "daily",
  next_due: "2027-01-30",
  active: true,
  created_by: MEDLEMMER.turid.id,
  created_at: "2027-01-01T08:00:00.000Z",
};

export const MIDDAGER: { dag: string; tittel: string; ingredienser: Ingredient[] }[] = [
  {
    dag: "2027-02-01",
    tittel: "Fiskegrateng",
    ingredienser: [
      { name: "Torsk", amount: "600", unit: "g" },
      { name: "Melk", amount: "4", unit: "dl" },
      { name: "Makaroni", amount: "200", unit: "g" },
    ],
  },
  {
    dag: "2027-02-02",
    tittel: "Pannekaker",
    ingredienser: [
      { name: "melk", amount: "5,5", unit: "dl" },
      { name: "Egg", amount: "4", unit: "stk" },
      { name: "Salt" },
    ],
  },
];

// Slik ser et skriv fra skolen ofte ut når det limes inn.
export const SKOLESKRIV = `Hei alle sammen!

Mandag:
Svømming kl. 09.00-10.30
Husk badetøy

Foreldremøte 11. februar kl 18 på Ugleåsen skole
Skidag 15.02.2027 Sted: Lysløypa`;
