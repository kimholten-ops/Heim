/** «melk, brød og egg» blir tre varer. Uten komma er det én vare, så «salt og pepper» holder sammen. */
export function delVarer(tekst: string): string[] {
  const biter = tekst.split(/[,\n]/);
  const sist = biter.length > 1 ? biter.pop()!.split(/\s+og\s+/) : [];
  return [...biter, ...sist].map((x) => x.replace(/^\s*og\s+/, "").trim()).filter(Boolean);
}
