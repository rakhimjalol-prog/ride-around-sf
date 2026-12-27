/**
 * The language of everything the game says: `?lang=` in its address (es, ru, ja, zh: Simplified Chinese), English
 * otherwise. Mirai's page passes its own on (MIRAI.md). The English stays in the code, where it is used: `t('Map')`. Each
 * language has a dictionary from that English to its own words, src/lang/<lang>.json, and the stories theirs,
 * public/journey/finds.<lang>.json. Whatever has no translation yet stays English. `node tools/lang.mjs` finds what is
 * missing. Names of streets, neighborhoods and shops stay English, as on the signs, and so does what is written in the
 * city itself (signs, billboards, the bus); a landmark known by a name of its own in the language takes that name.
 */
export type Lang = 'en' | 'es' | 'ru' | 'ja' | 'zh';
export const LANGS: readonly Lang[] = ['en', 'es', 'ru', 'ja', 'zh'];

/** From an address's ?lang=, or a browser's language tag: es-MX, zh-Hans, ru-RU. */
export const pick = (asked: string | null | undefined): Lang => {
  const k = (asked ?? '').toLowerCase().split(/[-_]/)[0] as Lang;
  return LANGS.includes(k) ? k : 'en';
};
/** Outside a browser (the tools load these modules in Node) there is no address: English. */
export const lang: Lang = pick(typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('lang'));
/** For <html lang>: Japanese and Chinese share characters, drawn differently; this picks the right forms. */
export const tag = lang === 'zh' ? 'zh-Hans' : lang;

/** A plural: by the language's own rules (Russian has one, few and many). */
type Forms = { one?: string; two?: string; few?: string; many?: string; other: string };
let words: Record<string, string | Forms> = {};
let rules: Intl.PluralRules | null = null;

/** Fetches the words for `lang`. main.ts waits for them before any feature starts, so features may translate anywhere. */
export async function loadWords(): Promise<void> {
  document.documentElement.lang = tag;
  if (lang === 'en') return;
  try {
    words = (await import(`../lang/${lang}.json`)).default;
  } catch (e) {
    console.error('lang: no words for', lang, e); // English, then
  }
  rules = new Intl.PluralRules(tag);
}

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;

/** In the player's language. `en` is the English as written here; {name} in it is filled from `vars`. Where one English word means
 *  two things, a note after | tells them apart, for the translators; English never shows it: t('Park|gear'), t('Park|place'). */
export function t(en: string, vars?: Record<string, string | number>): string {
  const w = words[en];
  return fill(w === undefined ? (en.includes('|') ? en.slice(0, en.indexOf('|')) : en) : typeof w === 'string' ? w : w.other, vars);
}

/** With a number, {n}: `one` for 1 in English and `other` for the rest; other languages by their own plural rules. The dictionary keeps it under `other`. */
export function tn(n: number, one: string, other: string, vars?: Record<string, string | number>): string {
  const w = words[other], all = { n, ...vars };
  if (w === undefined) return fill(n === 1 ? one : other, all);
  if (typeof w === 'string') return fill(w, all);
  const form = (rules?.select(n) ?? 'other') as keyof Forms;
  return fill(w[form] ?? w.other, all);
}

/** The address of the game itself again with the language kept, for reloads that build their own address. */
/** Whole sentences one after the other: Japanese and Chinese put no space between them. Empty parts are left out. */
export const sentences = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(lang === 'ja' || lang === 'zh' ? '' : ' ');

/** Items one after the other, without "and": Japanese and Chinese set them apart with 、. */
export const list = (items: (string | false | null | undefined)[]): string => items.filter(Boolean).join(lang === 'ja' || lang === 'zh' ? '\u3001' : ', ');

export const keepLang = (params: URLSearchParams) => {
  if (lang !== 'en') params.set('lang', lang);
  return params;
};
