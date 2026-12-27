// Verify the color panel and its RAM source independently during a palette change.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {readTrace, embedded} = require('./wire.cjs');

const {execFileSync} = require('node:child_process');
const cli = process.argv[2] || 'build/omega-program';
const live = readFileSync(process.argv[3] || 'build/framebuffer.html', 'utf8');
const playback = readFileSync(process.argv[4] || 'build/framebuffer_frame.html', 'utf8');
const bytes = embedded(playback, 'trace');
const {pixels, words, nodes} = readTrace(bytes);
const dusk = words.slice(0, 38400);
assert.notDeepEqual(pixels, dusk);

async function panel(page, expected) {
  const actual = await page.locator('#framebuffer').evaluate(canvas => {
    const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return Array.from({length: rgba.length / 4}, (_, i) =>
      (rgba[i*4] >> 3) | ((rgba[i*4+1] >> 3) << 5) | ((rgba[i*4+2] >> 3) << 10));
  });
  assert.deepEqual(actual, expected);
}

async function save(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  return readFileSync(await file.path());
}

async function check(browser) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(30000);
  await page.setContent(playback);
  const earlier = await page.evaluate(() => ramOrigin('screen.color', 281035, 'before'));
  assert.equal(earlier.kind, 'unknown');
  assert.equal(earlier.value, dusk[34]);
  await panel(page, pixels);
  await page.click('#ram');
  await page.fill('#address', '38399');
  await page.press('#address', 'Enter');
  assert.equal(Number(await page.textContent('[data-address="38399"] output')), dusk[38399]);
  await page.click('#display');
  await page.click('#last');
  await panel(page, [...dusk.slice(0, 240), ...pixels.slice(240)]);
  assert.ok(bytes.equals(await save(page)));

  await page.goto('about:blank');
  await page.setContent(live);
  await page.click('#last');
  const rect = await page.locator('#framebuffer').boundingBox();
  // Pixel 34 is sampled at edge 139 from the synchronous read at 138.
  // The write at 137 was to a different address with the same color.
  await page.mouse.click(rect.x + rect.width * 34.5 / 240, rect.y + rect.height * 0.5 / 160);
  assert.equal(await page.textContent('#cursor'), '139');
  await page.click('#ram');
  assert.equal(await page.textContent('#wordSource'), 'Data out · read 0x0022 at edge 138');
  assert.match(await page.textContent('#lastWrite'), /edge 138$/);
  assert.equal(await page.textContent('#writer'), 'Go to write at edge 34');
  const color = await page.textContent('#readData');
  const origin = await page.evaluate(() => ramOrigin('screen.color', 139, 'before'));
  const nativeOrigin = (edge, ...drives) => execFileSync(cli, [
    'ram', 'samples/framebuffer/board.fab', 'screen.color', String(edge), 'before',
    '--rom', 'samples/framebuffer/lake.rom', ...drives
  ]).toString().trim();
  assert.equal(nativeOrigin(139),
    `screen.color[${origin.address}] = ${origin.value}, read at edge ${origin.readEdge}, written by ${origin.dataSignal} at edge ${origin.writeEdge}`);
  // A later segment has the picture and RAM but lacks the earlier write.
  // Replaying the same input log can recover it beyond the trace window.
  assert.equal(nativeOrigin(281035, '--set', '197120', 'dusk', '1'),
    `screen.color[34] = ${dusk[34]}, read at edge 281034, written by screen.data at edge 197155`);
  await page.click('#writer');
  assert.equal(await page.textContent('#cursor'), '34');
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('#probe'), 'screen.data');
  assert.equal(parseInt(await page.textContent('#bits'), 2), Number(color));
  await page.click('#display');
  await page.click('#last');
  await page.click('#startLive');
  const change = Number(await page.textContent('#cursor')) + 1;
  const input = nodes.findIndex(n => n.name === 'dusk');
  await page.click('[data-live-input="' + input + '"]');
  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'screen.frame');
  await page.selectOption('#bpPhase', 'before');
  await page.selectOption('#bpKind', 'rise');
  await page.click('#bpSet');
  for (const [frame, image] of [[1, pixels], [2, dusk]]) {
    await page.click('#play');
    await page.waitForFunction(edge => Number(document.getElementById('cursor').textContent) === edge,
      frame * 280896 - 1, {timeout: 90000});
    await panel(page, image);
    if (frame === 1) {
      const saved = await save(page);
      const capture = readTrace(saved);
      const native = execFileSync(cli, ['trace', 'samples/framebuffer/board.fab',
        '--rom', 'samples/framebuffer/lake.rom', '--raster', 'screen.color', 'screen.dot',
        'screen.line', 'screen.pixel', '240', '160', '--set', String(change), 'dusk', '1',
        '--from', String(capture.edges[0].edge), '--edges', '280896'], {maxBuffer: 8 * 1024 * 1024});
      assert.ok(saved.equals(native));
      assert.deepEqual(capture.pixels, pixels);
      assert.deepEqual(capture.words, words);
    }
  }
  assert.deepEqual(errors, []);
  console.log('Passed separate display and 65,536-word RAM playback, export and live redraw.');
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
