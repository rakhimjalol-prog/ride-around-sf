import { settings } from '../../core/settings';
import type { Ctx } from '../../core/types';
import type { Driving } from './driving';
import { lessons, type Practice } from './road-rules';

export function driverPanel(ctx: Ctx, driving: Driving, root: HTMLElement) {
  const panel = document.createElement('div');
  panel.className = 'j-driver';
  panel.innerHTML = `<div class="driver-bar">
    <button data-key="KeyZ" title="Left signal (Z)" aria-label="Left signal">◀ Z</button>
    <button data-key="KeyX" title="Right signal (X)" aria-label="Right signal">X ▶</button>
    <button data-key="KeyH" title="Headlights (H)"></button>
    <button data-key="KeyJ" title="Parking brake (J)">J Park</button>
    <button data-key="KeyK" title="Practice scenarios (K)">Practice ▾</button>
  </div><div class="driver-lessons" hidden></div>
  <button class="driver-note" data-key="KeyI" hidden></button>`;
  const [left,right,lights,park,choose] = panel.querySelectorAll('button');
  const menu = panel.querySelector<HTMLElement>('.driver-lessons')!;
  const hint = panel.querySelector<HTMLButtonElement>('.driver-note')!;
  let info = '', until = 0;
  // Share the page's audio context. Start the optional siren on a user gesture.
  let siren: OscillatorNode | undefined, gain: GainNode | undefined;
  let audio: AudioContext | undefined;
  function dispatch() {
    const page = window as Window & { journeyTitle?: { ac?: AudioContext } };
    if (!page.journeyTitle?.ac && !audio && window.AudioContext) {
      try { audio = new AudioContext(); } catch { return; }
    }
    const ac = page.journeyTitle?.ac ?? audio;
    if (ac?.state === 'suspended') void ac.resume();
    if (!ac || siren) return;
    gain = ac.createGain();
    gain.gain.value = 0;
    siren = ac.createOscillator();
    siren.connect(gain).connect(ac.destination);
    siren.start();
  }
  for (const mode of Object.keys(lessons) as Practice[]) {
    const button = document.createElement('button');
    button.textContent = lessons[mode];
    button.onclick = () => {
      driving.rules.start(mode,ctx);
      if (mode === 'emergency') dispatch();
      menu.hidden = true;
      info = ''; button.blur();
    };
    menu.append(button);
  }
  root.append(panel);
  panel.addEventListener('pointerdown', e => e.stopPropagation());
  panel.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button');
    if (b?.dataset.key) { press(b.dataset.key); b.blur(); }
    e.stopPropagation();
  });
  function press(code: string) {
    const r = ctx.ride;
    switch (code) {
      case 'KeyZ': r.indicator = r.indicator === -1 ? 0 : -1; break;
      case 'KeyX': r.indicator = r.indicator === 1 ? 0 : 1; break;
      case 'KeyH': r.lights = r.lights === 'auto' ? 'on' : r.lights === 'on' ? 'off' : 'auto'; break;
      case 'KeyJ':
        if (Math.abs(r.speed)<.2) r.parked = !r.parked;
        else { info = 'Stop before engaging Park'; until = ctx.time+2; }
        break;
      case 'KeyI':
        if (driving.rules.mustReport) {
          driving.rules.report(ctx);
          info = driving.rules.mustReport ? 'Stop near the crash first' : 'Crash response completed';
          until = ctx.time+2;
        }
        break;
      case 'KeyK':
        if (document.pointerLockElement) document.exitPointerLock();
        menu.hidden = !menu.hidden; break;
      default: return false;
    }
    return true;
  }
  function frame() {
    const r = ctx.ride, rules = driving.rules;
    panel.hidden = !r.car || !!ctx.foot?.on;
    if (ctx.emergency?.active && !siren) dispatch();
    if (siren && gain) {
      if (panel.hidden || !ctx.emergency?.active && (rules.practice !== 'emergency' || ctx.emergency?.passed)) {
        siren.stop(); siren.disconnect(); gain.disconnect(); siren = gain = undefined;
      } else {
        const unit = ctx.emergency;
        const volume = unit?.active && !ctx.paused ? .047/(1+(unit.distance/26)**2) : 0;
        siren.frequency.value = (unit?.passed ? 640 : 720) + 215*Math.sin(ctx.time*5);
        gain.gain.setTargetAtTime(volume*settings.volume*settings.city, gain.context.currentTime, .04);
      }
    }
    if (panel.hidden) { menu.hidden = true; return; }
    panel.classList.toggle('cockpit',r.cockpit);
    const set = (b: HTMLElement, s: string) => { if (b.textContent !== s) b.textContent = s; };
    left.classList.toggle('active',r.indicator === -1);
    right.classList.toggle('active',r.indicator === 1);
    lights.classList.toggle('active',r.headlights);
    park.classList.toggle('active',r.parked);
    choose.classList.toggle('active',rules.practice !== 'off');
    if (!menu.hidden) {
      for (const button of menu.querySelectorAll('button'))
        button.setAttribute('aria-pressed', String(button.textContent === lessons[rules.practice]));
    }
    set(lights,'H ' + (r.lights === 'auto' ? 'Auto' : r.lights === 'on' ? 'On' : 'Off'));
    set(park,r.parked ? 'J Drive' : 'J Park');
    const message = info && until>ctx.time ? info : rules.notice || (r.parked ? 'Parked · A / D turn wheels · J releases' : '');
    hint.hidden = !message || !menu.hidden;
    hint.classList.toggle('urgent',rules.mustReport || !!rules.alert);
    set(hint,message);
  }
  return { press, frame };
}
