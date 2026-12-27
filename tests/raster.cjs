// Compare the actual painted pixels against the native scanout snapshot.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {readTrace, encodeTrace, embedded} = require('./wire.cjs');

const cli = process.argv[2] || 'build/omega-program';
const live = readFileSync(process.argv[3] || 'build/color.html', 'utf8');
const playback = readFileSync(process.argv[4] || 'build/color_frame.html', 'utf8');
const segment = embedded(playback, 'trace');
const image = readTrace(segment).pixels;
const frame = 280896;
const fixture = (...args) => execFileSync(cli, ['trace', 'tests/raster.fab',
  '--raster', 'color', 'x', 'y', 'enable', '3', '2', '--set', '0', 'enable', '1',
  '--set', '0', 'data', '992', '--set', '1', 'x', '1', '--edges', '4', ...args]);

async function pixels(page, expected) {
  const bitmap = await page.locator('#framebuffer').evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from({length: data.length / 4}, (_, i) => {
      const [r, g, b, a] = data.subarray(i * 4, i * 4 + 4);
      if (a !== 255 || [r, g, b].some(v => (v & 7) !== (v >> 5))) throw Error('bad channel expansion');
      return (r >> 3) | ((g >> 3) << 5) | ((b >> 3) << 10);
    });
  });
  assert.deepEqual(bitmap, expected);
}

async function save(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  return readFileSync(await download.path());
}

async function open(page, bytes, first) {
  await page.setInputFiles('#file', {name: 'image.ftrace', mimeType: 'application/octet-stream', buffer: bytes});
  await page.waitForFunction(n => document.getElementById('wave').getAttribute('aria-valuemin') === String(n), first);
}

async function checkLive(page) {
  await page.setContent(live);
  await page.click('#startLive');
  assert.equal(await page.inputValue('#liveRate'), '0');
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'lcd.frame');
  await page.selectOption('#bpPhase', 'before');
  await page.selectOption('#bpKind', 'rise');
  await page.click('#bpSet');
  async function run(n) {
    await page.click('#play');
    await page.waitForFunction(edge => Number(document.getElementById('cursor').textContent) === edge,
      n * frame - 1, {timeout: 90000});
    await pixels(page, image);
  }
  await run(1);
  // The second frame shifts the palette, but the panel sees no strobes.
  const hold = readTrace(embedded(live, 'trace')).nodes.findIndex(n => n.name === 'hold');
  await page.click('[data-live-input="' + hold + '"]');
  await run(2);
  const bytes = await save(page);
  const capture = readTrace(bytes);
  assert.deepEqual(capture.pixels, image);
  assert(capture.edges.every(row => row.before[capture.panel.raster.enable] === 0));
  const first = capture.edges[0].edge;
  assert.deepEqual(bytes, execFileSync(cli, ['trace', 'samples/gba_lcd/color.fab',
    '--rom', 'samples/gba_lcd/chart.rom', '--raster', 'color', 'lcd.dot', 'lcd.line', 'sample', '240', '160',
    '--set', String(frame), 'hold', '1', '--edges', String(2 * frame), '--from', String(first)],
    {maxBuffer: 4 * 1024 * 1024}));
  await page.click('#exitLive');
  await page.click('#first');
  await pixels(page, Array(38400).fill(0));
  await open(page, bytes, first);
  await pixels(page, image);
  assert.equal(await page.isVisible('#startLive'), false);
}

async function checkPlayback(page) {
  await page.setContent(playback);
  assert.equal(await page.isVisible('#startLive'), false);
  await pixels(page, image);
  await page.click('#last');
  const rect = await page.locator('#framebuffer').boundingBox();
  const click = (x, y) => page.mouse.click(rect.x + rect.width * (x + 0.5) / 240, rect.y + rect.height * (y + 0.5) / 160);
  // The previous frame supplied the center. Its sample is outside the file.
  await click(120, 80);
  assert.match(await page.textContent('#notice'), /no retained write/i);
  assert.equal(await page.textContent('#cursor'), '284591');
  await click(34, 1);
  assert.equal(await page.textContent('#cursor'), String(frame + 1232 + 34 * 4 + 3));
  assert.equal(await page.textContent('#probe'), 'color');
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('#bits').then(s => parseInt(s, 2)), 0x015f);
  await page.click('#first');
  await pixels(page, image);
  assert.deepEqual(await save(page), segment);

  // The register updates to green when the panel samples red. A simultaneous
  // RAM write uses the new data. Preserve all three values when seeking.
  const mixed = fixture('--from', '1');
  await open(page, mixed, 1);
  await page.click('#display');
  await pixels(page, [31, 992, 0, 0, 0, 0]);
  await page.click('#ram');
  assert.equal(await page.textContent('[data-address="0"] output'), '0x03E0');
  assert.deepEqual(await save(page), mixed);
  const data = readTrace(mixed);
  const invalid = [
    {...data, panel: {...data.panel, signal: 1}},
    {...data, panel: {...data.panel, raster: {...data.panel.raster, enable: 2}}},
    {...data, panel: {...data.panel, raster: {...data.panel.raster, x: 999}}},
    {...data, pixels: data.pixels.slice(1)},
    {...data, pixels: [0, 0, 0, 0, 0, 0]},
    {...data, pixels: [...data.pixels, 0]},
    {...data, pixels: [31, 32768, 0, 0, 0, 0]},
    {...data, previous: {...data.previous, edge: 8}}
  ];
  for (const bad of invalid) {
    assert.equal(await page.evaluate(bytes => {
      try { decodeTrace(Uint8Array.from(bytes)); return true; } catch { return false; }
    }, [...encodeTrace(bad)]), false);
  }
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    for (const test of [checkPlayback, checkLive]) {
      const page = await browser.newPage({viewport: {width: 1380, height: 880}, acceptDownloads: true});
      const errors = [];
      page.on('pageerror', error => errors.push(error));
      page.setDefaultTimeout(15000);
      await test(page);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Passed BGR555 channel expansion, held display, pixel navigation, RAM, live save and raster import.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
