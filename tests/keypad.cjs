// Compare live keyboard input and LCD scans to a native interrupt recording.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');
const {embedded, readTrace} = require('./wire.cjs');

const live = readFileSync(process.argv[2] || 'build/keypad.html', 'utf8');
const frame = readFileSync(process.argv[3] || 'build/keypad_frame.html', 'utf8');
const {pixels, words, nodes, edges} = readTrace(embedded(frame, 'trace'));
const id = Object.fromEntries(nodes.map(({name}, i) => [name, i]));
// B was released after the LCD had already scanned it. The display
// still shows the pressed button while video RAM holds the new color.
assert.notDeepEqual(pixels, words.slice(0, 38400));
const at = edge => edges[edge - edges[0].edge];
assert.equal(at(478015).before[id.keys], 0x1ee);
assert.equal(at(478016).before[id.keys], 0x1ec);
assert.equal(at(478016).before[id['keypad.request']], 1);
assert.equal(at(478016).after[id['irq.pending']], 0x1000);
for (let edge = 478035; edge <= 478041; edge++) {
  const {before, after} = at(edge);
  assert.equal(before[id['cpu.address']], 0x04000203);
  assert.equal(before[id['irq.line']], 1);
  assert.equal(before[id.commit], Number(edge === 478041));
  assert.equal(after[id['irq.line']], Number(edge !== 478041));
}
assert.equal(at(478042).before[id['cpu.r7']], 1);
assert.equal(at(478042).after[id['cpu.r7']], 2);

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
    for (const key of ['x', 'd', 'q', 'z']) await page.keyboard.down(key);
    assert.deepEqual(await scan(478015), pixels);
    const count = async () => Number(await page.textContent('#signal' + id['cpu.r7'] + ' output'));
    assert.equal(await count(), 1);
    await page.keyboard.up('z');
    await page.click('#next');
    await page.keyboard.down('z');
    const next = await scan(758911);
    assert.equal(await count(), 2);
    const changes = [];
    next.forEach((v, i) => {
      if (v !== pixels[i]) changes.push(i);
    });
    assert.ok(changes.length > 0);
    for (const i of changes) {
      const x = i % 240, y = Math.floor(i / 240);
      assert.ok(x >= 123 && x <= 135 && y >= 72 && y <= 92);
    }
    assert.deepEqual(errors, []);
    console.log('Passed keypad playback, live A+B interrupts and LCD counter updates.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
