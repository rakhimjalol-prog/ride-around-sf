// Exercise the real map and physics against the shipped city in headless Chrome.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, preview } from 'vite';

const production = process.argv.includes('--dist');
if (production) {
  const index = JSON.parse(readFileSync('dist/world/index.json', 'utf8'));
  const expected = new Set(index.tiles.map(([i,j]) => i + '_' + j + '.bin'));
  assert.equal(expected.size, 565);
  assert.deepEqual(new Set(readdirSync('dist/world/tiles')), expected);
}
const server = production
  ? await preview({ logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
  : await createServer({ logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  if (!production) await server.listen();
  browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()); });
  page.on('console', m => { if (m.type() === 'error') { console.error(m.text().slice(0,300)); errors.push(m.text().slice(0,300)); } });
  const features = production ? 'skip=sound' : 'only=journey,ground,bridges';
  await page.goto(server.resolvedUrls.local[0] + '?at=0,4000&q=low&webgl&' + features);
  await page.waitForFunction(() => window.scoot?.ready, null, { timeout: 90000 });
  const result = await page.evaluate(async () => {
    const { ctx, features } = window.scoot;
    const { world, ride } = ctx;
    const journey = features.find(f => f.name === 'journey');
    journey.showMap();
    const map = journey.map;
    await Promise.all([journey.finds.ready, map.search.load()]);
    const north = map.search.find('Ferry Building');
    const south = map.search.find('Balboa Park');
    const points = [...journey.places(), ...journey.finds.all, ...north, ...south];
    const walls = [[-4353,-2000],[4609,-2000],[0,-7169],[0,-255]];
    const inside = p => p.x >= -4352 && p.x < 4608 && p.z >= -7168 && p.z < -256;
    map.by(.001);
    for (let i = 0; i < 40; i++) map.frame(.05);
    const fit = map.X(-4352) >= 0 && map.X(4608) <= innerWidth && map.Y(-7168) >= 0 && map.Y(-256) <= innerHeight;
    map.point(map.X(0), map.Y(500));
    return {
      fit, tiles: world.have.size, spawn: inside(ride), ferry: north.some(p => /Ferry Building/i.test(p.title)),
      filtered: points.length > 10 && points.every(inside), blocked: !map.hover,
      walls: walls.every(([x,z]) => inside(world.collide(x,z,.5))),
    };
  });
  console.log(result);
  assert.deepEqual(errors, []);
  assert.deepEqual(result, { fit: true, tiles: 565, spawn: true, ferry: true, filtered: true, blocked: true, walls: true });
} finally {
  await browser?.close();
  await server.close();
}
