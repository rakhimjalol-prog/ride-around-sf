import type { Ctx } from '../../core/types';
import type { Edge, Spot } from '../../core/graph';
import { MPH } from '../../core/ride';
import { light, RED } from '../furniture/signals';
import { RoadRules } from './road-rules';
import { sentences, t } from '../../core/lang';
import limits from './limits.json';

const streets: Record<string, number[][]> = limits;
type Limit = { mph: number; source: string; /** The source is an estimate (the sign says EST.); the source itself is in the player's language. */ estimate?: boolean };
const city = { mph: 25, source: t('City estimate'), estimate: true };
const bridge = { mph: 45, source: t('Bridge') };
const alley = { mph: 15, source: t('Alley estimate'), estimate: true };
const schoolZone = { mph: 20, source: t('School practice') };

// Match by street name and the nearest segment in map metres. Graph IDs
// change when the production build reindexes the northern part of the city.
export function speedLimit(p: Spot): Limit | null {
  const e = p.edge;
  if (e.name === 'Golden Gate Bridge') return bridge;
  const candidates = streets[e.name.toUpperCase()];
  let best = 14 ** 2, mph = 0;
  if (candidates) for (const line of candidates) {
    for (let i = 3; i < line.length; i += 2) {
      const x = p.x - line[i-2], z = p.z - line[i-1];
      const u = line[i] - line[i-2], v = line[i+1] - line[i-1], l = u*u + v*v;
      if (!l || (p.dx*u + p.dz*v) ** 2 < .6*l) continue;
      const t = Math.max(0, Math.min(1, (x*u + z*v) / l));
      const d = (x - t*u) ** 2 + (z - t*v) ** 2;
      if (d < best) { best = d; mph = line[0]; }
    }
  }
  if (mph) return { mph, source: 'DataSF' };
  if (/ Alley$/i.test(e.name)) return alley;
  return e.name && /^(primary|secondary|tertiary|residential|living_street|unclassified)$/.test(e.cls) ? city : null;
}

export type Violation = 'speed' | 'red' | 'stop' | 'wrong' | 'yield' | 'collision'
  | 'signal' | 'lane' | 'uturn' | 'turnRed' | 'priority' | 'following' | 'gridlock' | 'walk' | 'bike' | 'passing' | 'solid' | 'reverse'
  | 'transit' | 'restricted' | 'emergency' | 'schoolBus' | 'school' | 'passengers' | 'curb' | 'crosswalk' | 'hill' | 'dark' | 'fog' | 'reckless' | 'leave';
export type Incident = { road: string; detail: string; speed: number; curb?: number } & (
  { type: 'speed' | 'school'; limit: number } | { type: Exclude<Violation, 'speed' | 'school'> }
);
interface Approach {
  node: number; edge: Edge; gap: number; stopped: boolean; entered: boolean;
  dx: number; dz: number; setback: number; prohibited: boolean;
}

export class Driving {
  rules = new RoadRules();
  limit: Limit | null = null;
  private sample = 0;
  private lastOdo = -1;
  private approach?: Approach;
  private pending?: Approach;
  private speeding = false;
  private wrong = false;
  private wrongDistance = 0;
  private crossing = false;
  private road = '';
  private active = false;

  constructor(private signal = light) {}

  private reset() {
    this.limit = null;
    this.rules = new RoadRules();
    this.approach = this.pending = undefined;
    this.wrong = this.speeding = this.crossing = false;
    this.wrongDistance = this.sample = 0;
    this.road = '';
  }

