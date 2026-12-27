import type { Ctx } from '../../core/types';
import type { Edge, Graph, Spot } from '../../core/graph';
import type { Solid } from '../../core/world';
import { motorLanes } from '../../core/lanes';
import { t } from '../../core/lang';

type Block = { edge: Edge; start: number; way: number };
type Pose = { x: number; z: number; dx: number; dz: number };
const eligible = (e: Edge) => e.ride && !e.bridge && !e.tunnel && e.wl+e.wr>=6 &&
  /^(primary|secondary|tertiary|residential|unclassified)$/.test(e.cls);
const clamp = (v:number,lo:number,hi:number) => Math.max(lo,Math.min(hi,v));

// Signed metres along the street where the exercise began. Keep the route
// fixed when the driver steers, stops, reverses or leaves the street.
class Route {
  blocks: Block[];
  constructor(private g: Graph,p: Spot,way: number) {
    this.blocks=[{edge:p.edge,start:-(way>0?p.s:p.edge.len-p.s),way}];
    this.extend(-1,85);
    this.extend(1,240);
  }
  get first() { return this.blocks[0].start; }
  get end() { const b=this.blocks.at(-1)!; return b.start+b.edge.len; }
  private extend(dir:number,reach:number) {
    while ((dir<0?-this.first:this.end)<reach && this.blocks.length<40) {
      const b=this.blocks[dir<0?0:this.blocks.length-1], atEnd=dir*b.way>0;
      const node=atEnd?b.edge.b:b.edge.a;
      const tip=this.g.along(b.edge,atEnd?b.edge.len:0);
      let best=.78, next:Block|undefined;
      for (const id of this.g.out[node]) {
        const edge=this.g.edges[id], way=edge.a===node?dir:-dir;
        if (!eligible(edge) || edge.oneway && way<0 || this.blocks.some(v=>v.edge===edge)) continue;
        const q=this.g.along(edge,edge.a===node?0:edge.len);
        const dot=(tip.dx*q.dx+tip.dz*q.dz)*way*b.way;
        if (dot<=best) continue;
        best=dot; next={edge,way,start:dir<0?this.first-edge.len:this.end};
      }
      if (!next) break;
      if (dir<0) this.blocks.unshift(next); else this.blocks.push(next);
    }
  }
  block(s:number) { return this.blocks.find(b=>s<=b.start+b.edge.len) ?? this.blocks.at(-1)!; }
  pose(s:number,side:number):Pose {
    const {edge,start,way}=this.block(s), at=s-start;
    const p=this.g.along(edge,way>0?at:edge.len-at);
    const dx=p.dx*way,dz=p.dz*way;
    return { x:p.x-dz*side,z:p.z+dx*side,dx,dz };
  }
  locate(x:number,z:number) {
    let best=Infinity, along=0, side=0, right=0, junction=false;
    for (const {edge,way,start} of this.blocks) {
      const p=this.g.on(edge,x,z);
      if (p.dist>=best) continue;
      best=p.dist; along=start+(way>0?p.s:edge.len-p.s);
      side=p.side*way;
      const lanes=motorLanes(edge);
      right=way>0?lanes.R:-lanes.L;
      const cross=(id:number)=>this.g.ctl[id] || this.g.out[id].length>2;
      junction=!!(p.s<edge.sa+1 && cross(edge.a) || edge.len-p.s<edge.sb+1 && cross(edge.b));
    }
    return {along,side,right,junction,dist:best};
  }
}

export class Emergency {
  active=false;
  message='';
  x=0; y=0; z=0; dx=0; dz=1; pitch=0; speed=0; spin=0;
  distance=Infinity;
  passed=false;
  private route?:Route;
  private progress=0;
  private lateral=0;
  private cited=false;
  private nextSearch=0;
  private blocked=0;
  private solids:Solid[]=[];
  constructor(private c:Ctx) {}

