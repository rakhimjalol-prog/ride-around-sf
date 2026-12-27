import type { Ctx } from '../../core/types';
import type { Guest } from '../../core/guests';
import type { Solid } from '../../core/world';
import { ROAD, WALK } from '../../core/tile';
import { motorLanes } from '../../core/lanes';
import { t } from '../../core/lang';

export interface Stop {
  x: number; z: number; y: number; dx: number; dz: number; pitch: number;
  street: string; left: number; right: number; sidewalk: number; oppositeExempt: boolean;
}
export const HALF = 4.15;
export interface BusView {
  place(stop: Stop): void;
  update(time: number, amber: boolean, red: boolean, open: number, roll: number): void;
  hide(): void;
}
const clamp = (x: number) => Math.max(0,Math.min(1,x));
// Out here: step() has its own t, the time since the bus stopped.
const notes = { search: t('School bus · Continue toward a clear block with a sidewalk'), amber: t('School bus · Amber lights · Prepare to stop'), red: t('School bus · Stop until red lights go out'), off: t('School bus · Lights off · Pass when safe') };

// Positive before the stop, negative after. Both drivers and AI use the
// approaching bumper and the same street-width and direction tests.
export function busGap(s: Stop, x: number, z: number, dx: number, dz: number, length: number) {
  const dot = dx*s.dx + dz*s.dz, side = (z-s.z)*s.dx - (x-s.x)*s.dz;
  if (Math.abs(dot)<.65 || side < -s.left || side > s.right || dot<0 && s.oppositeExempt) return Infinity;
  return ((s.x-x)*s.dx + (s.z-z)*s.dz)*Math.sign(dot) - HALF - length/2;
}

function findStop(c: Ctx, automatic: boolean): Stop | undefined {
  const {ride:r,graph:g,world:w} = c, f = r.forward;
  // In free drive, use an actual SCHOOL stencil on the loaded street.
  // Practice also permits a temporary stop on a clear straight block.
  for (let ahead=automatic ? 95 : 56; ahead>= (automatic ? 48 : 24); ahead-=3) {
    const px=r.x+f.x*ahead, pz=r.z+f.z*ahead;
    const p=g.nearest(px,pz,9,e=>e.ride && !e.bridge && !e.tunnel && !e.rail && e.walk>0 &&
      /^(residential|tertiary|secondary|primary|unclassified)$/.test(e.cls));
    if (!p) continue;
    const e=p.edge, dot=p.dx*f.x+p.dz*f.z, way=Math.sign(dot);
    if (Math.abs(dot)<.97 || e.oneway && way<0 || p.s<e.sa+9 || e.len-p.s<e.sb+9) continue;
    const dx=p.dx*way, dz=p.dz*way, width=way>0?e.wr:e.wl, opposite=way>0?e.wl:e.wr;
    if (width<2.9) continue;
    if (automatic) {
      const paint=w.slot(px,pz)?.data?.roadPaint;
      let school=false;
      if (paint) for (let i=0;i<paint.length;i+=7) {
        if (paint[i]===4 && (paint[i+1]&31)===13 && Math.hypot(paint[i+3]-px,paint[i+4]-pz)<14) school=true;
      }
      if (!school) continue;
    }
    for (const inset of [1.65,2.05,2.55]) {
      const x=p.x-dz*(width-inset), z=p.z+dx*(width-inset);
      let clear=true;
      for (let m=-6;m<=3;m+=1.5) {
        const u=x+dx*m,v=z+dz*m;
        if (w.surface(u,v)!==ROAD || !w.free(u,v,w.height(u,v),1.32,true)) { clear=false; break; }
      }
      if (!clear) continue;
      let sidewalk=inset+.5;
      while (sidewalk<4.8 && w.surface(x+dx*2-dz*sidewalk,z+dz*2+dx*sidewalk)!==WALK) sidewalk+=.25;
      if (sidewalk>=4.8) continue;
      const front=w.height(x+dx*3,z+dz*3), rear=w.height(x-dx*3,z-dz*3);
      const lanes=motorLanes(e);
      return { x,z,y:(front+rear)/2,dx,dz,pitch:Math.atan2(front-rear,6),street:e.name,
        left:width+opposite-inset,right:inset,sidewalk,oppositeExempt:e.oneway || lanes.nf>=2 && lanes.nb>=2 };
    }
  }
}

