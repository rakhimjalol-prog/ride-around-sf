import type { Incident, Violation } from './driving';

// Ordinary noncommercial convictions. A collision is a responsibility review,
// not a conviction. See the CA DMV's NOTS guidance and the 2026 court schedule.
const rules: Record<Violation, [string, string]> = {
  speed: ['Speeding', 'CVC §22350'],
  red: ['Red light violation', 'CVC §21453(a)'],
  stop: ['Failure to stop', 'CVC §22450(a)'],
  wrong: ['Wrong-way driving', 'CVC §21657'],
  yield: ['Failure to yield to a pedestrian', 'CVC §21950(a)'],
  collision: ['Collision review', 'CVC §12810'],
  signal: ['Missing or late signal', 'CVC §§22107–22108'],
  lane: ['Unsafe lane change', 'CVC §22107'],
  uturn: ['U-turn review', 'CVC §22102'],
  turnRed: ['Prohibited turn on red', 'CVC §21453(b)'],
  priority: ['Failure to yield at a junction', 'CVC §21800'],
  following: ['Following too closely', 'CVC §21703'],
  gridlock: ['Blocking an intersection', 'CVC §22526(a)'],
  walk: ['Driving on the sidewalk', 'CVC §21663'],
  bike: ['Driving in a bike lane', 'CVC §21209(a)'],
  passing: ['Unsafe bicycle pass', 'CVC §21760(c)'],
  solid: ['Crossing double yellow lines', 'CVC §21460'],
  reverse: ['Unsafe backing', 'CVC §22106'],
  transit: ['Transit-only lane', 'CVC §21655.1(a)'],
  restricted: ['Restricted street', 'CVC §21461(a)'],
  emergency: ['Failure to yield to responders', 'CVC §21806'],
  schoolBus: ['Passing a stopped school bus', 'CVC §22454(a)'],
  school: ['School zone speeding', 'CVC §22350'],
  passengers: ['Unsafe pass at a transit stop', 'CVC §21756'],
  curb: ['Restricted curb parking', 'CVC §21458'],
  crosswalk: ['Parking near a crosswalk', 'CVC §22500(n)'],
  hill: ['Hill parking', 'SF Transportation Code §7.2.35'],
  dark: ['Headlights required', 'CVC §24400(b)'],
  fog: ['Unsafe speed in fog', 'CVC §22350'],
  reckless: ['Reckless driving review', 'CVC §23103'],
  leave: ['Crash response review', 'CVC §§20001–2'],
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

/** Seconds of driving; a ticket on the screen stops the clock. Violations within TOGETHER of the first one go on one ticket, and a violation is not written again until AGAIN after its last ticket. */
export const TOGETHER = 3, AGAIN = 5;
/** Gathers what driving finds into tickets. */
export class Docket {
  private clock = 0; private due = 0; private open: Incident[] = []; private last = new Map<Violation, number>();
  /** On the ticket being written, the first one first. */
  get noted(): readonly Incident[] { return this.open; }
  /** False: on this ticket already, or on one a moment ago. */
  add(event: Incident): boolean {
    if (this.open.some(o => o.type === event.type) || this.clock - (this.last.get(event.type) ?? -Infinity) < AGAIN) return false;
    if (!this.open.length) this.due = this.clock + TOGETHER;
    this.open.push(event); return true;
  }
  /** Time goes on; the ticket, once it is due. */
  step(dt: number): Incident[] | undefined {
    this.clock += dt;
    if (!this.open.length || this.clock < this.due) return;
    const all = this.open; this.open = []; for (const e of all) this.last.set(e.type, this.clock); return all;
  }
  /** Somewhere else all of a sudden (a trip by map): what was noted is dropped. */
  clear() { this.open = []; }
}

/** One ticket for every violation on it, in the order they happened. */
export function showTicket(root: HTMLElement, list: Incident[], resume: () => void) {
  const one = list.length === 1, event = list[0], crash = list.some(e => e.type === 'collision');
  const count = list.reduce((n, e) => n + points(e.type), 0), totals = list.map(estimatedTotal);
  const known = totals.reduce<number>((s, t) => s + (t ?? 0), 0), varies = totals.includes(null);
  const isParking = (e: Incident) => points(e.type) === 0 && e.type !== 'gridlock';
  const parking = list.every(isParking), mixed = !parking && list.some(isParking);
  const consequence = !one ? `Each violation is a separate charge.${crash ? ' DMV may assign a point for the collision if you were responsible.' : ''} ${parking ? 'Parking and stopping citations can carry fines without DMV points.' : 'Points are possible upon conviction. Court estimates include fees and assessments.'}`
    : crash ? 'DMV may assign a point if you were responsible. Any fine depends on the offense.'
    : count === 2 ? 'Two points are possible upon conviction. Charges and penalties depend on the facts.'
    : count === 0 ? 'A parking or stopping citation can carry a fine without DMV points.'
    : 'A point is possible upon conviction. Court estimates include fees and assessments.';
  const dialog = document.createElement('dialog');
  dialog.className = 'j-ticket';
  dialog.setAttribute('aria-labelledby', 'ticket-heading');
  dialog.setAttribute('aria-describedby', 'ticket-detail ticket-effect');
  dialog.innerHTML = `
    <header><span>Training ticket</span><span>Driving paused</span></header>
    <section>
      <small>San Francisco &nbsp; / &nbsp; ${one ? rules[event.type][1] : `${list.length} violations`}</small>
      <h2 id="ticket-heading">${one ? rules[event.type][0] : `${list.length} violations on one ticket`}</h2>
      <div data-detail></div>
      <div class="ticket-effect" id="ticket-effect">
        <div><small>Possible DMV points</small><b>${count} ${count === 1 ? 'point' : 'points'}</b></div>
        <div><small>${parking ? 'Est. SF fine' : 'Est. court total'}${one ? '' : 's'}</small><b>${varies ? known ? `$${known} + varies` : 'Varies' : '$' + known}</b></div>
        <p>${consequence}</p>
      </div>
    </section>
    <footer>
      <span>${parking ? '2026 San Francisco schedule' : mixed ? '2026 California and San Francisco schedules' : '2026 California schedule'}. Actual penalties may vary.</span>
      <button type="button" autofocus>Resume driving</button>
    </footer>`;
  const text = (tag: string, s: string) => { const e = document.createElement(tag); e.textContent = s; return e; };
  const place = (e: Incident) => { const d = document.createElement('div'); d.className = 'ticket-place'; d.append(text('strong', e.road || 'San Francisco'), text('span', `${Math.round(e.speed)} mph${e.type === 'collision' ? ' at impact' : ''}`)); return d; };
  const body = dialog.querySelector('[data-detail]')!;
  if (one) { const p = text('p', event.detail); p.id = 'ticket-detail'; body.replaceWith(place(event), p); }
  else { const l = document.createElement('ol'); l.className = 'ticket-list'; l.id = 'ticket-detail'; for (const e of list) { const li = document.createElement('li'); li.append(text('small', rules[e.type][1]), text('h3', rules[e.type][0]), place(e), text('p', e.detail)); l.append(li); } body.replaceWith(l); }
  const close = () => { dialog.close(); dialog.remove(); resume(); };
  dialog.querySelector('button')!.onclick = close;
  dialog.oncancel = e => { e.preventDefault(); close(); };
  root.append(dialog);
  dialog.showModal();
}
