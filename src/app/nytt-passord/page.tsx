import type { Metadata } from "next";
import { redirect } from "next/navigation";
import NyttPassord from "./NyttPassord";
import { HAR_DATABASE } from "@/lib/oppsett";

export const metadata: Metadata = { title: "Nytt passord", robots: { index: false, follow: false } };

export default function NyttPassordPage() {
  if (!HAR_DATABASE) redirect("/login");
  return <NyttPassord />;
}
