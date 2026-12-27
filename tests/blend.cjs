// Compare the painted screen with the native panel snapshot, then
// follow a key press from the frame latch through the next scanline.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {readTrace, embedded} = require('./wire.cjs');

const live = readFileSync(process.argv[2] || 'build/blend.html', 'utf8');
const playback = readFileSync(process.argv[3] || 'build/blend_frame.html', 'utf8');
const {nodes, pixels, edges} = readTrace(embedded(playback, 'trace'));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const row = edges.filter(e => e.before[id['lcd.pixel']]).map(e => e.before[id.color]);
assert.equal(row.length, 240);
assert.notDeepEqual(row, pixels.slice(0, 240));

async function screen(page) {
  return page.locator('#framebuffer').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, 240, 160).data;
    return Array.from({length: 38400}, (_, i) =>
      (data[4*i] >> 3) | ((data[4*i+1] >> 3) << 5) | ((data[4*i+2] >> 3) << 10));
  });
}

async function check(page) {
  await page.setContent(playback);
  assert.deepEqual(await screen(page), pixels);
  await page.click('#last');
  assert.deepEqual(await screen(page), [...row, ...pixels.slice(240)]);
  // The middle pixel of the new transition samples both layers at 8/16.
  const box = await page.locator('#framebuffer').boundingBox();
  await page.mouse.click(box.x + box.width * 128.5 / 240, box.y + box.height * 0.5 / 160);
  assert.equal(await page.textContent('#cursor'), '281411');
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('#signal' + id.alpha + ' output'), '0x0808');
  assert.equal(await page.textContent('#signal' + id.color + ' output'), '0x38C3');
  await page.goto('about:blank');
  await page.setContent(live);
  await page.click('#startLive');
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'lcd.frame');
  await page.selectOption('#bpPhase', 'before');
  await page.selectOption('#bpKind', 'rise');
  await page.click('#bpSet');
  async function scan(frame, position, bright) {
    await page.click('#play');
    await page.waitForFunction(edge => Number(document.getElementById('cursor').textContent) === edge,
      frame * 280896 - 1, {timeout: 90000});
    const latched = await page.evaluate(({position, bright}) =>
      [edge().after[position], edge().after[bright]], id);
    assert.deepEqual(latched, [position, bright]);
    return screen(page);
  }
  await page.keyboard.down('d');
  assert.deepEqual(await scan(1, 144, 0), pixels);
  await page.keyboard.up('d');
  await page.keyboard.down('x');
  const moved = await scan(2, 144, 1);
  assert.deepEqual(moved.slice(0, 240), row);
  await page.keyboard.up('x');
  const bright = await scan(3, 144, 0);
  assert.notDeepEqual(bright, moved);
  assert.deepEqual(await scan(4, 144, 0), moved);
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', e => errors.push(e));
    await check(page);
    assert.deepEqual(errors, []);
    console.log('Passed color mixing, frame latching, live movement and brightness controls.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
