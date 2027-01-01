// Lager appikonene av rosa i public/tegn/rose.svg.
// Kjør: node scripts/gen-icons.mjs
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";

const PUBLIC = new URL("../public/", import.meta.url).pathname;
const rose = readFileSync(`${PUBLIC}tegn/rose.svg`, "utf8").match(/<path[^>]*d="([^"]+)"/)[1];

/** andel: hvor mye av flaten rosa fyller. rund: hjørneradius som andel av bredden. */
const svg = (andel, rund) => {
  const s = (512 * andel) / 400, x = (512 - 400 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${512 * rund}" fill="#0f2438"/><path transform="translate(${x} ${x}) scale(${s})" fill="#f6f9fa" d="${rose}"/></svg>`;
};
writeFileSync(`${PUBLIC}logo.svg`, svg(0.8, 0.12));
for (const [navn, px, andel, rund] of [
  ["favicon", 32, 0.94, 0.1], ["heim-180", 180, 0.78, 0], ["heim-192", 192, 0.8, 0.12], ["heim-512", 512, 0.8, 0.12],
  ["heim-192-maskable", 192, 0.64, 0], ["heim-512-maskable", 512, 0.64, 0],
]) await sharp(Buffer.from(svg(andel, rund)), { density: 300 }).resize(px, px).png().toFile(`${PUBLIC}${navn}.png`);
