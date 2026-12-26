// A late trigger, a partial frame in the opening snapshot and a long tail.
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {readTrace, encodeTrace} = require('./wire.cjs');

const binary = process.argv[2] || 'build/omega-program';
const sample = join(__dirname, '../samples/interrupts');
const rom = join(sample, 'program.rom');
const media = readFileSync(rom);
const bytes = execFileSync(binary, ['trace', join(sample, 'board.fab'), '--rom', rom,
  '--framebuffer', 'screen', '64', '32', '--edges', '68000', '--set', '256', 'right', '1',
  '--until', 'scan.active_x', 'after', 'eq', '255', '--last', '128', '--after', '256']);

function picture(x) {
  const status = 'X:' + x.toString(16).toUpperCase().padStart(2, '0') + 'Y:00';
  return Array.from({length: 256}, (_, address) => {
    const y = Math.floor(address / 8), column = address % 8;
    if (y >= 24) return media[6144 + status.charCodeAt(column) * 8 + y - 24];
    let byte = 0;
    for (let i = 0; i < 8; ++i) {
      const u = (x + column * 8 + i) % 256;
      const tile = media[1024 + Math.floor(y / 8) * 32 + Math.floor(u / 8)];
      const row = media[4096 + tile * 8 + y % 8];
      byte = byte * 2 + ((row >> (7 - u % 8)) & 1);
    }
    return byte;
  });
}

async function checkDisplay(page, expected) {
  await page.click('#display');
  const screen = await page.locator('#framebuffer').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const result = [];
    for (let p = 0; p < pixels.length; p += 32) {
      let byte = 0;
      for (let bit = 0; bit < 8; ++bit) byte = byte * 2 + Number(pixels[p + 4 * bit + 1] > 128);
      result.push(byte);
    }
    return result;
  });
  assert.deepEqual(screen, expected);
}

async function checkRam(page, expected, lastWrite) {
  await page.click('#ram');
  await page.selectOption('#bank', {label: 'screen'});
  assert.equal(await page.isVisible('#partial'), false);
  assert.match(await page.textContent('#lastWrite'), new RegExp('edge ' + lastWrite + '$'));
  await page.fill('#address', '0');
  await page.press('#address', 'Enter');
  for (let start = 0; start < expected.length; start += 32) {
    if (start) await page.click('#memNext');
    const words = await page.locator('#words output').allTextContents();
    assert.deepEqual(words.map(Number), expected.slice(start, start + 32));
  }
}

async function open(page, buffer, first, last) {
  await page.setInputFiles('#file', {name: 'fabrica-' + first + '-' + last + '.ftrace',
    mimeType: 'application/octet-stream', buffer});
  await page.waitForFunction(n => document.getElementById('cursor').textContent === String(n), first);
  assert.equal(await page.getAttribute('#wave', 'aria-valuemin'), String(first));
  assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), String(last));
  assert.equal(await page.isVisible('#startLive'), false);
}

async function checkWindow(page) {
  assert.equal(bytes.toString('ascii', 0, 4), 'FTR2');
  await open(page, bytes, 65408, 65791);
  // At the predecessor, the scan has written exactly half the display
  // at X=254. The bottom half still contains the X=253 map and glyphs.
  const prior = picture(253), current = picture(254);
  const composite = n => [...current.slice(0, n), ...prior.slice(n)];
  await checkDisplay(page, composite(129));
  await page.click('#before');
  await checkRam(page, composite(128), 65407);
  await page.click('#after');
  await checkRam(page, composite(129), 65408);

  await page.click('#breakpoint');
  await page.fill('#bpSignal', 'scan.active_x');
  await page.selectOption('#bpPhase', 'after');
  await page.selectOption('#bpKind', 'eq');
  await page.fill('#bpValue', '255');
  await page.click('#bpSet');
  await page.click('#bpNext');
  assert.equal(await page.textContent('#cursor'), '65535');
  assert.equal(await page.textContent('#probe'), 'scan.active_x');
  assert.equal(await page.textContent('#bits'), '11111111');
  await checkDisplay(page, current);
  await page.click('#bpNext');
  assert.equal(await page.textContent('#cursor'), '65536');
  await page.click('#bpPrev');
  assert.equal(await page.textContent('#cursor'), '65535');

  await page.click('#last');
  assert.equal(await page.textContent('#cursor'), '65791');
  await checkDisplay(page, picture(255));
  await checkRam(page, picture(255), 65791);
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  assert.match(file.suggestedFilename(), /65408-65791\.ftrace$/);
  assert.ok(readFileSync(await file.path()).equals(bytes), 'window export differs from the CLI');
}

async function checkLongLabels(page) {
  // Relabel the same short window at the top of the unsigned edge range.
  const trace = readTrace(bytes);
  const last = 0xffffffff, shift = last - trace.edges.at(-1).edge;
  for (const row of [trace.previous, ...trace.edges]) row.edge += shift;
  await open(page, encodeTrace(trace), trace.edges[0].edge, last);
  await page.click('#last');
  assert.equal(await page.textContent('#cursor'), String(last));
  for (const width of [1440, 1160, 761, 390, 320]) {
    await page.setViewportSize({width, height: 850});
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const layout = await page.evaluate(() => {
      const items = [...document.querySelectorAll('header button, header select, #edge, #filename')]
        .map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
      const overlap = items.some((r, i) => r.left < 0 || r.right > innerWidth ||
        items.slice(0, i).some(s => r.left < s.right && s.left < r.right && r.top < s.bottom && s.top < r.bottom));
      return {overlap, tickWidth};
    });
    assert.equal(layout.overlap, false, 'header overlap at width ' + width);
    assert.ok(layout.tickWidth >= 74, 'compressed ten-digit tick at width ' + width);
  }
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}, acceptDownloads: true});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await page.setContent(readFileSync(join(__dirname, '../source/distribution/viewer/index.html'), 'utf8'));
    await checkWindow(page);
    await checkLongLabels(page);
    assert.deepEqual(errors, []);
    console.log('Passed long-window RAM, display, breakpoints, exact export and ten-digit labels.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
