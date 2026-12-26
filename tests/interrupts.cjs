// Exercise the two interrupt sources through the packaged viewer.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {embedded, readEngine} = require('./wire.cjs');

const html = readFileSync(process.argv[2] || 'build/interrupts.html', 'utf8');
const {media} = readEngine(embedded(html, 'engine'));

function scene(bank, x, y, status) {
  const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
  const text = 'X:' + hex(x) + 'Y:' + hex(y);
  const bit = (byte, column) => (byte >> (7 - column % 8)) & 1;
  return Array.from({length: 64 * 32}, (_, i) => {
    const u = i % 64, v = Math.floor(i / 64);
    if (status && v >= 24) {
      const glyph = text.charCodeAt(Math.floor(u / 8));
      return bit(media[6144 + glyph * 8 + v - 24], u);
    }
    const column = (x + u) % 256, row = (y + v) % 256;
    const tile = media[bank * 1024 + Math.floor(row / 8) * 32 + Math.floor(column / 8)];
    return bit(media[4096 + tile * 8 + row % 8], column);
  });
}

async function checkDisplay(page, bank, x, y, status = true) {
  const pixels = await page.locator('#framebuffer').evaluate(canvas => {
    const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return Array.from({length: image.width * image.height}, (_, i) => Number(image.data[4*i+1] > 128));
  });
  assert.deepEqual(pixels, scene(bank, x, y, status),
    'map ' + bank + ' at (' + x + ', ' + y + '), status ' + status);
}

async function checkBreakpoints(page, signal) {
  async function arm(name, phase) {
    await page.click('#breakpoint');
    await page.fill('#bpSignal', name);
    await page.selectOption('#bpPhase', phase);
    await page.selectOption('#bpKind', 'eq');
    await page.fill('#bpValue', '1');
    await page.click('#bpSet');
  }
  async function next(edge, name, phase) {
    await page.click('#bpNext');
    assert.equal(await page.textContent('#cursor'), String(edge));
    assert.equal(await page.textContent('#probe'), name);
    assert.equal(await page.getAttribute('#' + phase, 'aria-pressed'), 'true');
    assert.equal(await page.textContent('#bits'), '1');
  }
  await page.click('#first');
  await arm('cpu.sleeping', 'after');
  await next(1, 'cpu.sleeping', 'after');
  await arm('cpu.accept', 'before');
  // The raster interrupt wakes the CPU during the initial scan. The
  // frame interrupt wakes it again on the first edge of the next scan.
  for (const edge of [188, 256]) {
    await next(edge, 'cpu.accept', 'before');
    assert.equal(await signal('cpu.sleeping'), '1');
    await page.click('#after');
    assert.equal(await signal('cpu.sleeping'), '0');
    assert.equal(await signal('cpu.handling'), '1');
  }
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await page.setContent(html);
    await page.click('#display');
    const ids = await page.evaluate(() => Object.fromEntries(trace.nodes.map((n, i) => [n.name, i])));
    const signal = name => page.textContent('#signal' + ids[name] + ' output');
    const toggle = name => page.click('[data-live-input="' + ids[name] + '"]');
    let held = '';
    async function frame(keys, bank, x, y, status = true) {
      for (const key of held) if (!keys.includes(key)) await page.keyboard.up(key);
      for (const key of keys) if (!held.includes(key)) await page.keyboard.down(key);
      held = keys;
      await page.evaluate(() => advanceLive(256));
      await checkDisplay(page, bank, x, y, status);
    }

    assert.equal(await page.textContent('#cursor'), '255');
    await checkDisplay(page, 1, 0, 0);
    await page.click('#startLive');
    // The frame handler changes the next scan. Both the map and the
    // hexadecimal coordinates must refer to the same active viewport.
    await frame('awx', 1, 0, 0);
    await frame('ax', 2, 255, 255);
    await frame('', 2, 254, 255);
    await toggle('hide');
    await frame('', 1, 254, 255, false);
    await toggle('hide');
    await frame('ds', 1, 254, 255);
    await frame('d', 1, 255, 0);
    await frame('ds', 1, 0, 0);
    await frame('', 1, 1, 1);

    await toggle('reset');
    await page.click('#next');
    assert.equal(await signal('cpu.enabled'), '0');
    assert.equal(await signal('cpu.sleeping'), '0');
    await toggle('reset');
    await frame('', 1, 0, 0);
    await page.click('#exitLive');
    assert.equal(await page.textContent('#cursor'), '255');
    await checkDisplay(page, 1, 0, 0);
    await page.click('#last');
    await checkDisplay(page, 1, 3, 2);
    await checkBreakpoints(page, signal);
    assert.deepEqual(errors, []);
    console.log('Passed live scrolling, raster status, reset, recording restoration and interrupt breakpoints.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
