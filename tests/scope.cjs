// The saved frame comes from the native raster output. Boot the same
// cartridge from reset in Chromium and compare every pixel.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {embedded, readTrace} = require('./wire.cjs');

const live = readFileSync(process.argv[2] || 'build/scope.html', 'utf8');
const frame = readFileSync(process.argv[3] || 'build/scope_frame.html', 'utf8');
const {pixels, words, nodes} = readTrace(embedded(frame, 'trace'));
assert.deepEqual(pixels, words.slice(0, 38400));
const reload = nodes.findIndex(n => n.name === 'timers.t1.reload');
assert.ok(reload >= 0);

async function picture(page) {
  return page.locator('#framebuffer').evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from({length: data.length / 4}, (_, i) =>
      (data[4*i] >> 3) | ((data[4*i+1] >> 3) << 5) | ((data[4*i+2] >> 3) << 10));
  });
}

async function check() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err));
    await page.setContent(frame);
    assert.deepEqual(await picture(page), pixels);
    await page.goto('about:blank');
    await page.setContent(live);
    await page.click('#startLive');
    await page.click('#breakpoint');
    await page.fill('#bpSignal', 'screen.vblank');
    await page.selectOption('#bpPhase', 'after');
    await page.selectOption('#bpKind', 'rise');
    await page.click('#bpSet');
    for (let i = 0; i < 4; i++) {
      if (i === 2) await page.keyboard.down('x');
      if (i === 3) await page.keyboard.up('x');
      await page.click('#play');
      await page.waitForFunction(target => Number(document.getElementById('cursor').textContent) === target,
        197119 + i * 280896, {timeout: 120000});
      const lcd = await picture(page);
      if (i === 0) assert.ok(lcd.every(v => !v));
      else if (i < 3) assert.deepEqual(lcd, pixels);
      else {
        assert.equal(Number(await page.textContent('#signal' + reload + ' output')), 0xfff0);
        // In the first plot T1 is already high at sample 5. In the
        // slower plot its first rising edge is at sample 8.
        assert.equal(pixels[32 * 240 + 36], 0x7f88);
        assert.equal(lcd[50 * 240 + 36], 0x7f88);
        assert.notEqual(lcd[32 * 240 + 36], 0x7f88);
        assert.equal(lcd[32 * 240 + 39], 0x7f88);
      }
    }
    assert.deepEqual(errors, []);
    console.log('Passed native timer plot, live Thumb boot and X divider change.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
