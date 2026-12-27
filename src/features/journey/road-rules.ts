import type { Ctx } from '../../core/types';
import type { Spot } from '../../core/graph';
import { motorLanes } from '../../core/lanes';
import { WALK } from '../../core/tile';
import { MPH } from '../../core/ride';
import type { Incident, Violation } from './driving';
import { t } from '../../core/lang';

// SFMTA Directive 6169, item 3. Restrictions are approach-specific.
// The downtown street grid is rotated slightly from cardinal directions.
const restrictedTurns: Record<string, Record<string,string>> = {
  'Hyde Street': { 'McAllister Street': 'S', 'Turk Street': 'S' },
  'McAllister Street': { 'Hyde Street': 'E' },
  'Jones Street': { 'Turk Street': 'S', 'Ellis Street': 'S', 'Eddy Street': 'S' },
  'Leavenworth Street': { 'Turk Street': 'N' },
  'Turk Street': { 'Leavenworth Street': 'W' },
  'Ellis Street': { 'Jones Street': 'EW' },
};
function signed(c: Ctx, p: Spot, along: boolean) {
  const node = along ? p.edge.b : p.edge.a, street = restrictedTurns[p.edge.name];
  if (!street || c.graph.ctl[node] !== 2) return false;
  const dx = along ? p.dx : -p.dx, dz = along ? p.dz : -p.dz;
  const dir = Math.abs(dx)>Math.abs(dz) ? (dx>0 ? 'E' : 'W') : (dz>0 ? 'S' : 'N');
  return c.graph.out[node].some(id => street[c.graph.edges[id].name]?.includes(dir));
}

// Same segment records and colours used by the ground shader, copied by
// ground/build.ts. Distances are measured to the segment, not its midpoint.
export function paintAt(c: Ctx) {
  const r = c.ride, f = r.forward, a = c.world.slot?.(r.x, r.z)?.data?.roadPaint;
  let curb = 0, bike = false, transit = false, yellow = false, school = false, crosswalk = false;
  if (a && !r.deck) for (let i = 0; i < a.length; i += 7) {
    const type = a[i], colour = a[i+1], width = a[i+2], x = a[i+3], z = a[i+4];
    const dx = a[i+5]-x, dz = a[i+6]-z, len = Math.hypot(dx,dz);
    if (!len) continue;
    const u = Math.min(1, Math.max(0, ((r.x-x)*dx + (r.z-z)*dz)/(len*len)));
    const vx = x + dx*u - r.x, vz = z + dz*u - r.z;
    const d = Math.hypot(vx,vz), ahead = vx*f.x + vz*f.z, dot = (dx*f.x + dz*f.z)/len;
    if (type === 41 && d < 2.1 && Math.abs(dot) > .8) curb = colour;
    if (type === 2 && d < .65) yellow = true;
    if (type === 4 && (colour & 31) === 13 && d < 45 && dot > .85 && Math.abs(vz*f.x-vx*f.z) < 5) school = true;
    if (type === 4 && (colour & 31) === 0 && d < 1.5 && dot > .85) bike = true;
    if (type !== 1) continue;
    if (Math.abs(dot) > .8 && d <= width) {
      if (colour === 2) bike = true;
      if (colour === 3) transit = true;
    }
    // Approach side of a broad transverse painted crosswalk.
    if (colour <= 1 && Math.abs(dot) < .45 && ahead > 0 && ahead - width - r.hatch!.len/2 < 6.096 &&
        Math.abs(vz*f.x-vx*f.z) < 2) crosswalk = true;
  }
  return { curb, bike, transit, yellow, school, crosswalk };
}

type Car = { x: number; y?: number; z: number; kind: string; yaw: number; speed: number;
  len: number; wide?: number; state?: number; island?: boolean; open?: number };
type Check = Exclude<Violation, 'speed' | 'school'>;
export type Practice = 'off' | 'bus' | 'emergency' | 'fog' | 'school' | 'red';
export const lessons: Record<Practice,string> = { off: t('Free drive'), bus: t('School bus'), emergency: t('Emergency'), fog: t('Dense fog'), school: t('School zone'), red: t('No turn on red') };

