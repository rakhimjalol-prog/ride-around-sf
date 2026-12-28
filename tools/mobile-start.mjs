// Run against a production build with node tools/mobile-start.mjs dist
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './load.mjs';

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const server = await serve(process.argv[2] ?? 'dist');
try {
  for (const [device, width, height] of [['iPhone', 844, 390], ['iPad', 1180, 820], ['desktop', 844, 390]]) {
    const mobile = device !== 'desktop';
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2, hasTouch: true,
      userAgent: device === 'iPhone' ? 'iPhone Mobile' : 'Macintosh' });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') console.error(m.text().slice(0, 180)); });
    await page.addInitScript(tablet => {
      Object.defineProperty(navigator, 'platform', { value: tablet ? 'MacIntel' : 'Win32' });
      if (tablet) Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
    }, device === 'iPad');
    await page.goto(server.url + (mobile ? '?webgl&auto' : '?webgl&q=low'));
    assert.equal(await page.evaluate(() => window.journeyTitle.directRide), mobile);
    await page.waitForFunction(() => window.scoot?.ctx.start, null, { timeout: 60000 });
    const pixels = await page.evaluate(() => view.width * view.height);
    console.log(device, pixels, 'pixels');
    assert.ok(Math.abs(pixels - (mobile ? 340000 : 500000)) < 2000);
    if (mobile) {
      assert.ok(await page.evaluate(() => scoot.ctx.camera.position.y < 200 && scoot.ctx.quality === 'low'));
      await page.waitForFunction(() => !scoot.ctx.cameraman && scoot.ctx.ride.car, null, { timeout: 30000 });
    } else assert.ok(await page.evaluate(() => scoot.ctx.camera.position.y > 200));
    assert.equal(await page.evaluate(() => scoot.error), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); server.close(); }
