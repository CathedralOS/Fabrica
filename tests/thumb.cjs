// Press the viewer's real action key and inspect both pictures. No host
// code switches images or populates VRAM during the run.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright');
const {readTrace, embedded, encodeTrace} = require('./wire.cjs');

const cli = process.argv[2] || 'build/omega-program';
const live = readFileSync(process.argv[3] || 'build/thumb.html', 'utf8');
const playback = readFileSync(process.argv[4] || 'build/thumb_key.html', 'utf8');
const bytes = embedded(playback, 'trace');
const {nodes, words, pixels, edges} = readTrace(bytes);
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const rom = readFileSync('samples/thumb/program.rom');
function image(offset) {
  const result = [];
  for (let i = offset; i + 3 < rom.length; i += 4) {
    const count = rom.readUInt16LE(i);
    if (!count) break;
    assert(result.length + count <= 38400);
    result.push(...Array(count).fill(rom.readUInt16LE(i + 2)));
  }
  assert.equal(result.length, 38400);
  return result;
}
const splash = image(0x100), rocket = image(0x8100);
assert.deepEqual(pixels, splash);
assert.deepEqual(words.slice(0, 38400), splash);
const key = edges.find(row => row.before[id.action] && row.before[id['cpu.load']] && row.before[id.at_keys]);
assert.equal(key.edge, 478016);
assert.equal(key.after[id['cpu.r4']], 0x3fe);
assert.equal(edges.find(row => row.before[id.write]).edge, 478040);

async function panel(page, expected) {
  const actual = await page.locator('#framebuffer').evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    return Array.from({length: data.length / 4}, (_, i) =>
      (data[4*i] >> 3) | ((data[4*i+1] >> 3) << 5) | ((data[4*i+2] >> 3) << 10));
  });
  assert.deepEqual(actual, expected);
}
async function save(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  return readFileSync(await download.path());
}

async function check(page) {
  await page.setContent(playback);
  await panel(page, splash);
  await page.click('#last');
  // The CPU has written part of the rocket, but sampling is disabled.
  await panel(page, splash);
  assert.ok((await save(page)).equals(bytes));
  await page.goto('about:blank');
  await page.setContent(live);
  assert.ok(embedded(live, 'trace').equals(execFileSync(cli, ['trace', 'samples/thumb/board.fab',
    '--rom', 'samples/thumb/program.rom', '--raster', 'screen.color', 'screen.dot', 'screen.line',
    'sample', '240', '160', '--edges', '256'])));
  await page.click('#startLive');
  assert.equal(await page.inputValue('#liveRate'), '0');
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
    await panel(page, [Array(38400).fill(0), splash, splash, rocket][i]);
  }
  const saved = await save(page);
  const capture = readTrace(saved);
  assert.ok(saved.equals(encodeTrace(capture)));
  assert.deepEqual(capture.words.slice(0, 38400), rocket);
  assert.equal(capture.edges.at(-1).after[id['cpu.fault']], 0);
  await page.click('#exitLive');
  await page.setInputFiles('#file', {name: 'rocket.ftrace', mimeType: 'application/octet-stream', buffer: saved});
  await page.waitForFunction(n => document.getElementById('cursor').textContent === String(n),
    capture.edges[0].edge);
  await page.click('#last');
  await panel(page, rocket);
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(30000);
    await check(page);
    assert.deepEqual(errors, []);
    console.log('Passed live Thumb boot, X key, display gating, cartridge pictures, save and reimport.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
