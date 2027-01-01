import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { HouseholdProvider, type HouseholdRef, type Member } from "@/components/HouseholdContext";
import BottomNav from "@/components/BottomNav";
import NoHousehold from "@/components/NoHousehold";
import { folkefarge } from "@/lib/folk";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error: profilFeil } = await supabase
    .from("profiles")
    .select("display_name, active_household_id")
    .eq("id", user.id)
    .maybeSingle();

  const { data: myMembers, error: medlemFeil } = await supabase
    .from("members")
    .select("household_id")
    .eq("auth_user_id", user.id);

  const ids = (myMembers ?? []).map((m) => m.household_id);
  const { data: households, error: husFeil } = ids.length
    ? await supabase.from("households").select("id, name").in("id", ids)
    : { data: [] as HouseholdRef[], error: null };
  // Uten svar vet vi ikke om man har en familie. Da vises «Prøv igjen», og ikke «Hva heter familien?».
  if (profilFeil || medlemFeil || husFeil) throw new Error("Fikk ikke hentet familien");

  const myHouseholds: HouseholdRef[] = households ?? [];
  const activeId = profile?.active_household_id ?? null;
  const active = activeId ? myHouseholds.find((h) => h.id === activeId) ?? null : null;
  const meName = profile?.display_name ?? "Meg";

  if (!active) {
    return <NoHousehold meName={meName} />;
  }

  const { data: members, error: folkFeil } = await supabase
    .from("members")
    .select("id, name, color, role, can_login, auth_user_id, household_role")
    .eq("household_id", active.id)
    .order("role").order("created_at");

  if (folkFeil) throw new Error("Fikk ikke hentet familien");

  const me = (members ?? []).find((m) => m.auth_user_id === user.id);
  const myMemberId = me?.id ?? null;
  const myHouseholdRole = me?.household_role ?? "medlem";
  const publicMembers: Member[] = (members ?? []).map(
    // Fargen følger plassen i familien, ikke den gamle fargen i databasen, så alle tåler hvit skrift.
    ({ id, name, role, can_login, household_role }, i) => ({ id, name, color: folkefarge(i), role, can_login, household_role })
  );

  return (
    <HouseholdProvider
      value={{ meName, myMemberId, myHouseholdRole, household: active, members: publicMembers, myHouseholds }}
    >
      <div className="skjerm mx-auto min-h-[100dvh] max-w-[460px] overflow-x-clip pb-[130px]">{children}</div>
      <BottomNav />
    </HouseholdProvider>
  );
}
