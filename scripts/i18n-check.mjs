// Vérifie que chaque texte du site a sa traduction dans web/src/locales/*.ts
// Usage : npm run i18n:check
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('web/src');
const files = [
  ...fs.readdirSync(root).filter((f) => /\.tsx?$/.test(f) && f !== 'i18n.tsx').map((f) => path.join(root, f)),
  ...fs.readdirSync(path.join(root, 'pages')).map((f) => path.join(root, 'pages', f))
];
const lit = String.raw`'((?:[^'\\]|\\.)*)'`;
const unesc = (s) => s.replace(/\\'/g, "'").replace(/\\\\/g, '\\');
const keys = new Set();
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(new RegExp(String.raw`\btn\(\s*[^,]+,\s*${lit}\s*,\s*${lit}`, 'g'))) keys.add(`${unesc(m[1])}|${unesc(m[2])}`);
  for (const m of s.matchAll(new RegExp(String.raw`\bt\(\s*${lit}`, 'g'))) keys.add(unesc(m[1]));
}
// Textes traduits à l'affichage : règlement, libellés, mention légale
const rules = fs.readFileSync(path.join(root, 'pages/Rules.tsx'), 'utf8');
const body = rules.slice(rules.indexOf('const SECTIONS'), rules.indexOf('export default'));
for (const m of body.matchAll(new RegExp(lit, 'g'))) if (m[1].length > 2) keys.add(unesc(m[1]));
const fmt = fs.readFileSync(path.join(root, 'format.ts'), 'utf8');
for (const block of fmt.matchAll(/labels\(\{([\s\S]*?)\}\)/g)) for (const m of block[1].matchAll(new RegExp(String.raw`:\s*${lit}`, 'g'))) keys.add(unesc(m[1]));
const cfg = fs.readFileSync(path.join(root, 'site-config.ts'), 'utf8');
keys.add(unesc(cfg.match(new RegExp(String.raw`DISCLAIMER =\s*${lit}`))[1]));

let missing = 0;
for (const lang of ['en', 'es', 'pt', 'ru']) {
  const src = fs.readFileSync(path.join(root, 'locales', `${lang}.ts`), 'utf8');
  const have = new Set([...src.matchAll(/^\s*("(?:[^"\\]|\\.)*"):/gm)].map((m) => JSON.parse(m[1])));
  const absent = [...keys].filter((k) => !have.has(k));
  missing += absent.length;
  console.log(`${lang} : ${absent.length ? `${absent.length} texte(s) sans traduction` : 'complet'}`);
  for (const k of absent) console.log(`   - ${k}`);
}
console.log(`${keys.size} textes au total.`);
process.exit(missing ? 1 : 0);
