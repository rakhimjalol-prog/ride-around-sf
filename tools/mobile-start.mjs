// Run against a production build with node tools/mobile-start.mjs dist
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './load.mjs';

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const server = await serve(process.argv[2] ?? 'dist');
try {
  for (const [device, width, height] of [['iPhone', 390, 844], ['iPhone', 844, 390], ['iPad', 1180, 820], ['desktop', 844, 390]]) {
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
    const portrait = width < height;
    // A slow scooter download must never hold up a car start or allow an invisible scooter.
    const delayed = device === 'iPhone' && !portrait;
    let resume;
    if (delayed) {
      const gate = new Promise(resolve => { resume = resolve; });
      await page.route('**/rider/scooter.bin', async route => { await gate; await route.continue(); });
    }
    if (portrait) {
      // Mirror Mirai's fullscreen exit strip. Only controls should be inset.
      await page.route(server.url + 'host', route => route.fulfill({ contentType: 'text/html', body: `
        <iframe style="position:fixed;inset:0;width:100%;height:100%;border:none" src="/?webgl&auto"></iframe>
        <script>
          const game = document.querySelector('iframe').contentWindow;
          addEventListener('message', e => {
            if (e.data.type === 'ride-sf:ready') game.postMessage({ type: 'mirai:insets', left: 44 }, location.origin);
          });
          onload = () => game.postMessage({ type: 'mirai:hello' }, location.origin);
        </script>` }));
      await page.goto(server.url + 'host');
    } else await page.goto(server.url + (mobile ? '?webgl&auto' : '?webgl&q=low'));
    const game = portrait ? page.frames()[1] : page.mainFrame();
    assert.equal(await game.evaluate(() => window.journeyTitle.directRide), mobile);
    await game.waitForFunction(() => window.scoot?.ctx.start, null, { timeout: 60000 });
    if (portrait) {
      const bounds = await game.evaluate(() => ({
        controls: document.querySelector('#ui').getBoundingClientRect().left,
        fog: document.querySelector('.j-fog').getBoundingClientRect().left,
        loading: !!document.querySelector('#jt:not(.go)'),
      }));
      assert.deepEqual(bounds, { controls: 44, fog: 0, loading: true });
    }
    const pixels = await game.evaluate(() => view.width * view.height);
    console.log(device, pixels, 'pixels');
    assert.ok(Math.abs(pixels - (mobile ? 340000 : 500000)) < 2000);
    if (mobile) {
      assert.ok(await game.evaluate(() => scoot.ctx.camera.position.y < 200 && scoot.ctx.quality === 'low'));
    } else assert.ok(await game.evaluate(() => scoot.ctx.camera.position.y > 200));
    await game.waitForFunction(() => !scoot.ctx.cameraman && scoot.ctx.ride.car, null, { timeout: 30000 });
    if (delayed) {
      assert.ok(await game.evaluate(() => scoot.ctx.ride.scooterPending && !scoot.ctx.ride.switchVehicle()));
      resume();
      await game.waitForFunction(() => !scoot.ctx.ride.scooterPending);
      assert.ok(await game.evaluate(() => scoot.ctx.ride.switchVehicle() && !scoot.ctx.ride.car));
    }
    if (portrait) {
      await game.waitForFunction(() => !document.querySelector('#jt'));
      assert.equal(await game.evaluate(() => document.querySelector('.j-fog').classList.contains('on')), false);
      // The corner gradient must reach behind the exit strip, with the dial still inset.
      const hud = await game.evaluate(() => {
        const panel = document.querySelector('.j-hud');
        const shade = getComputedStyle(panel, '::before');
        return { left: panel.getBoundingClientRect().left, width: parseFloat(shade.width), height: parseFloat(shade.height) };
      });
      assert.deepEqual(hud, { left: 44, width, height });
      // The frame can grow to full screen before the browser delivers a window resize.
      await game.evaluate(() => {
        window.addEventListener('resize', e => e.stopImmediatePropagation(), true);
      });
      await page.setViewportSize({ width: 430, height: 844 });
      assert.equal(await game.evaluate(() => view.clientWidth), 430);
      await game.waitForFunction(() => Math.abs(scoot.ctx.camera.aspect - 430 / 844) < 1e-6);
      assert.equal(await game.evaluate(() => view.clientHeight), 844);
    }
    assert.equal(await game.evaluate(() => scoot.error), 0);
    assert.deepEqual(errors, []);
    await page.close();
  }
  // Explicit scooter starts still need the model before the first ride.
  const scooter = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, userAgent: 'Android Mobile' });
  await scooter.goto(server.url + '?webgl&vehicle=scooter');
  await scooter.waitForFunction(() => window.scoot?.ctx.start && !scoot.ctx.cameraman);
  assert.ok(await scooter.evaluate(() => !scoot.ctx.ride.car && !scoot.ctx.ride.scooterPending &&
    !!scoot.features.find(f => f.name === 'rider')?.scooter && !scoot.error));
  await scooter.close();
} finally { await browser.close(); server.close(); }
