import type { MetadataRoute } from "next";
import { ADRESSE, KLAR_FOR_ALLE } from "@/lib/oppsett";

// Sidene har «noindex» til appen er klar. Robotene må få lese dem for å se det.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/app/" }, ...(KLAR_FOR_ALLE ? { sitemap: `${ADRESSE}/sitemap.xml` } : {}) };
}
