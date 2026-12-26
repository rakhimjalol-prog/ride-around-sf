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

export function showTicket(root: HTMLElement, event: Incident, resume: () => void) {
  const [title, code] = rules[event.type];
  const crash = event.type === 'collision';
  const total = estimatedTotal(event), count = points(event.type);
  const parking = count === 0 && event.type !== 'gridlock';
  const consequence = crash ? 'DMV may assign a point if you were responsible. Any fine depends on the offense.'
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
      <small>San Francisco &nbsp; / &nbsp; ${code}</small>
      <h2 id="ticket-heading">${title}</h2>
      <div class="ticket-place"><strong></strong><span>${Math.round(event.speed)} mph${crash ? ' at impact' : ''}</span></div>
      <p id="ticket-detail"></p>
      <div class="ticket-effect" id="ticket-effect">
        <div><small>Possible DMV points</small><b>${count} ${count === 1 ? 'point' : 'points'}</b></div>
        <div><small>${parking ? 'Est. SF fine' : 'Est. court total'}</small><b>${total === null ? 'Varies' : '$' + total}</b></div>
        <p>${consequence}</p>
      </div>
    </section>
    <footer>
      <span>${parking ? '2026 San Francisco' : '2026 California'} schedule. Actual penalties may vary.</span>
      <button type="button" autofocus>Resume driving</button>
    </footer>`;
  dialog.querySelector('strong')!.textContent = event.road || 'San Francisco';
  dialog.querySelector('#ticket-detail')!.textContent = event.detail;
  const close = () => { dialog.close(); dialog.remove(); resume(); };
  dialog.querySelector('button')!.onclick = close;
  dialog.oncancel = e => { e.preventDefault(); close(); };
  root.append(dialog);
  dialog.showModal();
}