  step(dt: number, ctx: Ctx): Incident | undefined {
    const r = ctx.ride;
    if (!r.car || !r.hatch || r.locked || ctx.foot?.on) { if (this.active) { ctx.schoolBus?.clear(); ctx.emergency?.clear(); } this.active = false; this.limit = null; return; }
    if (!this.active || r.odo < this.lastOdo || r.odo - this.lastOdo > 5) {
      ctx.schoolBus?.clear(); ctx.emergency?.clear(); this.reset(); r.practiceFog = false; this.active = true; this.lastOdo = r.odo;
    }
    const impact = r.carImpact;
    if (impact) {
      this.rules.impact(ctx, impact.kind);
      const target = impact.kind === 'person' ? t('Your car struck a pedestrian.') : impact.kind === 'bicycle' ? t('Your car struck a cyclist.') : impact.kind === 'car' ? t('Your car struck another vehicle.') : t('Your car struck an obstacle.');
      return { type: 'collision', road: this.road, speed: impact.speed * MPH, detail: sentences(target, this.rules.mustReport ? typeof document !== 'undefined' && document.querySelector('.j.touch') ? t('Stop and tap Exchange info & help to simulate helping and exchanging information before leaving.') : t('Stop and press I to simulate helping and exchanging information before leaving.') : t('Stop and check for injuries and damage.')) };
    }
    // Sample at 30 Hz. Even at top speed the car moves just over a metre per sample.
    this.sample -= dt;
    if (this.sample > 1e-8) return;
    this.sample = 1/30;
    const travelled = Math.max(0, r.odo - this.lastOdo);
    this.lastOdo = r.odo;
    const { graph: g } = ctx, f = r.forward, speed = Math.abs(r.speed) * MPH;
    const p = g.nearest(r.x, r.z, 22, e => e.ride && e.cls !== 'cycleway' && e.cls !== 'path' && e.cls !== 'pedestrian');
    const road = p && p.dist <= Math.max(p.edge.wl, p.edge.wr, 3) + 1 &&
      (!p.edge.bridge || Math.abs(g.level(p.edge, p.s) - r.y) < 4) ? p : null;
    this.road = road?.edge.name || '';
    this.limit = road && speedLimit(road);
    const extra = this.rules.sample(ctx, road, 1/30, travelled);
    if (this.rules.school && (!this.limit || this.limit.mph >= 20)) this.limit = schoolZone;
    const issue = (type: 'yield' | 'wrong', detail: string, street = this.road): Incident => ({ type, road: street, speed, detail });

    // Only crossing pedestrians whose path intersects the front of this car.
    // A person on the adjacent pavement or walking away is not a conflict.
    let conflict = false;
    if (r.speed > .1) for (const person of ctx.world.moving) {
      if (person.kind !== 'person' || !('crossing' in person) || !person.crossing || Math.abs((person.y ?? r.y) - r.y) > 2) continue;
      const x = person.x - r.x, z = person.z - r.z;
      const ahead = x*f.x + z*f.z - r.hatch.len / 2;
      if (ahead < 0 || ahead > 1.6) continue;
      const side = z*f.x - x*f.z, walker = person as typeof person & { vx: number; vz: number };
      const future = side + (walker.vz*f.x - walker.vx*f.z) * Math.min(1, ahead/r.speed);
      if (Math.min(Math.abs(side), Math.abs(future)) < r.hatch.wide/2 + .55) { conflict = true; break; }
    }
    if (conflict && !this.crossing) {
      this.crossing = true;
      return issue('yield', t('You drove into the path of a pedestrian crossing the street. Yield until the path is clear.'));
    }
    if (!conflict && r.speed > 0) this.crossing = false;

    const entry = this.intersection(ctx, road);
    if (entry) return entry;
    if (extra) return extra;
    const alignment = road ? road.dx*f.x + road.dz*f.z : 0;
    const against = road?.edge.oneway && alignment < -.75 && r.speed > 0;
    if (against) this.wrongDistance += travelled;
    else if (r.speed > 0) this.wrongDistance = 0;
    if (this.wrongDistance >= 3 && !this.wrong) {
      this.wrong = true;
      return issue('wrong', t('You drove against the designated direction of a one-way street. Return to a legal direction when safe.'));
    }
    if (road && (!road.edge.oneway || alignment > .5)) this.wrong = false;

    // One notice per continuous speeding episode, even over graph seams.
    if (this.limit && speed <= this.limit.mph) this.speeding = false;
    if (this.limit && !this.speeding && speed >= this.limit.mph + 5) {
      this.speeding = true;
      return { type: this.limit === schoolZone ? 'school' : 'speed', road: this.road, speed, limit: this.limit.mph,
        detail: t('{speed} mph in a {limit} mph zone ({source}). Slow down to the limit or a safe lower speed.', { speed: Math.round(speed), limit: this.limit.mph, source: this.limit.source }) };
    }
  }