export class SchoolBus {
  stop?: Stop;
  red=false;
  private elapsed=0;
  private previous=Infinity;
  private nextSearch=0;
  private last?: Stop;
  private solids: Solid[]=[];
  private kids: (Guest | null)[]=[];
  private practice=false;
  message='';
  constructor(private c: Ctx, private view: BusView) {}

  clear() {
    for (const o of this.solids) this.c.world.moving.delete(o);
    for (const kid of this.kids) if (kid) this.c.guests?.drop(kid);
    this.solids=[]; this.kids=[]; this.stop=undefined; this.red=false;
    this.previous=Infinity; this.elapsed=0; this.message=''; this.view.hide();
  }
  start(practice: boolean) {
    this.clear(); this.practice=practice; this.nextSearch=0;
  }
  gap(x:number,z:number,dx:number,dz:number,length:number) {
    return this.red && this.stop ? busGap(this.stop,x,z,dx,dz,length) : Infinity;
  }
  private children(s: Stop, t: number) {
    const {guests,world}=this.c;
    if (!guests?.ready) return;
    // The first child exits, then two board. Keep the route on the door side.
    for (let i=0;i<3;i++) {
      const out=i===0, phase=clamp((t-1-i*3)/3), u=out?phase:1-phase;
      const fade=clamp(u*6)*clamp((11-t)*1.5);
      if (!fade && !this.kids[i]) continue;
      const offset=.65+(s.sidewalk-.65)*clamp(u*1.6);
      const stride=out?2.15:i===1?-1.45:-3;
      const along=2.05+stride*clamp((u-.5)*2);
      const x=s.x+s.dx*along-s.dz*offset,z=s.z+s.dz*along+s.dx*offset;
      const y=world.ground(x,z).y + .65*clamp((1.6-offset)/.9);
      const dir=out?1:-1;
      const yaw=u<.56 ? Math.atan2(-s.dz*dir,s.dx*dir) : Math.atan2(s.dx,s.dz);
      const kid=this.kids[i] ??= guests.take({seed:78931+i,role:'child',clip:'idle',x,y,z,yaw});
      if (!kid) continue;
      guests.play(kid,phase>0 && phase<1?'walk':'idle',.12);
      Object.assign(kid,{x,y,z,yaw,fade});
    }
  }
  step(dt: number, practice: boolean): boolean {
    const c=this.c,r=c.ride,f=r.forward;
    if (practice!==this.practice) this.start(practice);
    if (!this.stop) {
      if (c.time<this.nextSearch || !practice && r.speed<1) return false;
      this.nextSearch=c.time+(practice ? .7 : 1.5);
      const s=findStop(c,!practice);
      if (!s || !practice && this.last && Math.hypot(this.last.x-s.x,this.last.z-s.z)<110) {
        this.message=practice?notes.search:'';
        return false;
      }
      this.stop=this.last=s; this.view.place(s);
      for (let i=-3;i<=3;i++) {
        const o={x:s.x,z:s.z,y:s.y,r:1.18,kind:'car',ref:this};
        this.solids.push(o); c.world.moving.add(o);
      }
    }
    const s=this.stop, range=Math.hypot(r.x-s.x,r.z-s.z);
    if (range>130) { this.clear(); return false; }
    // Approach under amber, then keep red on throughout the passenger exchange.
    if (this.elapsed>0 || practice || range<52) this.elapsed+=dt;
    const t=this.elapsed-2.25, roll=-3*(1-clamp(this.elapsed/2.25))**2;
    this.red=t>=0 && t<12;
    const open=Math.min(clamp(t/.85),clamp((12-t)/.85));
    this.view.update(c.time,t<0,this.red,open,roll);
    for (let i=0;i<this.solids.length;i++) {
      const m=i-3+roll,o=this.solids[i];
      o.x=s.x+s.dx*m; o.z=s.z+s.dz*m; o.y=s.y+Math.tan(s.pitch)*m;
    }
    if (this.red) this.children(s,t);
    if (t>=12 && this.kids.length) {
      for (const kid of this.kids) if (kid) c.guests?.drop(kid);
      this.kids=[];
    }
    const gap=Math.abs(r.y-s.y)>3+range*Math.abs(Math.tan(s.pitch))
      ? Infinity : busGap(s,r.x,r.z,f.x,f.z,r.hatch!.len);
    const passed=this.red && r.speed>0 && this.previous>=0 && this.previous<3 && gap<0 && gap> -3;
    this.previous=gap;
    this.message=t<0?notes.amber:this.red?
      notes.red:notes.off;
    if (!Number.isFinite(gap) || gap< -12) this.message='';
    return passed;
  }
}
