// Drive the viewer's action and direction keys and inspect both pictures. No host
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
const grayscale = splash.map(pixel => ((pixel >> 5) & 31) * 0x421);
assert.deepEqual(pixels, splash);
assert.deepEqual(words.slice(0, 38400), splash);
const key = edges.find(row => row.before[id.action] && row.before[id['cpu.load']] && row.before[id.at_keys]);
assert.equal(key.edge, 478017);
assert.equal(key.before[id['cpu.pc']], 0x08000040);
assert.equal(key.before[id.right], 1);
assert.equal(key.after[id['cpu.r4']], 0x3ee);
const at = edge => edges[edge - edges[0].edge];
// TST sets Z without losing the direction bit needed by the drawing loop.
assert.equal(at(478018).after[id['cpu.z']], 1);
assert.equal(at(478018).after[id['cpu.r4']], 0x3ee);
assert.equal(at(478021).after[id['cpu.r6']], 0x8000);
assert.equal(at(478025).after[id['cpu.r7']], 0x421);
// Follow both halfwords of each BL, the nested BX LR and the outer BX r8.
// The first run has just one pixel, so the store loop falls through.
const path = [0x24, 0x26, 0x5e, 0x60, 0x62, 0x64, 0x66, 0x72, 0x74,
  0x76, 0x78, 0x68, 0x6a, 0x6c, 0x6e, 0x70, 0x28];
for (let i = 0; i + 1 < path.length; i++) {
  const row = at(478044 + i);
  assert.equal(row.before[id['cpu.pc']], 0x08000000 + path[i]);
  assert.equal(row.after[id['cpu.pc']], 0x08000000 + path[i + 1]);
  if (row.edge >= 478046) assert.equal(row.after[id['cpu.r8']], 0x08000029);
}
assert.equal(at(478044).after[id['cpu.r14']], 0x08000028);
assert.equal(at(478049).after[id['cpu.r14']], 0x08000068);
assert.equal(at(478045).after[id['cpu.r14']], 0x08000029);
assert.equal(at(478050).after[id['cpu.r14']], 0x08000069);
assert.equal(at(478054).before[id['cpu.r14']], 0x08000069);
const multiply = at(478053);
assert.equal(multiply.before[id['cpu.r5']], 0x1c);
assert.equal(multiply.after[id['cpu.r5']], 0x739c);
const stores = edges.filter(row => row.before[id.write]);
assert.equal(stores[0].edge, 478055);
for (const [i, {before}] of stores.entries()) {
  assert.equal(before[id['cpu.pc']], 0x08000068);
  assert.equal(before[id.address], i);
  assert.equal(before[id.color], ((rocket[i] >> 5) & 31) * 0x421);
}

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

  async function vblank(number, expected, keys = 0x3ff) {
    await page.click('#play');
    await page.waitForFunction(target => Number(document.getElementById('cursor').textContent) === target,
      197119 + (number - 1) * 280896, {timeout: 120000});
    assert.equal(Number(await page.textContent('#signal' + id.keys + ' output')), keys);
    await panel(page, expected);
  }
  await vblank(1, Array(38400).fill(0));
  await vblank(2, splash);
  await page.keyboard.down('x');
  await vblank(3, splash, 0x3fe);
  await page.keyboard.up('x');
  await vblank(4, rocket);
  const saved = await save(page);
  const capture = readTrace(saved);
  assert.ok(saved.equals(encodeTrace(capture)));
  assert.deepEqual(capture.words.slice(0, 38400), rocket);
  assert.equal(capture.edges.at(-1).after[id['cpu.fault']], 0);

  // D and X drive active-low bits 4 and 0. The previous frame stays
  // visible during the redraw, and the new scan outlasts the key press.
  await page.keyboard.down('d');
  await page.keyboard.down('x');
  await vblank(5, rocket, 0x3ee);
  await page.keyboard.up('x');
  await page.keyboard.up('d');
  await vblank(6, grayscale);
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
    console.log('Passed live Thumb boot, X color and D+X grayscale redraws, display gating, save and reimport.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
