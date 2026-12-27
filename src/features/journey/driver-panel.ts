import { settings } from '../../core/settings';
import type { Ctx } from '../../core/types';
import type { Driving } from './driving';
import { lessons, type Practice } from './road-rules';
import { t } from '../../core/lang';

export function driverPanel(ctx: Ctx, driving: Driving, root: HTMLElement) {
  const panel = document.createElement('div');
  panel.className = 'j-driver';
  // With a keyboard the words and keys (.d-txt); on a touch screen (style.css, .j.touch) the pictures: the signals by the thumbs, Park over Back, lights and drills at the top
  const icon = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const CRASH = icon('<circle cx="8.5" cy="8" r="3"/><path d="M3 19.5c.6-3.1 2.8-5.2 5.5-5.2s4.9 2.1 5.5 5.2"/><circle cx="16.8" cy="9" r="2.4"/><path d="M15.6 14.4c2.6-.5 4.8 1.4 5.4 5.1"/>');
  panel.innerHTML = `<div class="driver-bar">
    <button class="d-signal" data-key="KeyZ" title="${t('Left signal (Z)')}" aria-label="${t('Left signal')}">${icon('<path d="M10.5 4.5 3 12l7.5 7.5V15.2H21V8.8H10.5Z"/>')}<span class="d-txt">◀ Z</span></button>
    <button class="d-signal d-right" data-key="KeyX" title="${t('Right signal (X)')}" aria-label="${t('Right signal')}">${icon('<path d="M13.5 4.5 21 12l-7.5 7.5V15.2H3V8.8h10.5Z"/>')}<span class="d-txt">X ▶</span></button>
    <button class="d-lights" data-key="KeyH" title="${t('Headlights (H)')}">${icon('<path d="M13.5 5.5c4 0 7 2.9 7 6.5s-3 6.5-7 6.5c-1.4 0-2-1-2-6.5s.6-6.5 2-6.5Z"/><path d="M3.5 8.5h5M3.5 12h5M3.5 15.5h5"/>')}<span class="d-txt"></span><small></small></button>
    <button class="d-park" data-key="KeyJ" title="${t('Parking brake (J)')}" aria-label="${t('Parking brake')}"><span class="d-txt">J ${t('Park|gear')}</span><b>${t('Park|gear')}</b></button>
    <button class="d-drills" data-key="KeyK" title="${t('Practice scenarios (K)')}" aria-label="${t('Practice scenarios')}">${icon('<path d="M12 3.5 7.2 19h9.6L12 3.5Z"/><path d="M4.5 19.5h15M9.4 12.2h5.2M8.3 15.8h7.4"/>')}<span class="d-txt">${t('Practice')} ▾</span><small>${t('Practice')}</small></button>
  </div><div class="driver-lessons" hidden></div>
  <button class="driver-note" data-key="KeyI" hidden></button>`;
  const [left,right,lights,park,choose] = panel.querySelectorAll('button');
  const lightsText = lights.querySelector<HTMLElement>('.d-txt')!, lightsTag = lights.querySelector('small')!, parkText = park.querySelector<HTMLElement>('.d-txt')!;
  const menu = panel.querySelector<HTMLElement>('.driver-lessons')!;
  const hint = panel.querySelector<HTMLButtonElement>('.driver-note')!;
  let info = '', until = 0, inCar = false, touched = -1e9;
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
  // A touch acts when it lands: with the other thumb on Go, iOS makes no click of a second finger's tap
  panel.addEventListener('pointerdown', e => {
    e.stopPropagation();
    const b = (e.target as HTMLElement).closest('button');
    if (e.pointerType === 'mouse' || !b?.dataset.key) return;
    e.preventDefault(); touched = performance.now(); press(b.dataset.key);
  });
  panel.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest('button');
    if (b?.dataset.key && performance.now() - touched > 700) { press(b.dataset.key); b.blur(); }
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
        else { info = t('Stop before engaging Park'); until = ctx.time+2; }
        break;
      case 'KeyI':
        if (driving.rules.mustReport) {
          driving.rules.report(ctx);
          info = driving.rules.mustReport ? t('Stop near the crash first') : t('Crash response completed');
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
    // .drive on the game's root: phones then hide the scooter's pads (style.css)
    const game = root.parentElement, touch = !!game?.classList.contains('touch');
    if (inCar !== !panel.hidden) { inCar = !panel.hidden; game?.classList.toggle('drive', inCar); }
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
    const mode = r.lights === 'auto' ? t('Auto') : r.lights === 'on' ? t('On') : t('Off'), named = t('Headlights: {mode}', { mode });
    set(lightsText,'H ' + mode); set(lightsTag,mode);
    if (lights.getAttribute('aria-label') !== named) lights.setAttribute('aria-label',named);
    set(parkText,'J ' + (r.parked ? t('Drive') : t('Park|gear'))); park.setAttribute('aria-pressed',String(r.parked));
    const message = info && until>ctx.time ? info : rules.notice || (r.parked ? (touch ? t('Parked · tap Park to drive') : t('Parked · A / D turn wheels · J releases')) : '');
    hint.hidden = !message || !menu.hidden;
    hint.classList.toggle('urgent',rules.mustReport || !!rules.alert);
    // After a crash a touch screen has no I: the note becomes a button that says what it does, and what to do first
    const crash = touch && rules.mustReport && message === rules.notice, stopped = Math.abs(r.speed) < .1;
    hint.classList.toggle('crash',crash); hint.classList.toggle('ready',crash && stopped);
    if (crash) say(CRASH + `<b>${t('Exchange info &amp; help')}</b><span>${stopped ? t('Crash · tap to help and exchange info') : t('Crash · stop the car first')}</span>`);
    else say(message.replace(/&/g,'&amp;').replace(/</g,'&lt;'));
    const label = crash ? t('Exchange information and help after the crash') : null;
    if (hint.getAttribute('aria-label') !== label) { if (label) hint.setAttribute('aria-label',label); else hint.removeAttribute('aria-label'); }
  }
  let said = '';
  function say(html: string) { if (said !== html) { said = html; hint.innerHTML = html; } }
  return { press, frame };
}
