// Check the recorded VBlank copy and live HBlank scroll against the cartridge.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {embedded, readTrace} = require('./wire.cjs');

const live = readFileSync(process.argv[2] || 'build/waterfall.html', 'utf8');
const frame = readFileSync(process.argv[3] || 'build/waterfall_frame.html', 'utf8');
const {pixels, words, nodes, edges} = readTrace(embedded(frame, 'trace'));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
const at = edge => edges[edge - edges[0].edge];
const rom = readFileSync('samples/thumb/waterfall.rom');

// The background is run-length encoded. The animated rows and both
// spray patterns are uncompressed so the DMA channel can read them.
const backdrop = [];
for (let pos = 0x200; pos < 0x2e00; pos += 4) {
  const count = rom.readUInt16LE(pos);
  if (!count) break;
  backdrop.push(...Array(count).fill(rom.readUInt16LE(pos + 2)));
}
assert.equal(backdrop.length, 38400);
function image(phase) {
  const result = [...backdrop];
  const spray = phase & 4 ? 0x3d00 : 0x2e00;
  for (let i = 0; i < 64 * 240; i++) {
    result[48 * 240 + i] = rom.readUInt16LE(0x4c00 + phase * 480 + 2 * i);
  }
  for (let i = 0; i < 8 * 240; i++) result[112 * 240 + i] = rom.readUInt16LE(spray + 2 * i);
  return result;
}

const first = image(0), fast = image(28);
assert.deepEqual(pixels, first);
assert.deepEqual(words.slice(0, 38400), first);
assert.equal(at(478015).before[id['screen.vstart']], 1);
assert.equal(at(478015).after[id['dma.busy']], 1);
assert.equal(at(478015).before[id['cpu.r7']], 28);
for (let i = 0; i < 2; i++) {
  const {before} = at(478016 + i);
  assert.equal(before[id.bus_address], 0x08003d00 + 2 * i);
  assert.equal(before[id.memory], fast[112 * 240 + i]);
  assert.equal(before[id.write], 0);
}
// The first low half waits six clocks. The count changes only after
// the high half commits, while the LCD still shows the completed scan.
for (let edge = 478018; edge <= 478025; edge++) {
  const {before, after} = at(edge);
  const high = Number(edge === 478025);
  assert.equal(before[id.pc], at(478016).before[id.pc]);
  assert.equal(before[id.bus_address], 0x0600d200 + 2 * high);
  assert.equal(before[id.bus_data], fast[112 * 240 + high]);
  assert.equal(before[id.write], Number(edge >= 478024));
  assert.equal(after[id['dma.remaining']], 960 - high);
}

async function picture(page) {
  return page.locator('#framebuffer').evaluate(canvas => {
    const rgba = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return Array.from({length: rgba.length / 4}, (_, i) =>
      (rgba[4*i] >> 3) | ((rgba[4*i+1] >> 3) << 5) | ((rgba[4*i+2] >> 3) << 10));
  });
}

async function check() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', err => errors.push(err));
    await page.setContent(frame);
    assert.deepEqual(await picture(page), first);
    await page.click('#last');
    assert.deepEqual(await picture(page), first);
    await page.goto('about:blank');
    await page.setContent(live);
    await page.click('#startLive');
    await page.click('#breakpoint');
    await page.fill('#bpSignal', 'screen.vblank');
    await page.selectOption('#bpPhase', 'after');
    await page.selectOption('#bpKind', 'rise');
    await page.click('#bpSet');
    async function scan(edge, expected, phase) {
      await page.click('#play');
      await page.waitForFunction(n => Number(document.getElementById('cursor').textContent) === n,
        edge, {timeout: 120000});
      assert.deepEqual(await picture(page), expected);
      assert.equal(Number(await page.textContent('#signal' + id['cpu.r7'] + ' output')), phase);
    }
    // r7 selects the next scan. B pauses even while A is held.
    await scan(197119, Array(38400).fill(0), 0);
    await page.keyboard.down('x');
    await scan(478015, first, 28);
    await page.keyboard.down('z');
    await scan(758911, fast, 28);
    await page.keyboard.up('x');
    await page.keyboard.up('z');
    await scan(1039807, fast, 27);
    await scan(1320703, image(27), 26);
    assert.deepEqual(errors, []);
    console.log('Passed waterfall VBlank stall, live HBlank scroll, boost, pause and resume.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
