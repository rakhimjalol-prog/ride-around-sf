import { inArea } from '../../core/area';
/** The small stories: which are found, which one is near. */
import { json } from '../../core/net'; import { settings } from '../../core/settings'; import { lang } from '../../core/lang';
/** `t` and `s` in the player's language (public/journey/finds.<lang>.json, by the English title); `id` the English title, which is what is kept as found. */
export interface Find { t: string; s: string; x: number; z: number; r: number; found?: boolean; id: string }
/** What one has found and which keys one knows. What one has set lies in core/settings.ts. */ export interface Keep { finds?: string[]; used?: string[] }
export const keep: Keep = (() => { try { return JSON.parse(localStorage.getItem('ridearoundsf') ?? '{}'); } catch { return {}; } })();
export const save = () => { try { localStorage.setItem('ridearoundsf', JSON.stringify({ ...keep, volume: settings.volume, quality: settings.quality || undefined })); } catch { /* private windows */ } };
export class Finds {
  all: Find[] = []; count = 0; private rest = 0; ready: Promise<void>;
  constructor() { const told = lang === 'en' ? Promise.resolve({}) : json(new URL(`journey/finds.${lang}.json`, document.baseURI)).catch(e => { console.error('journey: no stories in', lang, e); return {}; }); this.ready = Promise.all([json(new URL('journey/finds.json', document.baseURI)), told]).then(([l, own]: [Find[], Record<string, [string, string]>]) => { const had = new Set(keep.finds ?? []); this.all = l.filter(f => inArea(f.x, f.z, 1)); for (const f of this.all) { f.id = f.t; const o = own[f.t]; if (o) [f.t, f.s] = o; if (had.has(f.id)) { f.found = true; this.count++; } } }).catch(e => console.error('journey: no finds', e)); }
  /** Call a few times a second. Gives a story when one is near and the last one has had its time. */
  look(dt: number, x: number, z: number): Find | null { this.rest -= dt; if (this.rest > 0) return null; let best: Find | null = null, d = 1; for (const f of this.all) { if (f.found) continue; const q = Math.hypot(f.x - x, f.z - z) / f.r; if (q < d) { d = q; best = f; } } if (!best) return null; best.found = true; this.count++; this.rest = 9; keep.finds = [...new Set([...(keep.finds ?? []), best.id])]; save(); return best; }
  /** The nearest one still to be found. */
  next(x: number, z: number, max = 900): Find | null { let best: Find | null = null, d = max; for (const f of this.all) { if (f.found) continue; const q = Math.hypot(f.x - x, f.z - z); if (q < d) { d = q; best = f; } } return best; }
}
