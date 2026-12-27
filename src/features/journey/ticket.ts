import type { Incident, Violation } from './driving';
import { sentences, t, tn } from '../../core/lang';

// Ordinary noncommercial convictions. A collision is a responsibility review,
// not a conviction. See the CA DMV's NOTS guidance and the 2026 court schedule.
const rules: Record<Violation, [string, string]> = {
  speed: [t('Speeding'), 'CVC §22350'],
  red: [t('Red light violation'), 'CVC §21453(a)'],
  stop: [t('Failure to stop'), 'CVC §22450(a)'],
  wrong: [t('Wrong-way driving'), 'CVC §21657'],
  yield: [t('Failure to yield to a pedestrian'), 'CVC §21950(a)'],
  collision: [t('Collision review'), 'CVC §12810'],
  signal: [t('Missing or late signal'), 'CVC §§22107–22108'],
  lane: [t('Unsafe lane change'), 'CVC §22107'],
  uturn: [t('U-turn review'), 'CVC §22102'],
  turnRed: [t('Prohibited turn on red'), 'CVC §21453(b)'],
  priority: [t('Failure to yield at a junction'), 'CVC §21800'],
  following: [t('Following too closely'), 'CVC §21703'],
  gridlock: [t('Blocking an intersection'), 'CVC §22526(a)'],
  walk: [t('Driving on the sidewalk'), 'CVC §21663'],
  bike: [t('Driving in a bike lane'), 'CVC §21209(a)'],
  passing: [t('Unsafe bicycle pass'), 'CVC §21760(c)'],
  solid: [t('Crossing double yellow lines'), 'CVC §21460'],
  reverse: [t('Unsafe backing'), 'CVC §22106'],
  transit: [t('Transit-only lane'), 'CVC §21655.1(a)'],
  restricted: [t('Restricted street'), 'CVC §21461(a)'],
  emergency: [t('Failure to yield to responders'), 'CVC §21806'],
  schoolBus: [t('Passing a stopped school bus'), 'CVC §22454(a)'],
  school: [t('School zone speeding'), 'CVC §22350'],
  passengers: [t('Unsafe pass at a transit stop'), 'CVC §21756'],
  curb: [t('Restricted curb parking'), 'CVC §21458'],
  crosswalk: [t('Parking near a crosswalk'), 'CVC §22500(n)'],
  hill: [t('Hill parking'), 'SF Transportation Code §7.2.35'],
  dark: [t('Headlights required'), 'CVC §24400(b)'],
  fog: [t('Unsafe speed in fog'), 'CVC §22350'],
  reckless: [t('Reckless driving review'), 'CVC §23103'],
  leave: [t('Crash response review'), 'CVC §§20001–2'],
};

// 2026 California Uniform Bail and Penalty Schedules, ordinary infractions.
// Use the same whole mph shown on the ticket for the court schedule bands.
export function estimatedTotal(event: Incident): number | null {
  switch (event.type) {
    case 'hill': return 48;
    case 'curb': return event.curb === 5 ? 518 : event.curb ? 108 : null;
    case 'crosswalk': case 'reckless': case 'leave': case 'fog':
    case 'collision': return null;
    case 'gridlock': return 280;
    case 'schoolBus': return 690;
    case 'emergency':
    case 'red': return 485;
    case 'school':
    case 'speed': {
      const over = Math.round(event.speed) - event.limit;
      return over >= 26 ? 485 : over >= 16 ? 362 : 233;
    }
    default: return 233;
  }
}

export function points(type: Violation) {
  if (['curb','hill','crosswalk','gridlock'].includes(type)) return 0;
  if (type === 'reckless' || type === 'leave') return 2;
  return 1;
}

export const title = (type: Violation) => rules[type][0];

/** Seconds of driving (a ticket on the screen stops the clock): police lights take the map's place this long from the first violation, and once they are gone, none come for QUIET. */
export const LIGHTS = 30, QUIET = 60;
/** Gathers what driving finds into the ticket behind the police lights. Each kind of violation is on it once. */
export class Docket {
  private clock = 0; private since = 0; private open: Incident[] = []; private quiet = -Infinity;
  /** On the ticket: the first of each kind, in the order they happened. */
  get noted(): readonly Incident[] { return this.open; }
  /** The police lights are on. */
  get on() { return this.open.length > 0; }
  /** True: new on the ticket (the first turns the lights on). False: on it already, or in the quiet after the lights, when nothing is noted. */
  add(event: Incident): boolean {
    if (this.clock < this.quiet || this.open.some(o => o.type === event.type)) return false;
    if (!this.open.length) this.since = this.clock;
    this.open.push(event); return true;
  }
  /** Time goes on; true when the lights go off now, and the ticket with them. */
  step(dt: number): boolean {
    this.clock += dt;
    if (!this.open.length || this.clock - this.since < LIGHTS) return false;
    this.open = []; this.quiet = this.clock + QUIET; return true;
  }
  /** Somewhere else all of a sudden (a trip by map): the lights go off, with no quiet after. */
  clear() { this.open = []; }
}