export class RoadRules {
  practice: Practice = 'off';
  notice = '';
  noTurn = false;
  school = false;
  get alert() { return this.flashing; }
  private flashing = false;
  private freeDistance = 0;
  private responding = false;
  private parkedAt = -1;
  private previousLane?: { id: number; lane: number; direction: boolean };
  private lastSignal = 0;
  private signalStart = 0;
  private signalYaw = 0;
  private origin?: { dx: number; dz: number; odo: number; name: string; junction: boolean; approach?: number };
  private seen = new Set<Check>();
  private yellowSide = 0;
  private crossedAt = -1;
  private bikeStart = -1;
  private busStart = -1;
  private lastBike = -100;
  private lastBus = -100;
  private lastSchool = -100;
  private timers = new Map<string,number>();
  private crash?: { x: number; z: number };
  private lastConflict = -100;
  private inConflict = false;
  private danger = 0;
  private parkedChecks = new Set<Check>();

  start(mode: Practice, c: Ctx) {
    this.practice = mode;
    this.freeDistance = 0; this.responding = false;
    this.flashing = false;
    c.schoolBus?.start(mode === 'bus');
    c.emergency?.clear();
    this.timers.delete('fog');
    this.notice = '';
    c.ride.practiceFog = mode === 'fog';
  }

  impact(c: Ctx, kind: string) {
    const r = c.ride;
    if (kind === 'car' || kind === 'person' || kind === 'bicycle') this.crash = { x:r.x, z:r.z };
  }
  get mustReport() { return !!this.crash; }
  report(c: Ctx) {
    if (this.crash && Math.abs(c.ride.speed) < .1 && Math.hypot(c.ride.x-this.crash.x,c.ride.z-this.crash.z) < 20) this.crash = undefined;
  }
  private duration(key: string, on: boolean, dt: number) {
    const value = on ? (this.timers.get(key) ?? 0) + dt : 0;
    this.timers.set(key,value);
    return value;
  }

