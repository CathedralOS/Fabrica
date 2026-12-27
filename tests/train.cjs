// Compare live keyboard input and LCD scans to a native interrupt recording.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {embedded, readTrace} = require('./wire.cjs');

const live = readFileSync(process.argv[2] || 'build/train.html', 'utf8');
const frame = readFileSync(process.argv[3] || 'build/train_frame.html', 'utf8');
const {pixels, words, nodes, edges} = readTrace(embedded(frame, 'trace'));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
// A completed scan displays column zero. DMA has since repainted nearly
// all of the scrolling band at offset 315, wrapping each row at the seam.
const rom = readFileSync('samples/thumb/train.rom');
const at = edge => edges[edge - edges[0].edge];
const next = [...pixels];
for (let row = 0; row < 88; row++) {
  for (let x = 0; x < 240; x++) {
    const i = (row + 30) * 240 + x;
    assert.equal(pixels[i], rom.readUInt16LE(0x2400 + (row * 320 + x) * 2));
    next[i] = rom.readUInt16LE(0x2400 + (row * 320 + (x + 315) % 320) * 2);
  }
}
assert.notDeepEqual(next, pixels);
const written = 118 * 240 - at(522832).before[id['dma.remaining']];
assert.deepEqual(words.slice(0, written), next.slice(0, written));
assert.deepEqual(words.slice(written, 38400), pixels.slice(written));
for (let edge = 522841; edge <= 522847; edge++) {
  const {before, after} = at(edge);
  const accepted = Number(edge === 522847);
  assert.equal(before[id.pc], 0xc2);
  assert.equal(before[id.bus_address], 0x0600dd3e);
  assert.equal(before[id.bus_data], next[118 * 240 - 1]);
  assert.equal(before[id.write], accepted);
  assert.equal(before[id['dma.request']], accepted);
  assert.equal(after[id['dma.busy']], 1 - accepted);
  assert.equal(after[id['irq.pending']], accepted << 11);
}
assert.equal(at(522848).after[id.pc], 0xc4);
assert.equal(at(522859).before[id['irq.line']], 1);
assert.equal(at(522859).after[id['irq.line']], 0);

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
    async function scan(edge) {
      await page.click('#play');
      await page.waitForFunction(n => Number(document.getElementById('cursor').textContent) === n,
        edge, {timeout: 120000});
      return picture(page);
    }
    assert.ok((await scan(197119)).every(v => !v));
    await page.keyboard.down('d');
    await page.keyboard.down('x');
    assert.deepEqual(await scan(478015), pixels);
    assert.deepEqual(await scan(758911), next);
    assert.equal(Number(await page.textContent('#signal' + id['cpu.r7'] + ' output')), 315);
    await page.keyboard.up('d');
    await page.keyboard.up('x');
    await page.keyboard.down('z');
    assert.deepEqual(await scan(1039807), next);
    assert.deepEqual(errors, []);
    console.log('Passed train playback, final DMA3 write, live reverse scroll and pause.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
