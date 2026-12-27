// node tools/driving.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, appType: 'custom',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const { MPH } = await server.ssrLoadModule('/src/core/ride.ts');
  const { Driving } = await server.ssrLoadModule('/src/features/journey/driving.ts');
  const { GREEN, YELLOW, RED } = await server.ssrLoadModule('/src/features/furniture/signals.ts');
  const { estimatedTotal } = await server.ssrLoadModule('/src/features/journey/ticket.ts');
  for (const [over, total] of [[5, 233], [15, 233], [16, 362], [25, 362], [26, 485]]) {
    assert.equal(estimatedTotal({ type: 'speed', speed: 35 + over, limit: 35 }), total);
  }
  for (const [type, total] of Object.entries({ stop: 233, yield: 233, wrong: 233, red: 485, collision: null })) {
    assert.equal(estimatedTotal({ type }), total);
  }
  function street(control = 0, signal = RED) {
    const driver = new Driving(() => signal);
    const edge = { id: 0, a: 0, b: 1, name: 'Test Street', cls: 'residential', ride: true,
      oneway: false, wl: 5, wr: 5, sa: 4, sb: 4, len: 100 };
    const graph = { nx: [0,100], nz: [0,0], ctl: [0,control],
      nearest: x => ({ edge, s: x, dx: 1, dz: 0, dist: 0, x, z: 0 }) };
    const ride = { car: true, hatch: { len: 4, wide: 1.74 }, x: 88, y: 0, z: 0,
      odo: 0, forward: { x: 1, z: 0 }, speed: 6 };
    const world = { moving: [] };
    function check(x, speed, expected = undefined) {
      ride.odo += Math.abs(x - ride.x);
      Object.assign(ride, { x, speed });
      const event = driver.step(1/30, { ride, graph, world });
      assert.equal(event?.type, expected, JSON.stringify({ x, speed, event, expected }));
      return event;
    }
    return { check, ride, world, edge };
  }

  const car = street();
  car.ride.car = false;
  car.check(88, 15);
  car.ride.car = true;
  car.check(88, 11.17);
  // 25 mph zone. Rounding the HUD to 30 must not trigger an early ticket.
  car.check(88.5, 29.99 / MPH);
  assert.equal(estimatedTotal(car.check(89, 30 / MPH, 'speed')), 233);
  car.check(90, 18);
  car.check(91, 10);
  assert.equal(estimatedTotal(car.check(92, 51 / MPH, 'speed')), 485);
  car.ride.carImpact = { speed: 14, kind: 'car' };
  car.check(92, 0, 'collision');

  const wrong = street();
  wrong.edge.oneway = true;
  wrong.ride.forward.x = -1;
  wrong.check(88, -1);
  wrong.check(86, 5);
  wrong.check(85, 5, 'wrong');
  wrong.check(84, 5);

  const walk = street();
  const person = { kind: 'person', crossing: false, x: 91, y: 0, z: 0, vx: 0, vz: 1 };
  walk.world.moving.push(person);
  walk.check(88, 3);
  person.crossing = true;
  walk.check(88, 0);
  walk.check(88, 3, 'yield');
  walk.check(88.2, 3);

  for (const [control, signal, expected] of [[1, RED, 'stop'], [2, RED, 'red'], [2, GREEN], [2, YELLOW]]) {
    const { check } = street(control, signal);
    check(90, 4);
    check(92, 1);
    check(93, 2, expected);
    check(94, 3);
  }
  for (const [control, right] of [[1, false], [2, true], [2, false]]) {
    const { check, ride } = street(control);
    check(92, 0);
    check(93, 2);
    check(97, 3);
    if (right) ride.forward = { x: 0, z: 1 };
    check(100, 4);
    check(103, 4, control === 2 && !right ? 'red' : undefined);
  }
  // tickets: what happens within a few seconds goes on one, and the same violation is not written again right away
  {
    const { Docket, TOGETHER, AGAIN } = await server.ssrLoadModule('/src/features/journey/ticket.ts');
    const d = new Docket(), dt = 1 / 60, v = type => ({ type, road: 'Market Street', speed: 20, detail: '' });
    const run = s => { let out; for (let t = 0; t < s - 1e-9; t += dt) { const k = d.step(dt); if (k) out = k; } return out; };
    assert.equal(d.add(v('red')), true);
    assert.equal(run(1), undefined);
    assert.equal(d.add(v('speed')), true);
    assert.equal(d.add(v('red')), false, 'the same violation twice on one ticket');
    assert.equal(run(TOGETHER - 1 - dt), undefined, 'the ticket waits for the rest');
    assert.deepEqual(run(2 * dt).map(e => e.type), ['red', 'speed'], 'one ticket for both');
    assert.equal(d.add(v('red')), false, 'red again right after its ticket');
    run(AGAIN - .5);
    assert.equal(d.add(v('speed')), false, 'speeding again within the quiet time');
    assert.equal(d.add(v('signal')), true, 'another violation is written');
    assert.deepEqual(run(TOGETHER + dt).map(e => e.type), ['signal']);
    assert.equal(d.add(v('red')), true, 'red again once the quiet time is over');
    d.clear(); assert.equal(run(TOGETHER + dt), undefined, 'a trip by map drops what was noted');
  }
  const { testRoadRules } = await import('./road-rules.mjs');
  await testRoadRules(server);
  console.log('Driving checks passed');
} finally {
  await server.close();
}
