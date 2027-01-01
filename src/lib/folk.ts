// Trykkfarger for familien. Alle tåler hvit skrift (over 6,5:1) og står på alle bakgrunnene i appen.
export const FOLKEFARGER = ["#8c3b2e", "#3f5873", "#75551a", "#2f6366", "#6a4a6e", "#48624a"];
export const folkefarge = (i: number) => FOLKEFARGER[i % FOLKEFARGER.length];
export const fornavn = (navn: string) => navn.trim().split(/\s+/)[0] || navn;
