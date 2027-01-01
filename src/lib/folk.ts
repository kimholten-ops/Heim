// Trykkfarger for familien. Alle tåler hvit skrift (over 5,9:1).
export const FOLKEFARGER = ["#a8322a", "#2f5b9c", "#8a5a00", "#1d6f68", "#74406b", "#4d6b1e"];
export const folkefarge = (i: number) => FOLKEFARGER[i % FOLKEFARGER.length];
export const fornavn = (navn: string) => navn.trim().split(/\s+/)[0] || navn;