/** One ticket for every violation on it, in the order they happened. */
export function showTicket(root: HTMLElement, list: Incident[], resume: () => void) {
  const one = list.length === 1, event = list[0], crash = list.some(e => e.type === 'collision');
  const count = list.reduce((n, e) => n + points(e.type), 0), totals = list.map(estimatedTotal);
  const known = totals.reduce<number>((s, t) => s + (t ?? 0), 0), varies = totals.includes(null);
  const isParking = (e: Incident) => points(e.type) === 0 && e.type !== 'gridlock';
  const parking = list.every(isParking), mixed = !parking && list.some(isParking);
  const consequence = !one ? sentences(t('Each violation is a separate charge.'), crash && t('DMV may assign a point for the collision if you were responsible.'), parking ? t('Parking and stopping citations can carry fines without DMV points.') : t('Points are possible upon conviction. Court estimates include fees and assessments.'))
    : crash ? t('DMV may assign a point if you were responsible. Any fine depends on the offense.')
    : count === 2 ? t('Two points are possible upon conviction. Charges and penalties depend on the facts.')
    : count === 0 ? t('A parking or stopping citation can carry a fine without DMV points.')
    : t('A point is possible upon conviction. Court estimates include fees and assessments.');
  const dialog = document.createElement('dialog');
  dialog.className = 'j-ticket';
  dialog.setAttribute('aria-labelledby', 'ticket-heading');
  dialog.setAttribute('aria-describedby', 'ticket-detail ticket-effect');
  dialog.innerHTML = `
    <header><span>${t('Training ticket')}</span><span>${t('Driving paused')}</span></header>
    <section>
      <small>San Francisco &nbsp; / &nbsp; ${one ? rules[event.type][1] : tn(list.length, '{n} violation', '{n} violations')}</small>
      <h2 id="ticket-heading">${one ? rules[event.type][0] : tn(list.length, '{n} violation on one ticket', '{n} violations on one ticket')}</h2>
      <div data-detail></div>
      <div class="ticket-effect" id="ticket-effect">
        <div><small>${t('Possible DMV points')}</small><b>${tn(count, '{n} point', '{n} points')}</b></div>
        <div><small>${parking ? one ? t('Est. SF fine') : t('Est. SF fines') : one ? t('Est. court total') : t('Est. court totals')}</small><b>${varies ? known ? t('{amount} + varies', { amount: '$' + known }) : t('Varies') : '$' + known}</b></div>
        <p>${consequence}</p>
      </div>
    </section>
    <footer>
      <span>${parking ? t('2026 San Francisco schedule. Actual penalties may vary.') : mixed ? t('2026 California and San Francisco schedules. Actual penalties may vary.') : t('2026 California schedule. Actual penalties may vary.')}</span>
      <button type="button" autofocus>${t('Resume driving')}</button>
    </footer>`;
  const text = (tag: string, s: string) => { const e = document.createElement(tag); e.textContent = s; return e; };
  const place = (e: Incident) => { const d = document.createElement('div'); d.className = 'ticket-place'; d.append(text('strong', e.road || 'San Francisco'), text('span', e.type === 'collision' ? t('{speed} mph at impact', { speed: Math.round(e.speed) }) : `${Math.round(e.speed)} mph`)); return d; };
  const body = dialog.querySelector('[data-detail]')!;
  if (one) { const p = text('p', event.detail); p.id = 'ticket-detail'; body.replaceWith(place(event), p); }
  else { const l = document.createElement('ol'); l.className = 'ticket-list'; l.id = 'ticket-detail'; for (const e of list) { const li = document.createElement('li'); li.append(text('small', rules[e.type][1]), text('h3', rules[e.type][0]), place(e), text('p', e.detail)); l.append(li); } body.replaceWith(l); }
  const close = () => { dialog.close(); dialog.remove(); resume(); };
  dialog.querySelector('button')!.onclick = close;
  dialog.oncancel = e => { e.preventDefault(); close(); };
  root.append(dialog);
  dialog.showModal();
}
