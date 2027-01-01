import type { Metadata, Viewport } from "next";
import { Familjen_Grotesk } from "next/font/google";
import { side } from "@/lib/sesong";
import { SpeedInsights } from "@vercel/speed-insights/next";
import "./globals.css";

const familjen = Familjen_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-familjen", display: "swap" });

const BASE_URL = "https://heim-virid.vercel.app";

export const viewport: Viewport = {
  themeColor: "#e3eaee",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: { default: "Heim: familiens avtaler, middager og handleliste", template: "%s | Heim" },
  description: "Felles kalender, middager, handleliste og gjøremål for familien. Med et tegn for alt som skjer, så også de minste kan følge dagen. Gratis og uten reklame.",
  manifest: "/manifest.json",
  metadataBase: new URL(BASE_URL),

  /* Icons */
  icons: {
    icon: [
      { url: "/favicon.png", sizes: "32x32", type: "image/png" },
      { url: "/heim-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      { url: "/heim-180.png", sizes: "180x180", type: "image/png" },
    ],
  },

  /* iOS PWA */
  appleWebApp: {
    capable: true,
    title: "Heim",
    statusBarStyle: "default",
  },

  openGraph: {
    title: "Heim: familiens avtaler, middager og handleliste",
    description: "Felles kalender, middager, handleliste og gjøremål for familien. Med et tegn for alt som skjer, så også de minste kan følge dagen. Gratis og uten reklame.",
    url: BASE_URL,
    siteName: "Heim",
    locale: "no_NO",
    type: "website",
    images: [{ url: "/heim-512.png", width: 512, height: 512, alt: "Heim" }],
  },
  twitter: {
    card: "summary",
    title: "Heim: familiens avtaler, middager og handleliste",
    description: "Felles kalender, middager, handleliste og gjøremål for familien. Med et tegn for alt som skjer, så også de minste kan følge dagen. Gratis og uten reklame.",
    images: ["/heim-512.png"],
  },
  robots: { index: true, follow: true },
};

// Siden bygges på forhånd, så riktig side av staven settes i nettleseren før noe tegnes.
const SNU = `(function(){var d=new Date(),n=(d.getMonth()+1)*100+d.getDate();document.documentElement.dataset.side=n>=414&&n<1014?"sommer":"vinter"})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="nb" data-side={side()} className={familjen.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: SNU }} /></head>
      <body className="font-sans">
        {children}
        <SpeedInsights />
      </body>
    </html>
  );
}
