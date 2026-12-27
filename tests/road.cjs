// Compare the live LCD with the native VBlank snapshot. Hold both
// controls through the keypad read and inspect the next scan.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {embedded, readTrace} = require('./wire.cjs');

const live = readFileSync(process.argv[2] || 'build/road.html', 'utf8');
const frame = readFileSync(process.argv[3] || 'build/road_frame.html', 'utf8');
const {pixels, words, nodes, edges} = readTrace(embedded(frame, 'trace'));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
assert.deepEqual(pixels, words.slice(0, 38400));
const at = edge => edges[edge - edges[0].edge];
assert.equal(at(478015).before[id['lcd.requests']], 1);
assert.equal(at(478015).after[id['irq.pending']], 1);
assert.equal(at(478020).before[id.commit], 1);
assert.equal(at(478020).after[id['irq.pending']], 0);
assert.equal(at(478027).before[id.read_data], 0x3ee);
assert.equal(at(478031).after[id['cpu.r7']], 4);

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
    assert.deepEqual(await scan(478015), pixels);
    await page.keyboard.down('d');
    await page.keyboard.down('x');
    const next = await scan(758911);
    await page.keyboard.up('d');
    await page.keyboard.up('x');
    assert.equal(Number(await page.textContent('#signal' + id['cpu.r7'] + ' output')), 4);
    assert.deepEqual(next.slice(0, 240 * 64), pixels.slice(0, 240 * 64));
    // The upper car is identical in both poses. The exhaust changes.
    const rom = readFileSync('samples/thumb/road.rom');
    let flames = 0;
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 48; x++) {
        const offset = y * 128 + 2 * x;
        const normal = rom.readUInt16LE(0xe000 + offset);
        const boost = rom.readUInt16LE(0xf000 + offset);
        if (normal) assert.equal(pixels[(120+y)*240 + 80+x], normal);
        if (boost) assert.equal(next[(120+y)*240 + 144+x], boost);
        if (boost && !normal) flames++;
      }
    }
    assert.ok(flames > 0);
    assert.deepEqual(errors, []);
    console.log('Passed live scanline rendering, VBlank playback, right lane and boost.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
