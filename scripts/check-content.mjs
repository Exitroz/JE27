// Confirms content/site.ts carries the love story and parents' names exactly as
// written in JE27-Confirmed-Content.md. Run: npm run check:content
import { readFileSync } from "node:fs";

const md = readFileSync("JE27-Confirmed-Content.md", "utf8").replace(/\r\n/g, "\n");
const ts = readFileSync("content/site.ts", "utf8").replace(/\r\n/g, "\n");

const failures = [];

// Story: every paragraph after the "Use the following text verbatim" note.
const section = md.split("## Our Love Story — A Love Beyond Borders")[1];
if (!section) throw new Error("Story heading not found in the confirmed content file.");
const expected = section
  .split("\n\n")
  .map((p) => p.trim())
  .filter(Boolean)
  .slice(1); // drop the instruction paragraph

const block = ts.slice(ts.indexOf("paragraphs: ["));
const actual = [...block.matchAll(/^\s*"((?:[^"\\]|\\.)*)",?$/gm)].map((m) => JSON.parse(`"${m[1]}"`));

if (actual.length !== expected.length) {
  failures.push(`Story has ${actual.length} paragraphs; the confirmed file has ${expected.length}.`);
}
expected.forEach((p, i) => {
  if (actual[i] !== p) failures.push(`Story paragraph ${i + 1} differs from the confirmed text.`);
});

for (const name of [
  "Engr Sylvester Oghenemurokor Oru",
  "Dr Patricia Oghenekevwe Oru",
  "Surv Ejiofor Edward Ezeanaka",
  "Mrs Ifeoma Grace Ezeanaka",
  "Chukwuebuka",
  "Holy Name Catholic Church",
  "2223 34 St SW, Calgary, AB T3E 2W2, Canada",
  "Quality Inn & Conference Centre Calgary - Macleod Trail",
  "4206 Macleod Trl SE, Calgary, AB T2G 2R7, Canada",
  "https://maps.app.goo.gl/cGBn1zMKVjz3tXQ57?g_st=aw",
  "https://maps.app.goo.gl/ovFVtttpzSNqL4a76?g_st=aw",
  "edwardezeanaka@gmail.com",
]) {
  if (!md.includes(name)) failures.push(`"${name}" is not in the confirmed file (check this script).`);
  if (!ts.includes(name)) failures.push(`"${name}" is missing from content/site.ts.`);
}

for (const url of md.match(/https:\/\/www\.google\.com\/maps\/embed\?pb=\S+/g) ?? []) {
  if (!ts.includes(url)) failures.push("A verified map embed URL differs from the confirmed file.");
}

if (failures.length) {
  console.error("Content check FAILED:\n- " + failures.join("\n- "));
  process.exit(1);
}
console.log(`Content check passed: ${expected.length} story paragraphs verbatim, names, addresses and map links match.`);
