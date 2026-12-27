// Checks the game's translations (src/core/lang.ts): every t('...') and tn(n, '...', '...') in src/, and the place
// names in public/journey/places.json, against src/lang/<lang>.json; every story in public/journey/finds.json against
// public/journey/finds.<lang>.json. Says what is missing or does not fit (placeholders, markup). Exit 1 if anything does.
//   node tools/lang.mjs            check all languages
//   node tools/lang.mjs --keys     print every English text to translate, as JSON, with where it is used
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname, LANGS = ['es', 'ru', 'ja', 'zh'];
const files = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(n) ? [p] : []; });

/** A JavaScript string literal's text: quotes off, escapes undone. */
function unquote(q, body) {
  return body.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|n|t|r|\n|.)/g, (_, e, u1, u2, x) =>
    u1 ? String.fromCodePoint(parseInt(u1, 16)) : u2 ? String.fromCharCode(parseInt(u2, 16)) : x ? String.fromCharCode(parseInt(x, 16))
      : e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === '\n' ? '' : e);
}
const LIT = String.raw`('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|\`(?:\\.|[^\`\\])*\`)`;
const T = new RegExp(String.raw`(?<![\w.$])t\(\s*` + LIT, 'g'), TN = new RegExp(String.raw`(?<![\w.$])tn\(\s*[^,()]+(?:\([^()]*\))?(?:\.[\w$]+)*\s*,\s*` + LIT + String.raw`\s*,\s*` + LIT, 'g');
const text = lit => unquote(lit[0], lit.slice(1, -1));

const keys = new Map(), problems = [];
const add = (k, where, plural = false) => { const e = keys.get(k) ?? { where: new Set(), plural: false }; e.where.add(where); e.plural ||= plural; keys.set(k, e); };
for (const f of files(join(ROOT, 'src')).filter(f => !f.endsWith(join('core', 'lang.ts')))) {
  const src = readFileSync(f, 'utf8'), at = relative(ROOT, f);
  for (const m of src.matchAll(T)) { if (m[1][0] === '`' && m[1].includes('${')) problems.push(`${at}: t() with \${...} cannot be looked up; use {name} and vars: ${m[1].slice(0, 70)}`); else add(text(m[1]), at); }
  const read = new Set();
  for (const m of src.matchAll(TN)) { read.add(m.index); for (const l of [m[1], m[2]]) if (l[0] === '`' && l.includes('${')) problems.push(`${at}: tn() with \${...}: ${l.slice(0, 70)}`); add(text(m[2]), at, true); keys.get(text(m[2])).one = text(m[1]); }
  // a tn() this tool cannot read would go untranslated without a word: its count must be a plain name, a.b, f(x) or f(x).y
  if (/from '[./]*core\/lang'/.test(src)) for (const m of src.matchAll(/(?<![\w.$])tn\(/g)) if (!read.has(m.index)) problems.push(`${at}:${src.slice(0, m.index).split('\n').length}: this tn() cannot be read here; give the texts as literals: ${src.slice(m.index, m.index + 70)}`);
}
for (const p of JSON.parse(readFileSync(join(ROOT, 'public/journey/places.json'), 'utf8'))) add(p.n, 'public/journey/places.json');
const stories = JSON.parse(readFileSync(join(ROOT, 'public/journey/finds.json'), 'utf8'));

if (process.argv.includes('--keys')) {
  const out = {}; for (const [k, e] of [...keys].sort((a, b) => a[0].localeCompare(b[0]))) out[k] = { where: [...e.where], ...(e.plural ? { plural: true, one: e.one } : {}) };
  console.log(JSON.stringify(out, null, 1)); process.exit(0);
}

const holes = s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(','), tags = s => [...s.matchAll(/<\/?(\w+)|&\w+;/g)].map(m => m[1] ?? m[0]).sort().join(',');
let missing = 0;
for (const l of LANGS) {
  const p = join(ROOT, `src/lang/${l}.json`), dict = existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  const lack = [...keys.keys()].filter(k => !(k in dict)), extra = Object.keys(dict).filter(k => !keys.has(k));
  for (const [k, v] of Object.entries(dict)) {
    if (!keys.has(k)) continue;
    const forms = typeof v === 'string' ? [v] : v && typeof v.other === 'string' ? Object.values(v) : null;
    if (!forms) { problems.push(`${l}: "${k}" must be text, or plural forms with "other"`); continue; }
    for (const f of forms) {
      if (holes(f) !== holes(k) && !(keys.get(k).plural && holes(f).replace(/(^|,)n(,|$)/, '$1$2').replace(/^,|,$/g, '') === holes(k).replace(/(^|,)n(,|$)/, '$1$2').replace(/^,|,$/g, ''))) problems.push(`${l}: "${k}" has {${holes(k)}}, the translation {${holes(f)}}: ${f}`);
      if (tags(f) !== tags(k)) problems.push(`${l}: "${k}" has markup [${tags(k)}], the translation [${tags(f)}]: ${f}`);
    }
  }
  const sp = join(ROOT, `public/journey/finds.${l}.json`), told = existsSync(sp) ? JSON.parse(readFileSync(sp, 'utf8')) : {};
  const untold = stories.filter(s => !Array.isArray(told[s.t]) || told[s.t].length !== 2);
  missing += lack.length + untold.length;
  console.log(`${l}: ${keys.size - lack.length}/${keys.size} texts${lack.length ? `, missing ${lack.length}` : ''}${extra.length ? `, ${extra.length} no longer used` : ''}; stories ${stories.length - untold.length}/${stories.length}`);
  if (process.argv.includes('-v')) for (const k of lack.slice(0, 40)) console.log(`   missing: ${k}`);
}
// what is said before the game's code runs: the table in index.html, for index.html and journey/early.js (rsfSay)
{
  const page = readFileSync(join(ROOT, 'index.html'), 'utf8'), early = readFileSync(join(ROOT, 'public/journey/early.js'), 'utf8');
  const table = JSON.parse(/W = \((\{.*?\})\)\[l\]/s.exec(page)[1]), said = new Set([...(page + early).matchAll(/(?<![\w.$])S\(('(?:\\.|[^'\\\n])*')\)/g)].map(m => text(m[1])));
  for (const l of LANGS) {
    const w = table[l] ?? {}, lack = [...said].filter(k => !(k in w));
    if (lack.length) { missing += lack.length; console.log(`${l}: index.html's first words lack ${lack.length}: ${lack.slice(0, 3).join(' | ')}`); }
    for (const k of Object.keys(w)) if (!said.has(k)) problems.push(`${l}: index.html's first words: "${k}" is no longer said`);
    for (const k of said) if (w[k] && holes(w[k]) !== holes(k)) problems.push(`${l}: index.html's first words: "${k}" has {${holes(k)}}, the translation: ${w[k]}`);
  }
}
for (const p of problems) console.log('  ' + p);
process.exit(missing || problems.length ? 1 : 0);
