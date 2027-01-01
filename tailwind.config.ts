import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        blekk: "var(--blekk)", "blekk-2": "var(--blekk-2)", papir: "var(--papir)", ark: "var(--ark)",
        felt: "var(--felt)", stav: "var(--stav)", plate: "var(--plate)", strek: "var(--strek)", lys: "var(--lys)", hast: "var(--hast)",
      },
      borderRadius: { kant: "3px" },
      fontFamily: { sans: ["var(--font-familjen)", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};
export default config;
