const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

async function test(page, html) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setContent(html);
  const scene = page.locator('#scene');
  const button = page.locator('#trackpad');
  const pressed = () => button.getAttribute('aria-pressed');
  const selection = () => page.locator('#details').getAttribute('data-selection');
  const home = () => page.locator('#home').click();
  const frames = () =>
    page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await frames();
  const width = await scene.evaluate((canvas) => canvas.width);
  const snapshot = async () => {
    // Compare stable full-resolution frames, not the fast redraws during a drag.
    await frames();
    await page.waitForFunction((width) => document.getElementById('scene').width === width, width);
    return scene.evaluate((canvas) => {
      const image = document.createElement('canvas');
      image.width = 96;
      image.height = 64;
      image.getContext('2d').drawImage(canvas, 0, 0, 96, 64);
      return image.toDataURL();
    });
  };
  const rect = await scene.boundingBox();
  // Start on the power button so accidental clicks are observable.
  const x = Math.round(rect.x + rect.width * 0.57),
    y = Math.round(rect.y + rect.height * 0.365);
  async function drag(button, modifier) {
    await page.mouse.move(x, y);
    if (modifier) await page.keyboard.down(modifier);
    await page.mouse.down({ button });
    await page.mouse.move(x + 42, y + 26, { steps: 3 });
    await page.mouse.up({ button });
    if (modifier) await page.keyboard.up(modifier);
    const result = await snapshot();
    await home();
    return result;
  }
  assert.equal(await pressed(), 'false');
  const initial = await snapshot();
  const orbit = await drag('left', 'Alt');
  const pan = await drag('middle');
  assert.ok(initial !== orbit && initial !== pan && orbit !== pan);
  await button.click();
  assert.equal(await pressed(), 'true');
  assert.match(await button.innerText(), /Trackpad\s+on/);
  assert.match(await page.locator('#shortcuts').innerText(), /Shift/);
  assert.ok(await scene.evaluate((canvas) => document.activeElement === canvas));
  await page.keyboard.down('w');
  await frames();
  const flight = page.locator('#flight');
  assert.ok(await flight.isVisible());
  assert.equal(await flight.locator('.active').innerText(), 'W');
  assert.ok(await page.locator('#speed').isHidden(), 'scroll still zooms during trackpad flight');
  await page.keyboard.up('w');
  assert.ok((await snapshot()) !== initial, 'fly immediately after enabling Trackpad');
  await home();
  for (const shift of [false, true]) {
    await scene.focus();
    await page.mouse.move(x, y);
    await page.keyboard.down('w');
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.down();
    await page.mouse.move(x + 42, y + 26);
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
    await frames();
    assert.ok(await flight.isVisible(), 'lifting a finger leaves held keys active');
    assert.equal(await flight.locator('.active').innerText(), 'W');
    await page.keyboard.up('w');
    assert.ok(await flight.isHidden());
    await home();
  }
  await page.locator('#circuit').click();
  await page.locator('#assembly').click();
  assert.equal(await pressed(), 'true');
  assert.ok((await drag('left')) === orbit, 'primary drag orbits');
  assert.ok((await drag('left', 'Shift')) === pan, 'shift-drag pans');
  assert.equal(await selection(), 'flashlight');
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -150);
  assert.ok((await snapshot()) !== initial, 'scroll zooms');
  await home();

  // Hover alone is insufficient to fly. Losing focus stops flight even
  // before keyup, and returning to the canvas must not restart it.
  await page.mouse.move(x, y);
  await page.keyboard.down('w');
  await frames();
  await page.keyboard.up('w');
  assert.ok((await snapshot()) === initial);
  await scene.focus();
  await page.keyboard.down('e');
  await frames();
  const search = page.getByPlaceholder('Search components');
  await search.focus();
  assert.ok(await flight.isHidden(), 'leaving the viewport clears held keys');
  const moved = await snapshot();
  assert.ok(moved !== initial, 'focused viewport flies without a mouse button');
  await scene.focus();
  await frames();
  await page.keyboard.up('e');
  assert.ok((await snapshot()) === moved, 'flight stopped on blur');
  await search.focus();
  await page.keyboard.type('wasdqef');
  assert.equal(await search.inputValue(), 'wasdqef');
  await search.fill('');
  await page.locator('#help').click();
  await page.keyboard.press('f');
  await page.keyboard.press('Escape');
  assert.ok((await snapshot()) === moved, 'search and dialog keys leave the camera alone');
  await home();

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y + 1);
  await page.mouse.up();
  assert.equal(await selection(), 'switch');
  assert.equal(await page.evaluate(() => flashlight.inspect().switchOn), false);
  const selected = await snapshot();
  await page.keyboard.press('f');
  assert.ok((await snapshot()) !== selected, 'F frames the picked switch');
  await button.click();
  assert.equal(await pressed(), 'false');
  await scene.focus();
  const mouseMode = await snapshot();
  await page.keyboard.down('w');
  await frames();
  await page.keyboard.up('w');
  assert.ok((await snapshot()) === mouseMode);
  await button.click();
  for (const width of [821, 390, 360]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(await button.isVisible());
    assert.ok(
      await page
        .locator('#navigation')
        .evaluate(
          (node) => node.getBoundingClientRect().right <= node.parentElement.getBoundingClientRect().right,
        ),
    );
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.context().setOffline(true);
    await test(page, readFileSync(process.argv[2], 'utf8'));
    console.log('Passed Trackpad navigation, focus, picking and layout checks.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
