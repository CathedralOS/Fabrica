// The window spans scanline 227 and the next frame's first visible line.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {embedded} = require('./wire.cjs');

const html = readFileSync(process.argv[2] || 'build/gba_lcd.html', 'utf8');
const chart = readFileSync(join(__dirname, '../samples/gba_lcd/chart.rom'));
assert.equal(chart.length, 8192);
const first = 279664, boundary = 280895, last = 282127;

async function checkDisplay(page, invertedBytes) {
  // Read all 38,400 pixels from the actual canvas in display order.
  const {width, height, bytes} = await page.locator('#framebuffer').evaluate(canvas => {
    const {width, height} = canvas;
    const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const bytes = [];
    for (let p = 0; p < data.length; p += 32) {
      let byte = 0;
      for (let i = 0; i < 8; ++i) byte = 2 * byte + Number(data[p + 4 * i + 1] > 128);
      bytes.push(byte);
    }
    return {width, height, bytes};
  });
  assert.deepEqual([width, height], [240, 160]);
  // ROM rows have two padding bytes that should never reach the screen.
  const expected = Array.from({length: 160 * 30}, (_, i) =>
    chart[Math.floor(i / 30) * 32 + i % 30] ^ (i < invertedBytes ? 255 : 0));
  assert.deepEqual(bytes, expected, 'inverted bytes: ' + invertedBytes);
}

async function checkTiming(page) {
  const ids = await page.evaluate(() => Object.fromEntries(trace.nodes.map((n, i) => [n.name, i])));
  async function check(edge, signals) {
    assert.equal(await page.textContent('#cursor'), String(edge));
    for (const [name, value] of Object.entries(signals)) {
      const text = await page.textContent('#signal' + ids[name] + ' output');
      assert.equal(Number(text), value, name + ' at edge ' + edge);
    }
  }
  async function find(signal, kind = 'rise', key = ']') {
    await page.keyboard.press('b');
    await page.fill('#bpSignal', signal);
    await page.selectOption('#bpPhase', 'before');
    await page.selectOption('#bpKind', kind);
    await page.click('#bpSet');
    await page.keyboard.press(key);
    assert.equal(await page.textContent('#probe'), signal);
    assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  }

  await page.click('#before');
  await check(first, {'lcd.clock': 0, 'lcd.line': 227, 'lcd.visible': 0, 'lcd.vblank': 0, inverted: 0});
  await find('lcd.hblank');
  await check(first + 1006, {'lcd.line': 227, 'lcd.clock': 1006, 'lcd.hblank': 1, 'lcd.vblank': 0});
  await page.keyboard.press('ArrowLeft');
  await check(first + 1005, {'lcd.hblank': 0});
  // The predecessor in the recording is needed to detect this transition.
  await find('lcd.vblank', 'fall', '[');
  await check(first, {'lcd.vblank': 0});

  await find('lcd.frame');
  await check(boundary, {'lcd.clock': 1231, 'lcd.frame': 1, 'lcd.match': 0, invert: 1, inverted: 0});
  await page.click('#after');
  await check(boundary, {'lcd.clock': 0, 'lcd.line': 0, 'lcd.frame': 0, 'lcd.match': 1,
    'lcd.hblank': 0, 'lcd.visible': 1, inverted: 1});
  await checkDisplay(page, 0);
  await find('lcd.pixel');
  await check(boundary + 4, {'lcd.clock': 3, 'lcd.dot': 0, 'lcd.pixel': 1, write: 0});
  await find('write');
  await check(boundary + 64, {'lcd.dot': 15, write: 1, index: 0});
  // The panel always follows memory after the edge, even in Before mode.
  await checkDisplay(page, 2);
  await page.keyboard.press('End');
  await check(last, {'lcd.line': 0, 'lcd.clock': 1231, 'lcd.hblank': 1, index: 15});
  await checkDisplay(page, 30);
}

async function checkLayout(page) {
  for (const width of [320, 760, 1024, 1440]) {
    await page.setViewportSize({width, height: 844});
    await page.keyboard.press('f');
    const stage = await page.locator('#stage').boundingBox();
    const image = await page.locator('#framebuffer').boundingBox();
    assert.ok(image.width >= 240 && image.height >= 160);
    assert.ok(image.x >= stage.x && image.x + image.width <= stage.x + stage.width);
    assert.ok(image.y >= stage.y && image.y + image.height <= stage.y + stage.height);
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  }
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, acceptDownloads: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await page.setContent(html);
    await page.click('#display');
    assert.equal(await page.isVisible('#runControls'), false);
    assert.equal(await page.getAttribute('#wave', 'aria-valuemin'), String(first));
    assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), String(last));
    await checkDisplay(page, 0);
    await checkTiming(page);
    await checkLayout(page);

    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    const bytes = readFileSync(await download.path());
    assert.ok(bytes.equals(embedded(html, 'trace')), 'download differs from embedded trace');
    await page.setInputFiles('#file', {name: download.suggestedFilename(),
      mimeType: 'application/octet-stream', buffer: bytes});
    await page.waitForFunction(n => document.getElementById('cursor').textContent === String(n), first);
    assert.equal(await page.isVisible('#runControls'), false);
    await page.click('#display');
    await checkDisplay(page, 0);
    await page.click('#last');
    await checkDisplay(page, 30);
    assert.deepEqual(errors, []);
    console.log('Passed LCD timing, frame latch, pixel packing, layout and playback export.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