  clear() {
    for (const o of this.solids) this.c.world.moving.delete(o);
    this.solids=[]; this.route=undefined;
    this.active=this.passed=this.cited=false;
    this.nextSearch=this.blocked=0;
    this.distance=Infinity; this.message='';
  }
  // Cars on this corridor slow and hold clear until the rear has gone by.
  yielding(x:number,z:number,dx:number,dz:number) {
    if (!this.active || !this.route || Math.hypot(x-this.x,z-this.z)>44) return false;
    const along=(x-this.x)*this.dx+(z-this.z)*this.dz;
    const side=(z-this.z)*this.dx-(x-this.x)*this.dz;
    return along> -6 && Math.abs(side)<7 && Math.abs(dx*this.dx+dz*this.dz)>.75 &&
      !this.route.locate(x,z).junction;
  }
  private open(p:Pose) {
    const w=this.c.world;
    for (const m of [-1.8,0,1.8]) {
      const x=p.x+m*p.dx,z=p.z+m*p.dz;
      if (!w.free(x,z,w.height(x,z),1.08,true)) return false;
    }
    return true;
  }
  private dispatch() {
    const {ride:r,graph:g,time}=this.c;
    if (time<this.nextSearch) return;
    this.nextSearch=time+.75;
    this.message=t('Ambulance · Continue along a clear through street');
    const p=g.nearest(r.x,r.z,10,eligible);
    if (!p) return;
    const dot=p.dx*r.forward.x+p.dz*r.forward.z;
    if (Math.abs(dot)<.85 || p.edge.oneway && dot<0) return;
    const route=new Route(g,p,Math.sign(dot));
    if (route.end<34) return;
    for (let s=Math.max(route.first+4,-69);s<=-34;s+=4) {
      const b=route.block(s);
      const from=b.way>0?b.edge.sa:b.edge.sb, to=b.way>0?b.edge.sb:b.edge.sa;
      if (s-b.start<from+3 || b.start+b.edge.len-s<to+3) continue;
      const offset=this.preferred(b);
      const q=route.pose(s,offset);
      if (!this.open(q)) continue;
      this.progress=s; this.route=route; this.lateral=offset; this.active=true;
      this.speed=9; this.spin=0;
      for (let i=-2;i<=2;i++) this.solids.push({x:q.x,z:q.z,kind:'car',r:1.05,ref:this});
      this.place(q);
      return;
    }
  }
  private preferred(b:Block) {
    const l=motorLanes(b.edge);
    return b.edge.oneway ? l.L+1.45 : b.way*l.divider;
  }
  private place(q:Pose) {
    const w=this.c.world;
    const front=w.height(q.x+q.dx*1.8,q.z+q.dz*1.8),rear=w.height(q.x-q.dx*1.8,q.z-q.dz*1.8);
    this.pitch=Math.atan2(front-rear,3.6);
    Object.assign(this,q); this.y=(front+rear)/2;
    this.solids.forEach((o,i)=>{
      const m=(i-2)*.91;
      o.x=q.x+q.dx*m; o.z=q.z+q.dz*m; o.y=this.y+m*Math.tan(this.pitch);
      w.moving.add(o);
    });
  }
  step(dt:number) {
    if (!this.active && !this.passed) this.dispatch();
    const route=this.route;
    if (!route) return false;
    const {ride:r,world:w}=this.c, pos=route.locate(r.x,r.z);
    const separation=pos.along-this.progress;
    this.distance=Math.hypot(r.x-this.x,r.z-this.z);
    const gap=separation-2.9-r.hatch!.len/2;
    const aligned=pos.dist<9 && Math.abs(r.y-this.y)<4+this.distance*.32;
    const direction=route.pose(pos.along,0);
    const onRoute=Math.abs(direction.dx*r.forward.x+direction.dz*r.forward.z)>.65;
    const yielded=Math.abs(r.speed)<.14 && pos.right-pos.side<=2.45;
    const violation=!this.cited && !this.passed && aligned && onRoute && !pos.junction && !yielded &&
      gap<=5 && separation> -5 && this.distance<14;
    if (violation) this.cited=true;
    if (separation < -5.8) this.passed=true;
    this.message=this.passed?t('Ambulance passed · Proceed when safe'):
      !aligned?t('Ambulance on the through street'):pos.junction?t('Ambulance approaching · Clear the intersection'):
      yielded?t('Stay stopped until the ambulance passes'):t('Ambulance behind · Pull right and stop');

    // Check lateral clearance along the route. Slow behind a blocked lane,
    // and leave a stopped driver room to move right instead of pushing past.
    for (const o of this.solids) w.moving.delete(o);
    const b=route.block(this.progress), lanes=motorLanes(b.edge);
    const lo=(b.way>0?lanes.L:-lanes.R)+1.15, hi=(b.way>0?lanes.R:-lanes.L)-1.15;
    let target=clamp(this.preferred(b),lo,hi);
    if (separation> -7 && separation<32 && aligned) target=Math.max(lo,Math.min(target,pos.side-2.6));
    const clear=(s:number,offset:number)=>{
      const q=route.pose(s,offset);
      return (Math.abs(s-pos.along)>5.3 || Math.hypot(q.x-r.x,q.z-r.z)>5.6 && pos.dist>9 ||
        Math.abs(offset-pos.side)>2.25) && this.open(q);
    };
    let room=22;
    for (let d=2;d<=20;d+=2) {
      if (clear(this.progress+d,target)) continue;
      const alternate=[lo,hi,0].find(v=>v>=lo && v<=hi && clear(this.progress+d,v) &&
        (separation<0 || separation>30 || v<pos.side-2.25));
      if (alternate!==undefined) target=alternate;
      else { room=d-2; break; }
    }
    const aim=Math.min(13,Math.sqrt(8*room));
    this.speed=clamp(aim,Math.max(0,this.speed-7*dt),this.speed+2.8*dt);
    const move=this.speed*dt;
    const offset=this.lateral+clamp(target-this.lateral,-move*.26,move*.26);
    const q=route.pose(this.progress+move,offset);
    if (clear(this.progress+move,offset)) {
      const angle=Math.atan2(offset-this.lateral,move || 1);
      const dx=q.dx*Math.cos(angle)-q.dz*Math.sin(angle);
      q.dz=q.dz*Math.cos(angle)+q.dx*Math.sin(angle); q.dx=dx;
      this.progress+=move; this.spin+=move/.3922; this.lateral=offset;
      this.place(q);
    } else {
      this.speed=0;
      this.place({x:this.x,z:this.z,dx:this.dx,dz:this.dz});
    }
    this.blocked=this.speed<.1?this.blocked+dt:0;
    if (this.progress>=route.end-3 || this.distance>145 || this.passed && this.distance>65 || this.blocked>15) {
      const passed=this.passed;
      this.clear();
      this.passed=passed;
      this.message=passed?t('Ambulance passed · Proceed when safe'):t('Route blocked · Looking for a clear approach');
      this.nextSearch=this.c.time+2;
    }
    return violation;
  }
}
