import { FILER } from "@/lib/tegn-filer";

// Hver avtale, hvert gjøremål og hver middag får et utskåret tegn, så også de som ikke leser
// kan følge dagen. Tegnet velges av ord i tittelen. Finner vi ingenting, brukes rosa.
export type Slags = "avtale" | "gjoremal" | "middag";

const ORD: [string, RegExp][] = [
  ["tann", /tannl|tannreg|kjeveort/],
  ["stetoskop", /lege|sykehus|helsest|vaksin|fysio|kontrolltime|poliklin/],
  ["saks", /frisør|hårklipp|klippe håret|klipp av hår/],
  ["svommebriller", /svøm|basseng|badeland|badetøy/],
  ["skoyter", /skøyte|hockey|isbane/],
  ["ski", /\bski\b|skitur|skidag|skirenn|skiløype|langrenn|slalåm|alpint|skiskole/],
  ["ball", /fotball|håndball|basket|volleyball|innebandy|ballspill|cup\b|kamp\b|serierunde/],
  ["trompet", /korps|musikkskole|kulturskole|øvelse|konsert|piano|gitar|fiolin|\bkor\b/],
  ["kake", /bursdag|fødselsdag|selskap|feire|jubileum|\bkake/],
  ["gran", /\bjul|juletre|advent|nissefest|lucia/],
  ["telt", /telt|speider|\bleir\b|leirskole|hyttetur|campingtur|overnatting/],
  ["koffert", /reise|ferie|\bfly\b|flytur|pakke kofferten|hotell|togtur/],
  ["buss", /\bbuss/],
  ["sykkel", /sykkel|sykle/],
  ["stovler", /barnehage|regntøy|støvler|turdag|utedag|uteskole|gåtur|skogstur/],
  ["pakke", /(^|\s|jule|bursdags)gave|\bpakke\b|posten|retur/],
  ["bil", /\bbil|hente|kjøre|\bdekk(?!e b)|eu-kontroll|verksted|parkering|bensin|lading/],
  ["sekk", /skole|sfo\b|\baks\b|foreldremøte|utviklingssamtale|klassetur|gymtøy|matpakke|sekk/],
  ["boker", /lekse|bibliotek|\bbøker|\bbok\b|\blese|prøve i|eksamen/],
  ["soppel", /søppel|boss\b|restavfall|papiravfall|plastavfall|matavfall|pant\b|pante|gjenvinning/],
  ["oppvask", /oppvask|dekke bord|rydde av bord|kopper/],
  ["klesvask", /klesvask|klær|vaskemaskin|tørketrom|brette|sengetøy|håndkl|stryke/],
  ["stovsuger", /støvsug/],
  ["kost", /rydde|vaske|feie|\btørke|rengjør|badet\b|gulv|dugnad/],
  ["snoskuffe", /snømåk|måke|snøskuff|\bstrø(?!m)/],
  ["vannkanne", /vanne|plante|blomst|hage|plen|såing/],
  ["hund", /\bhund(?!re)|katt\b|katten|dyrlege|lufte|marsvin|kanin/],
  ["hammer", /snekre|reparer|fikse|skru|montere|male\b|maling|håndverker|rørlegger|elektriker/],
  ["nokkel", /nøkkel|låse/],
  ["konvolutt", /regning|betale|faktura|skjema|søknad|brev|signere|påmelding|melde på/],
  ["nett", /\bhandl|butikk|apotek|\brema\b|\bkiwi\b|\bcoop|\bmeny\b/],
  ["kopp", /kaffe|besøk|farmor|farfar|mormor|morfar|besteforeldre|\bmøte|frokost|kake på jobb/],
];
const MAT: [string, RegExp][] = [
  ["pizza", /pizza/], ["taco", /taco|tortilla|burrito|wrap|enchilad|quesad|lefse/], ["pannekaker", /pannekake|lapper|vaffel|vafler|sveler/],
  ["pasta", /pasta|spag|lasagne|makaroni|nudler|carbonara|bolognese/], ["suppe", /suppe|grøt|betasuppe|lapskaus|fårikål|chili/],
  ["fisk", /fisk|laks|torsk|sei\b|ørret|makrell|sild|reker|sushi|kveite/], ["kylling", /kylling|høne|kalkun|nuggets/],
  ["polse", /pølse|kebab|grill|burger/], ["visp", /egg|omelett/], ["gulrot", /salat|grønnsak|vegetar|rotmos|gulrot|falafel|linse/],
];

const finn = (liste: [string, RegExp][], t: string) => liste.find(([, re]) => re.test(t))?.[0];

/** Navnet på tegnet teksten skal ha, enten tegningen finnes eller ikke. */
export function tegnnavn(tekst: string, slags: Slags = "avtale"): string {
  const t = tekst.toLowerCase();
  if (slags === "middag") return finn(MAT, t) ?? "gryte";
  return finn(ORD, t) ?? (/middag|lage mat/.test(t) ? "gryte" : "rose");
}

export const finnes = (navn: string) => FILER.includes(navn);

export function tegnFor(tekst: string, slags: Slags = "avtale"): string {
  const navn = tegnnavn(tekst, slags);
  return finnes(navn) ? navn : slags === "middag" && finnes("gryte") ? "gryte" : "rose";
}
