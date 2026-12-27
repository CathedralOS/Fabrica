const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');
const { readEngine, encodeEngine, embedded, base64 } = require('./wire.cjs');

const root = process.argv[2] || 'build/handheld-scenario';
const html = readFileSync(root + '.html', 'utf8');
const bytes = readFileSync(root + '.ftrace');

async function check(browser) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.setContent(html);
  await page.waitForSelector('#startLive');
  assert.equal(await page.textContent('#filename'), 'Button scenario');
  assert.equal(await page.textContent('#cursor'), '219');
  assert.equal(await page.inputValue('#rate'), '64');
  const picture = () => page.locator('#framebuffer').evaluate((canvas) => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, 16, 16);
    return Array.from({ length: 256 }, (_, i) => data[4 * i + 1] > 128);
  });
  const heart = readFileSync('samples/handheld/program.rom').subarray(42, 74);
  const expected = Array.from({ length: 256 }, (_, i) => !!(heart[i >> 3] & (128 >> (i % 8))));
  assert.deepEqual(await picture(), expected);
  await page.click('#play');
  await page.waitForFunction(() => document.getElementById('cursor').textContent === '514');
  assert.deepEqual(await picture(), expected.map((lit) => !lit));
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
  assert.deepEqual(readFileSync(await file.path()), bytes);

  // A redundant drive changes the script's requested actions without
  // changing even one wire value. The ordinary circuit check still passes.
  const engine = readEngine(embedded(html, 'engine'));
  engine.inputs.unshift([0, 1, 0]);
  const changed = base64(encodeEngine(engine));
  await page.goto('about:blank');
  await page.setContent(html.replace(/(id="engine">)[^<]*/, (_, prefix) => prefix + changed));
  await page.waitForSelector('#startLive');
  assert.match(await page.textContent('#notice'), /Scenario verification failed/);
  assert.equal(await page.textContent('#filename'), 'Embedded trace');
  await page.goto('about:blank');
  const invalid = base64(readFileSync(root + '/rejected.wasm'));
  await page.setContent(html.replace(/(id="buttonScript">)[^<]*/, (_, prefix) => prefix + invalid));
  await page.waitForSelector('#startLive');
  assert.match(await page.textContent('#notice'), /board\.fab:4 Rejected button command before edge 0 at PC 0/);
  assert.equal(await page.textContent('#filename'), 'Embedded trace');
  assert.deepEqual(errors, []);
  console.log('Handheld script, screen inversion, saved recording and changed actions checked in Chromium.');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try { await check(browser); } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
