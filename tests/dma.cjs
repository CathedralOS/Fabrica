// Follow a cartridge transfer through the viewer, from the first completion
// pulse to a saved window in which every write has fallen out of history.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {readTrace, embedded} = require('./wire.cjs');

const cli = process.argv[2] || 'build/omega-program';
const live = readFileSync(process.argv[3] || 'build/dma.html', 'utf8');
const playback = readFileSync(process.argv[4] || 'build/dma_frame.html', 'utf8');
const sample = join(__dirname, '../samples/dma');
const rom = join(sample, 'scene.rom');
const media = readFileSync(rom);
const frame = 280896;
const recording = readTrace(embedded(playback, 'trace'));
const ids = Object.fromEntries(recording.nodes.map((node, i) => [node.name, i]));

// The cartridge stores 4 by 4 pixel blocks, with four padding bytes per row.
// Expand each BGR233 channel by repeating its high bits to make BGR555.
function scene(offset) {
  const expand = n => (n << 2) | (n >> 1);
  return Array.from({length: 240 * 160}, (_, i) => {
    const byte = media[offset + 64 * Math.floor(i / 960) + Math.floor(i % 240 / 4)];
    const blue = byte >> 6;
    return expand(byte & 7) | (expand((byte >> 3) & 7) << 5) |
      (((blue << 3) | (blue << 1) | (blue >> 1)) << 10);
  });
}
const day = scene(0), night = scene(4096);

async function checkPixels(page, expected) {
  const bitmap = await page.locator('#framebuffer').evaluate(canvas => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return Array.from({length: data.length / 4}, (_, i) =>
      (data[i*4] >> 3) | ((data[i*4+1] >> 3) << 5) | ((data[i*4+2] >> 3) << 10));
  });
  assert.deepEqual(bitmap, expected);
}

async function checkRam(page, offset, lastWrite) {
  await page.click('#ram');
  assert.equal(await page.isVisible('#partial'), false);
  if (lastWrite !== undefined) assert.match(await page.textContent('#lastWrite'), new RegExp('edge ' + lastWrite + '$'));
  for (const address of [0, 2528]) {
    await page.fill('#address', String(address));
    await page.press('#address', 'Enter');
    const words = await page.locator('#words output').allTextContents();
    assert.deepEqual(words.map(Number), [...media.subarray(offset + address, offset + address + 32)]);
  }
  await page.click('#display');
}

async function checkPlayback(page) {
  await page.setContent(playback);
  assert.equal(await page.isVisible('#startLive'), false);
  assert.equal(await page.textContent('#cursor'), String(frame + 1));
  assert.deepEqual(recording.pixels, day);
  assert.deepEqual(recording.words.slice(0, 2560), [...media.subarray(0, 2560)]);
  await checkPixels(page, day);
  await checkRam(page, 0);
  await page.click('#last');
  // The first line was repainted from the new bank. The remaining 159
  // lines still show the image from before the window.
  await checkPixels(page, [...night.slice(0, 240), ...day.slice(240)]);
  const box = await page.locator('#framebuffer').boundingBox();
  await page.mouse.click(box.x + box.width * 120.5 / 240, box.y + box.height * 0.5 / 160);
  assert.equal(await page.textContent('#cursor'), String(frame + 4 * 121));
  assert.equal(await page.textContent('#probe'), 'color');
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  assert.equal(parseInt(await page.textContent('#bits'), 2), night[120]);
}

async function checkLive(page) {
  await page.setContent(live);
  await page.click('#startLive');
  assert.equal(await page.inputValue('#liveRate'), '0');
  async function arm(signal, phase) {
    await page.click('#breakpoint');
    await page.fill('#bpSignal', signal);
    await page.selectOption('#bpPhase', phase);
    await page.selectOption('#bpKind', 'rise');
    await page.click('#bpSet');
  }
  async function run(edge) {
    await page.click('#play');
    await page.waitForFunction(() => document.getElementById('play').textContent === 'Run',
      undefined, {timeout: 120000});
    assert.equal(await page.textContent('#cursor'), String(edge));
    assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), String(edge));
  }

  // Five lines grant 992 cycles each. The remaining 160 transfers take
  // 213 clocks because the LCD reserves every fourth visible clock.
  const done = 5 * 1232 + 213;
  await arm('dma.done', 'after');
  await run(done);
  await page.click('[data-live-input="' + ids.night + '"]');
  await arm('lcd.frame', 'before');
  await run(frame);
  await checkPixels(page, recording.pixels);
  await checkRam(page, 0, done);
  await run(2 * frame);
  await checkPixels(page, night);
  await checkRam(page, 4096, frame + done);

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  const bytes = readFileSync(await download.path());
  const first = Number(await page.getAttribute('#wave', 'aria-valuemin'));
  assert.ok(first > frame + done);
  const native = execFileSync(cli, ['trace', join(sample, 'board.fab'), '--rom', rom,
    '--raster', 'color', 'lcd.dot', 'lcd.line', 'lcd.pixel', '240', '160',
    '--set', String(done + 1), 'night', '1', '--from', String(first), '--edges', String(2 * frame + 1)],
    {maxBuffer: 16 * 1024 * 1024});
  assert.ok(bytes.equals(native), 'saved live trace differs from native capture');
  const capture = readTrace(bytes);
  assert.deepEqual(capture.pixels, night);
  assert.deepEqual(capture.words.slice(0, 2560), [...media.subarray(4096, 4096 + 2560)]);

  await page.click('#exitLive');
  await page.setInputFiles('#file', {name: 'night.ftrace', mimeType: 'application/octet-stream', buffer: bytes});
  await page.waitForFunction(n => document.getElementById('cursor').textContent === String(n), first);
  assert.equal(await page.isVisible('#startLive'), false);
  await checkPixels(page, night);
  await checkRam(page, 4096);
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    for (const check of [checkPlayback, checkLive]) {
      const page = await browser.newPage({viewport: {width: 1380, height: 860}, acceptDownloads: true});
      const errors = [];
      page.on('pageerror', error => errors.push(error));
      page.setDefaultTimeout(15000);
      await check(page);
      assert.deepEqual(errors, []);
      await page.close();
    }
    console.log('Passed DMA completion, day and night scanout, rolling VRAM and native trace comparison.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
