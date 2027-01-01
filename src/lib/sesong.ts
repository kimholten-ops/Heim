// Primstaven hadde to sider. Den ble snudd til sommersida 14. april og til vintersida 14. oktober.
// Appen gjør det samme: samme form, annen farge.
export type Side = "vinter" | "sommer";

export function side(d: Date = new Date()): Side {
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  return md >= 414 && md < 1014 ? "sommer" : "vinter";
}