  private intersection(ctx: Ctx, p: Spot | null): Incident | undefined {
    const r = ctx.ride, g = ctx.graph, f = r.forward;
    const red = (a: Approach): Incident => ({ type: 'red', road: a.edge.name, speed: r.speed * MPH,
      detail: a.stopped ? t('You continued through the intersection on red after stopping. Wait for a permitted signal.') :
        t('You entered on red without stopping. Stop before the crosswalk, even when a turn on red is permitted.') });
    // A complete stop on circular red can precede a legal turn. Wait to see
    // whether the driver goes straight or turns instead of citing the stop.
    const a = this.pending;
    if (a) {
      const forward = (r.x - g.nx[a.node])*a.dx + (r.z - g.nz[a.node])*a.dz;
      const turn = a.dx*f.z - a.dz*f.x;
      if (r.speed >= 0 && (a.prohibited && Math.abs(turn) > .55 || turn < -.55 && (!a.edge.oneway || p && !p.edge.oneway))) {
        this.pending = undefined;
        return { type: 'turnRed', road: a.edge.name, speed: Math.abs(r.speed) * MPH,
          detail: t('This turn was not permitted on red. Wait for a permitted signal and yield before turning.') };
      }
      if (r.speed < 0 || turn > .55 || (turn < -.55 && a.edge.oneway && p?.edge.oneway && p.edge !== a.edge)) this.pending = undefined;
      else if (forward > 2 || Math.hypot(r.x - g.nx[a.node], r.z - g.nz[a.node]) > a.setback + 6) {
        this.pending = undefined;
        return red(a);
      }
    }
    if (!p || r.speed < 0) { this.approach = undefined; return; }
    const e = p.edge, dot = p.dx*f.x + p.dz*f.z, along = dot > 0;
    const node = along ? e.b : e.a, ctrl = g.ctl[node];
    if (!ctrl || Math.abs(dot) < .6 || (!along && e.oneway)) { this.approach = undefined; return; }
    // Approximate the painted line with the junction setback from x_ground.py.
    const setback = Math.max(2, along ? e.sb : e.sa) + 1.9;
    const gap = (along ? e.len - p.s : p.s) - setback - r.hatch!.len/2;
    if (gap > 15) { this.approach = undefined; return; }
    let gate = this.approach;
    if (!gate || gate.node !== node || gate.edge !== e) {
      this.approach = gate = { node, edge: e, gap, stopped: false, entered: gap < 0,
        dx: along ? p.dx : -p.dx, dz: along ? p.dz : -p.dz, setback, prohibited: this.rules.noTurn };
    }
    if (gap >= -.45 && gap <= 7 && r.speed < .035) gate.stopped = true;
    const crossing = !gate.entered && gate.gap >= -.45 && gap < -.45;
    gate.gap = gap;
    if (!crossing) return;
    gate.entered = true;
    if (ctrl === 1 && !gate.stopped) return { type: 'stop', road: e.name, speed: r.speed * MPH,
      detail: t('You passed a stop sign without a complete stop. Stop before the line and yield before proceeding.') };
    if (ctrl === 2 && this.signal(node, e.id, ctx.time, g) === RED) {
      if (!gate.stopped) return red(gate);
      gate.prohibited = this.rules.noTurn;
      this.pending = gate;
    }
  }
}
