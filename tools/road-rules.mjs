import assert from 'node:assert/strict';

export async function testRoadRules(server) {
  const { RoadRules } = await server.ssrLoadModule('/src/features/journey/road-rules.ts');
  const { points, estimatedTotal } = await server.ssrLoadModule('/src/features/journey/ticket.ts');
  const { Driving } = await server.ssrLoadModule('/src/features/journey/driving.ts');
  const { RED } = await server.ssrLoadModule('/src/features/furniture/signals.ts');
  const tested = new Set();
  function setup() {
    const rules = new RoadRules();
    const ride = { x:50, z:0, y:0, odo:0, speed:6, forward:{x:1,z:0}, car:true, hatch:{len:4,wide:2},
      cls:0, indicator:0, yaw:Math.PI/2, lights:'auto', headlights:true };
    const edge = { id:0, a:0, b:1, name:'Lesson', cls:'primary', len:100, lanes:4, wl:6, wr:6, sa:4, sb:4, ride:true };
    const p = { edge, x:50, z:0, dx:1, dz:0, side:1.5, s:50, dist:1.5 };
    const data = {};
    const c = { ride, time:0, world:{ moving:[], slot:()=>({data}) }, traffic:{cars:[],trams:[]},
      graph:{nearest:()=>p, ctl:[0,0],nx:[0,100],nz:[0,0]} };
    const car = { x:57, y:0, z:0, yaw:Math.PI/2, speed:5, len:4, kind:'car' };
    const sample = (seconds=1/30, distance=0) => {
      ride.odo += distance; c.time += seconds;
      return rules.sample(c,p,seconds,distance)?.type;
    };
    return { rules,ride,edge,p,data,c,car,sample };
  }
  function check(type, run) {
    assert.equal(run(setup()),type,type);
    tested.add(type);
  }
  check('signal',({p,sample})=>{ sample(); p.side=4.5; return sample(); });
  check('lane',({p,c,car,sample})=>{ sample(); p.side=4.5; c.traffic.cars.push({...car,x:51,z:1.8}); return sample(); });
  check('uturn',({ride,sample})=>{ sample(); ride.forward.x=-1; return sample(); });
  check('turnRed',({ride,p,c})=>{
    const d = new Driving(()=>RED);
    c.graph.ctl[1]=2;
    p.s=ride.x=92; ride.speed=0;
    d.step(1/30,c);
    d.rules.start('red',c);
    p.s=ride.x=93; ride.speed=3;
    assert.equal(d.step(1/30,c),undefined);
    ride.forward={x:0,z:1};
    return d.step(1/30,c)?.type;
  });
  check('priority',({p,c,car,sample})=>{ p.s=96; c.traffic.cars.push({...car,x:54,z:-3,yaw:0}); return sample(); });
  check('following',({c,car,sample})=>{ c.traffic.cars.push(car); assert.equal(sample(1),undefined); return sample(.5); });
  check('gridlock',({c,p,ride,car,sample})=>{ p.s=99; ride.speed=0; c.traffic.cars.push({...car,speed:0}); return sample(3.2); });
  check('walk',({ride,sample})=>{ ride.cls=1; return sample(.8); });
  check('bike',({data,sample})=>{ data.roadPaint=[1,2,.75,30,0,100,0]; sample(); return sample(5,62); });
  check('passing',({c,car,sample})=>{ c.traffic.cars.push({...car,kind:'bicycle',x:50,z:2}); return sample(); });
  check('solid',({p,data,sample})=>{ data.roadPaint=[2,1,.16,30,0,100,0]; p.side=.1; sample(); p.side=-1; sample(); return sample(1,5); });
  check('reverse',({c,ride,sample})=>{ ride.speed=-1; c.world.moving.push({x:47,z:0,r:.4}); return sample(); });
  check('transit',({data,sample})=>{ data.roadPaint=[1,3,1.4,30,0,100,0]; sample(); return sample(2,15); });
  check('restricted',({edge,ride,sample})=>{ edge.name='Market Street'; ride.x=2200; return sample(); });
  const { Emergency } = await server.ssrLoadModule('/src/features/journey/emergency.ts');
  function ambulance({rules,c,ride,edge,p,sample}, side=4.5, practice=true) {
    edge.len=260;
    ride.x=p.x=p.s=90;
    ride.z=p.side=side;
    ride.speed=0;
    c.world.moving=new Set();
    c.world.height=()=>0;
    c.world.free=()=>true;
    c.graph.out=[[0],[0]];
    c.graph.edges=[edge];
    c.graph.along=(edge,s)=>({x:s,z:0,dx:1,dz:0});
    c.graph.on=(edge,x,z)=>({...p,s:x,dist:Math.abs(z),side:z});
    const unit=c.emergency=new Emergency(c);
    if (practice) rules.start('emergency',c);
    return {unit,sample};
  }
  check('emergency',test=>{
    const {unit,sample}=ambulance(test,1.5);
    let event;
    for (let i=0;i<300;i++) {
      const type=sample();
      if (type) { assert.equal(event,undefined); event=type; assert.ok(unit.distance<14); }
    }
    return event;
  });
  {
    const test=setup(), {c,ride,rules}=test;
    const {unit,sample}=ambulance(test);
    sample();
    assert.ok(unit.active && unit.x<ride.x && c.world.moving.size===5);
    assert.equal(unit.yielding(unit.x+22,unit.z+2,1,0),true);
    assert.equal(unit.yielding(unit.x+22,unit.z+2,0,1),false);
    for (let i=0;i<205;i++) assert.equal(sample(),undefined);
    assert.ok(unit.passed && unit.x>ride.x+5);
    rules.start('off',c);
    assert.equal(c.world.moving.size,0);
    assert.equal(unit.active,false);
  }
  {
    const test=setup(), {unit,sample}=ambulance(test,1.5);
    // No clear spawn location, even after the old countdown would expire.
    test.c.world.free=()=>false;
    for (let i=0;i<350;i++) assert.equal(sample(),undefined);
    assert.equal(unit.active,false);
  }
  {
    const test=setup(), {unit,sample}=ambulance(test,1.5);
    sample();
    // Enter the intersection after dispatch. A driver clearing it may continue.
    test.edge.sa=92; test.c.graph.ctl[0]=2;
    for (let i=0;i<200;i++) assert.equal(sample(),undefined);
    assert.ok(unit.passed);
  }
  {
    const test=setup(), {unit,sample}=ambulance(test);
    while (unit.distance>9 && test.c.time<8) sample();
    test.ride.speed=2;
    assert.equal(sample(),'emergency');
    assert.equal(sample(),undefined);
  }
  {
    const test=setup(), {unit,sample}=ambulance(test,4.5,false);
    test.ride.speed=6;
    sample(1/30,1199);
    assert.equal(unit.active,false);
    sample(1/30,1);
    assert.ok(unit.active);
    test.rules.start('off',test.c);
    assert.equal(unit.active,false);
  }
  const { SchoolBus, busGap, HALF } = await server.ssrLoadModule('/src/features/journey/school-bus.ts');
  function busExercise({c,rules,edge,p,ride,sample}) {
    const guests = new Set();
    c.guests = {
      ready:true, take: kid => { guests.add(kid); return kid; },
      play: (kid,clip) => { kid.clip=clip; }, drop: kid=>guests.delete(kid),
    };
    c.world.moving = new Set();
    Object.assign(c.world, { surface: (_,z)=>z>6 ? 1 : 0, free: ()=>true,
      height: ()=>0, ground: ()=>({y:0}) });
    edge.lanes=2;
    edge.walk=2;
    c.graph.nearest = x => ({...p,x,s:x});
    const view = { place() {}, hide() {}, update(t,amber,red,open) { Object.assign(this,{amber,red,open}); } };
    const bus = c.schoolBus = new SchoolBus(c,view);
    rules.start('bus',c);
    sample(.5);
    assert.ok(bus.stop && view.amber && !view.red);
    assert.equal(c.world.moving.size,7);
    const s=bus.stop, rear=s.x-HALF-ride.hatch.len/2;
    // Odometer distance alone can never trigger a ticket.
    assert.equal(sample(4,85),undefined);
    assert.equal(view.open,1);
    assert.ok(view.red && !view.amber);
    assert.equal(guests.size,3);
    assert.ok([...guests].every(g=>g.role==='child'));
    assert.ok([...guests].some(g=>g.clip==='walk'));
    assert.ok(bus.gap(s.x+15,s.z-5,-1,0,4)>0);
    assert.equal(busGap({...s,oppositeExempt:true},s.x+15,s.z-5,-1,0,4),Infinity);
    assert.equal(bus.gap(s.x,s.z-15,0,1,4),Infinity);
    assert.equal(bus.gap(s.x-10,s.z-20,1,0,4),Infinity);
    return { bus, rear, guests, view };
  }
  check('schoolBus',test=>{
    const {rear}=busExercise(test);
    const {ride,sample}=test;
    ride.x=rear-1; sample();
    ride.x=rear+.1;
    const type=sample();
    assert.equal(sample(),undefined);
    return type;
  });
  {
    const test=setup(), {ride,sample,c,rules}=test;
    const {rear,view,guests,bus}=busExercise(test);
    ride.speed=0; ride.x=rear-2;
    assert.equal(sample(10),undefined);
    assert.ok(!view.red && !view.amber && !view.open);
    assert.equal(guests.size,0);
    assert.equal(bus.gap(ride.x,ride.z,1,0,4),Infinity);
    ride.x=rear+.1; ride.speed=2;
    assert.equal(sample(),undefined);
    rules.start('off',c);
    assert.equal(c.world.moving.size,0);
  }
  check('school',({c,ride})=>{ const d=new Driving(); d.step(1/30,c); d.rules.start('school',c); ride.speed=11.2; return d.step(1/30,c)?.type; });
  for (const exempt of [false,true]) {
    const test=setup(), {ride,sample}=test;
    const {bus}=busExercise(test);
    const s=bus.stop;
    s.oppositeExempt=exempt;
    test.edge.cls="residential";
    ride.forward={x:-1,z:0};
    ride.z=s.z-5;
    ride.x=s.x+HALF+ride.hatch.len/2+1;
    assert.equal(sample(),undefined);
    ride.x-=1.2;
    assert.equal(sample(),exempt ? undefined : 'schoolBus');
  }
  check('passengers',({c,car,sample})=>{ c.traffic.trams.push({...car,kind:'cablecar',state:1,speed:0,x:55,z:-3,len:10}); return sample(); });
  for (const [type,line] of [['curb',[41,1,1,40,1,60,1]],['crosswalk',[1,0,1.5,57,-3,57,3]]]) {
    check(type,({data,ride,sample})=>{ data.roadPaint=line; ride.parked=true; ride.speed=0; return sample(); });
  }
  check('hill',({ride,sample})=>{ ride.parked=true; ride.grade=.06; ride.speed=ride.steer=0; sample(); return sample(2); });
  check('dark',({ride,c,sample})=>{ ride.headlights=false; c.night=1; return sample(1.2); });
  check('fog',({c,ride,rules,sample})=>{ rules.start('fog',c); ride.speed=12; return sample(1.2); });
  check('reckless',({c,ride,car,sample})=>{
    ride.speed=23; c.traffic.cars.push({...car,x:51,z:2}); sample(); c.traffic.cars=[]; sample(2);
    c.traffic.cars.push({...car,x:52,z:-2}); return sample(.5);
  });
  check('leave',({c,ride,rules,sample})=>{ rules.impact(c,'car'); ride.x+=22; return sample(); });
  assert.equal(tested.size,25);
  {
    const {rules,ride,edge,c,p,sample} = setup();
    edge.name = 'Ellis Street';
    c.graph.edges = [edge,{name:'Jones Street'}];
    c.graph.out = [[0],[0,1]];
    c.graph.ctl[1] = 2;
    sample();
    assert.equal(rules.noTurn,true);
    ride.forward.x = -1;
    sample();
    assert.equal(rules.noTurn,false);
    p.side = 1;
    assert.equal(estimatedTotal({type:'curb',curb:5}),518);
    assert.equal(estimatedTotal({type:'curb',curb:1}),108);
    assert.equal(estimatedTotal({type:'hill'}),48);
  }
  for (const indicator of [0,1]) {
    const { ride, p, sample } = setup();
    ride.indicator=indicator;
    sample(); p.s=96; sample(5,32);
    ride.forward={x:0,z:1};
    p.edge={...p.edge,id:1,name:'Right turn'};
    p.dx=0; p.dz=1; p.s=15;
    assert.equal(sample(2,14),indicator ? undefined : 'signal');
  }
  for (const type of tested) {
    assert.equal(points(type), ['reckless','leave'].includes(type) ? 2 : ['curb','crosswalk','gridlock','hill'].includes(type) ? 0 : 1);
  }
  for (const [type,total] of Object.entries({schoolBus:690,emergency:485,gridlock:280,curb:null,leave:null}))
    assert.equal(estimatedTotal({type}),total);
  {
    const {ride,c,rules,sample,p} = setup();
    ride.indicator=1; sample(); p.side=4; assert.equal(sample(),undefined);
    ride.speed=0;
    rules.impact(c,'car'); rules.report(c); ride.x+=25; assert.equal(sample(),undefined);
  }
}