  sample(c: Ctx, p: Spot | null, dt: number, travel: number): Incident | undefined {
    const r = c.ride, f = r.forward, e = p?.edge, speed = Math.abs(r.speed)*MPH;
    const moving = r.speed > .25, along = !p || p.dx*f.x+p.dz*f.z >= 0;
    const side = (p?.side ?? 0)*(along ? 1 : -1);
    const remaining = p && e ? (along ? e.len-p.s : p.s) : Infinity;
    const junction = (node: number) => !c.graph.out || c.graph.ctl[node] || c.graph.out[node].length>2;
    const near = !!(p && e && (p.s < e.sa+3 && junction(e.a) || e.len-p.s < e.sb+3 && junction(e.b)));
    const mark = paintAt(c);
    const active = new Set<Check>();
    let incident: Incident | undefined;
    const flag = (type: Check, detail: string) => {
      active.add(type);
      if (!incident && !this.seen.has(type)) incident = { type, speed, detail, road: e?.name ?? '', curb: type === 'curb' ? mark.curb : undefined };
    };
    this.notice = '';
    if (this.crash) {
      this.notice = t('Stop nearby · Exchange info & help [I]');
      if (Math.hypot(r.x-this.crash.x,r.z-this.crash.z) > 20) {
        flag('leave',t('You left without completing the crash response. Stop safely, help anyone injured and exchange information.'));
        this.crash = undefined;
      }
    }
    if (mark.school) this.lastSchool = r.odo;
    this.school = this.practice === 'school' || r.odo-this.lastSchool < 35;
    this.noTurn = this.practice === 'red' || !!(p && remaining<52 && signed(c,p,along));
    if (this.noTurn && this.practice !== 'red') this.notice ||= t('No turn on red · Next signal');
    // Space free-drive calls apart and never dispatch through a school stop.
    if (this.practice === 'off' && c.emergency && !this.responding) {
      if (moving) this.freeDistance+=travel;
      if (this.freeDistance>=1200 && !near && !this.school && !c.schoolBus?.stop && r.speed>2 && r.speed<11) {
        this.responding=true;
        this.freeDistance=0;
        c.emergency.clear();
      }
    }
    if (c.schoolBus && (this.practice === 'bus' || this.practice === 'off' && !this.responding)) {
      const passed = c.schoolBus.step(dt,this.practice === 'bus');
      this.flashing = c.schoolBus.red;
      this.notice ||= c.schoolBus.message;
      if (passed) flag('schoolBus',t('You passed a stopped school bus with flashing red lights. Stop before reaching the bus and wait until the red lights go out.'));
    } else if ((this.practice === 'emergency' || this.responding) && c.emergency) {
      const failed = c.emergency.step(dt);
      this.flashing = c.emergency.active && !c.emergency.passed;
      if (this.responding && !c.emergency.active) {
        this.responding=false;
        c.emergency.clear();
      } else this.notice ||= c.emergency.message;
      if (failed) flag('emergency',t('You did not pull right and remain stopped for the ambulance. Clear the intersection and wait at the right edge until it passes.'));
    } else if (this.noTurn) this.notice ||= t('Practice sign · No turn on red');
    if (this.school) this.notice ||= t('School zone · Practice limit in effect');
    if (this.practice === 'fog') this.notice ||= t('Dense fog · Low beams · Reduce speed');
    if (this.duration('dark', speed > 1 && !r.headlights && ((c.night ?? 0) > .25 || r.practiceFog),dt) > 1)
      flag('dark',t('Turn on low beams for darkness or poor visibility. Use H to switch the lamps.'));
    // Compare reaction plus braking distance to usable sight distance in the fog drill.
    if (this.duration('fog', r.practiceFog && r.speed*1.5+r.speed*r.speed/10 > 24,dt) > 1)
      flag('fog',t('Your estimated stopping distance exceeds the clear view in this fog exercise. Reduce speed until you can stop within sight.'));

    if (r.parked) {
      if (this.parkedAt < 0) this.parkedAt = c.time;
      const parking = (type: Check, detail: string) => {
        if (this.parkedChecks.has(type) || incident) return;
        flag(type,detail); this.parkedChecks.add(type);
      };
      if ([1,2,3,5].includes(mark.curb)) parking('curb', [
        '', t('Red curb. Do not stop or park here.'), t('White curb. Keep it clear for passenger loading.'),
        t('Yellow curb. The exercise assumes active commercial loading hours.'), '',
        t('Blue curb. This exercise assumes no disabled parking placard or qualifying plates.'),
      ][mark.curb]);
      if (mark.crosswalk) parking('crosswalk',t('You parked within the simulated 20-foot approach to a crosswalk. Keep the approach clear for visibility.'));
      if (p && Math.abs(r.grade) > .03 && c.time-this.parkedAt > 1.5) {
        const curbSide = e?.oneway && side < 0 ? -1 : 1;
        const direction = e?.walk ? (r.grade > 0 ? -curbSide : curbSide) : 1;
        if (direction*r.steer < .25) parking('hill',t('On a grade, set the parking brake. Turn wheels away from the curb uphill, toward it downhill, or off the roadway without a curb.'));
      }
    } else { this.parkedAt = -1; this.parkedChecks.clear(); }

    let close = false, rear = false, crossing = false, blocking = false;
    let leftOccupied = false, rightOccupied = false;
    const traffic = (c as Ctx & { traffic?: { cars: Car[]; trams?: Car[] } }).traffic;
    for (const other of traffic?.cars ?? []) {
      const x = other.x-r.x, z = other.z-r.z;
      if (Math.abs(x)>40 || Math.abs(z)>40 || Math.abs((other.y ?? r.y)-r.y)>3 || other.kind === 'scooter') continue;
      const ahead = x*f.x+z*f.z, lateral = z*f.x-x*f.z, width = Math.abs(lateral);
      const gap = Math.abs(ahead)-(r.hatch!.len+(other.len || 4))/2;
      const dot = Math.sin(other.yaw)*f.x+Math.cos(other.yaw)*f.z;
      if (other.kind === 'bicycle') {
        if (dot > .65 && r.speed > other.speed && Math.abs(ahead)<1.3 && width-r.hatch!.wide/2-.32 < .9144)
          flag('passing',t('You overtook a cyclist with less than three feet of clearance. Change lanes when safe and legal, or wait.'));
        continue;
      }
      if (dot > .8 && ahead>0 && width<1.6) {
        if (r.speed>5 && other.speed>2 && gap<r.speed*.85) close = true;
        if (other.speed<.5 && gap<8) blocking = true;
      }
      if (dot > .7 && width<3.6 && width>.35 && gap < 1.5) {
        if (lateral>0) rightOccupied = true; else leftOccupied = true;
      }
      if (ahead<0 && gap<2 && width<1.6) rear = true;
      if (near && Math.abs(dot)<.5 && other.speed>1 && moving && ahead>0 && ahead<7 &&
          Math.abs(lateral + (Math.cos(other.yaw)*f.x-Math.sin(other.yaw)*f.z)*other.speed*ahead/r.speed)<2.5)
        crossing = true;
    }
    for (const tram of traffic?.trams ?? []) {
      if (tram.speed > .1 || !(tram.kind === 'cablecar' ? tram.state === 1 : tram.open && !tram.island)) continue;
      const x = r.x-tram.x, z = r.z-tram.z, side = z*f.x-x*f.z;
      if (moving && Math.abs((tram.y ?? r.y)-r.y)<3 && Math.sin(tram.yaw)*f.x+Math.cos(tram.yaw)*f.z>.8 && side>0 && side<5 &&
          Math.abs(x*f.x+z*f.z+tram.len/2)<1.5)
        flag('passengers',t('You passed a boarding stop on the passenger side. Wait behind the vehicle until passengers are clear.'));
    }
    if (r.speed < -.1) for (const o of c.world.moving) {
      const x = o.x-r.x,z = o.z-r.z, back = -x*f.x-z*f.z;
      if (Math.abs((o.y ?? r.y)-r.y)<2 && back>0 && back<r.hatch!.len/2+1.8+o.r && Math.abs(z*f.x-x*f.z)<r.hatch!.wide/2+o.r) rear = true;
    }
    if (rear && r.speed < -.1) flag('reverse',t('You backed toward another road user without enough clearance. Stop and check behind the car.'));
    if (crossing && p && c.graph.ctl[along ? p.edge.b : p.edge.a] !== 2)
      flag('priority',t('You entered the path of crossing traffic at a junction. Yield to vehicles already entering.'));
    if (this.duration('close',close,dt)>1.4) flag('following',t('You kept a very short gap behind a moving vehicle. Leave room to stop safely.'));
    const inside = p && e && (p.s < e.sa && junction(e.a) || e.len-p.s < e.sb && junction(e.b));
    if (this.duration('gridlock',blocking && !!inside && speed<1 && !r.parked,dt)>3)
      flag('gridlock',t('You stopped in a junction behind queued traffic. Wait until there is room beyond the intersection before entering.'));
    if (this.duration('walk',speed>1 && !r.deck && r.cls === WALK && (!p || Math.abs(p.dx*f.x+p.dz*f.z)>.75),dt)>.7)
      flag('walk',t('You drove along the sidewalk. Cross it only at a permitted entrance and yield to pedestrians.'));

    if (!moving && r.speed < 0) {
      this.origin = this.previousLane = undefined;
      this.crossedAt = -1;
    }
    if (r.indicator !== this.lastSignal) { this.lastSignal = r.indicator; this.signalStart = r.odo; this.signalYaw = r.yaw; }
    const signal = (dir: number, turn: boolean, at = r.odo) => {
      if (r.indicator !== dir || turn && at-this.signalStart<30.48)
        flag('signal',turn ? t('Signal continuously over the last 100 feet before turning. Use Z for left or X for right.') : t('Signal before changing lanes. Use Z for left or X for right.'));
      if (r.indicator === dir) r.indicator = 0;
    };
    if (moving && p && e && !near && Math.abs(f.x*p.dx+f.z*p.dz)>.95) {
      const layout = motorLanes(e), lanes = along ? layout.nf : layout.nb;
      const begin = along ? layout.start : -layout.divider;
      const span = (along ? layout.R : -layout.L) - begin;
      const offset = (side-begin)/span*lanes;
      if (lanes>1 && offset>.1 && offset<lanes-.1 && Math.abs(offset-Math.round(offset))>.14) {
        const lane = Math.floor(offset), prev = this.previousLane;
        if (prev?.id === e.id && prev.direction === along && lane !== prev.lane) {
          const dir = Math.sign(lane-prev.lane);
          if (dir>0 ? rightOccupied : leftOccupied) flag('lane',t('You changed lanes into an occupied space. Check mirrors and blind spots and wait for a gap.'));
          else signal(dir,false);
        }
        this.previousLane = { id:e.id, lane, direction:along };
      }
    } else if (near || !p) this.previousLane = undefined;
    if (moving && p && e) {
      const a = this.origin;
      if (a) {
        const dot = a.dx*f.x+a.dz*f.z, turn = a.dx*f.z-a.dz*f.x;
        if (near && !a.junction) { a.junction = true; a.approach = r.odo; }
        if (dot < -.8 && !a.junction && /^(primary|secondary|tertiary)$/.test(e.cls) && a.name === e.name) {
          flag('uturn',t('Midblock U-turn on a simulated business corridor. Use a permitted intersection or designated opening.'));
          this.origin = undefined;
        } else if (a.junction && dot<.65 && Math.abs(turn)>.65 && !near && a.name!==e.name) {
          signal(Math.sign(turn),true,a.approach); this.origin = undefined;
        } else if (r.odo-a.odo>48 || dot>.98 && !near) this.origin = undefined;
      }
      this.origin ??= { dx:f.x,dz:f.z,odo:r.odo,name:e.name,junction:near,approach:near ? r.odo : undefined };
      if (r.indicator && Math.abs(Math.sin(r.yaw-this.signalYaw))>.95 && !near && !this.origin.junction) r.indicator = 0;
      if (mark.yellow && side>=0) this.yellowSide = e.id+1;
      else if (side>1 || near || e.id+1!==this.yellowSide) this.yellowSide = 0;
      if (this.yellowSide===e.id+1 && side<-.2 && !e.oneway) { this.crossedAt = r.odo; this.yellowSide = 0; }
      if (side>0 || near || this.origin.name!==e.name) this.crossedAt = -1;
      if (this.crossedAt>=0 && r.odo-this.crossedAt>4 && Math.abs(f.x*p.dx+f.z*p.dz)>.9)
        flag('solid',t('You crossed double yellow lines and continued in the opposing lane. Stay on your side when passing is prohibited.'));
      if (mark.bike) { this.lastBike = r.odo; if (this.bikeStart<0) this.bikeStart=r.odo; }
      if (mark.transit || e.cls==='busway') { this.lastBus = r.odo; if (this.busStart<0) this.busStart=r.odo; }
      if (r.odo-this.lastBike>3) this.bikeStart=-1;
      if (r.odo-this.lastBus>3) this.busStart=-1;
      if (this.bikeStart>=0 && (r.odo-this.bikeStart>61 || (remaining>61 || r.indicator!==1 && remaining<12) && r.odo-this.bikeStart>8))
        flag('bike',t('You drove along a marked bicycle lane. Yield and merge only where permitted, within 200 feet of a turn.'));
      if (this.busStart>=0 && r.odo-this.busStart>12 && (remaining>25 || r.indicator!==1))
        flag('transit',t('You drove along a transit-only lane. Leave it clear except for permitted access or turns.'));
      if (e.name==='Market Street' && !near && Math.abs(p.dx*f.x+p.dz*f.z)>.9 &&
        (f.x>0 ? r.x>1775.6 && r.x<3633.5 : r.x>1624.9 && r.x<3768.2))
        flag('restricted',t('Private through traffic is restricted on this portion of Market Street. Use a permitted cross street.'));
    }
    // Repeated distinct high-speed conflicts warrant a review, never a finding of intent.
    const risk = speed>45 && (crossing || close || leftOccupied || rightOccupied);
    if (risk && !this.inConflict && c.time-this.lastConflict>2) {
      this.danger = c.time-this.lastConflict<10 ? this.danger+1 : 1; this.lastConflict=c.time;
      if (this.danger>=2) { flag('reckless',t('Repeated high-speed conflicts. Reckless driving requires willful or wanton disregard for safety. This simulation cannot establish intent.')); this.danger=0; }
    }
    this.inConflict = risk;
    this.seen=active;
    return incident;
  }
}
