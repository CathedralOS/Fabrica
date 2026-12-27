const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { print3mf } = require('../source/manufacturing/three-mf.js');
const { evaluateHousing } = require('../samples/flashlight/housing.js');
const { chromium } = require('playwright');

async function test(page, html) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setContent(html);
  const el = (id) => page.locator('#' + id);
  const text = (id) => el(id).textContent();
  const click = (id) => el(id).click();
  const snapshot = () =>
    page.evaluate(() =>
      ['reset', 'pc', 'pin', 'led', 'tick'].map((id) => document.getElementById(id).textContent).join(' '),
    );
  const load = async (bytes) => {
    await el('file').setInputFiles({
      name: 'image.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(bytes),
    });
  };
  assert.equal(await text('status'), 'Wasm outputs agree');
  assert.equal(await snapshot(), '0 1 1 On 1 / 1');
  await page.waitForFunction(() => document.getElementById('scene').width > 300);
  const first = await el('scene').screenshot();
  await click('explode');
  await click('xray');
  assert.ok(!(await el('scene').screenshot()).equals(first));
  await click('home');
  await click('xray');
  await click('explode');
  assert.equal(await snapshot(), '0 1 1 On 1 / 1');
  await click('step');
  assert.equal(await snapshot(), '0 2 1 On 2 / 2');
  await click('step');
  assert.equal(await snapshot(), '0 3 0 Off 3 / 3');
  assert.match(await text('reason'), /Clear/);
  await click('back');
  await el('rear').selectOption('0');
  assert.equal(await snapshot(), '1 0 0 Off 3 / 3');
  await el('front').selectOption('2');
  assert.match(await text('reason'), /rear cell removed, front cell reversed/);
  await click('circuit');
  await page.locator('#diagram [data-part="controller"] rect').click();
  assert.equal(await el('selection').inputValue(), 'controller');
  assert.equal(await text('registers'), 'RESET');
  await el('rear').selectOption('1');
  await el('front').selectOption('1');
  assert.equal(await snapshot(), '0 1 1 On 6 / 6');
  await page.locator('#diagram [data-part="switch"] text').click();
  assert.equal(await snapshot(), '1 0 0 Off 7 / 7');
  await click('assembly');
  await click('power');
  await el('image').selectOption('1');
  assert.equal(await snapshot(), '0 1 1 On 10 / 10');
  await click('back');
  assert.equal(await snapshot(), '1 0 0 Off 9 / 10');
  await click('step');
  for (let i = 0; i < 4; ++i) await click('step');
  assert.equal(await snapshot(), '0 1 1 On 14 / 14');
  await load([12, 34]);
  assert.match(await text('result'), /unchanged/);
  assert.equal(await snapshot(), '0 1 1 On 14 / 14');
  await load([12]);
  await page.waitForFunction(() => document.getElementById('hex').textContent === '0x0C');
  assert.equal(await snapshot(), '0 1 0 Off 16 / 16');
  await click('step');
  assert.equal(await snapshot(), '0 2 1 On 17 / 17');
  await el('seek').fill('4');
  assert.equal(await snapshot(), '1 0 0 Off 4 / 17');
  assert.equal(await el('image').inputValue(), '33');
  await click('power');
  assert.equal(await snapshot(), '1 0 0 Off 5 / 5');
  await click('restart');
  await click('play');
  await page.waitForFunction(() => document.getElementById('led').textContent === 'Off');
  await click('play');
  assert.equal(await text('play'), 'Run');
  const last = await snapshot();
  await click('fit');
  assert.equal(await text('fitStatus'), 'Fit passes');
  await el('fitGap').fill('0');
  assert.equal(await text('fitStatus'), 'Fit fails');
  assert.ok(await el('fitDownload').isDisabled());
  await el('fitGap').fill('375');
  assert.equal(await text('fitStatus'), 'Invalid input');
  assert.ok(await el('fitDownload').isDisabled());
  const { measure } = new WebAssembly.Instance(
    new WebAssembly.Module(readFileSync('build/flashlight/browser/out/flashlight.wasm')),
  ).exports;
  for (const gap of [400, 600]) {
    await el('fitGap').fill(String(gap));
    assert.equal(await text('fitStatus'), 'Fit passes');
    const event = page.waitForEvent('download');
    await click('fitDownload');
    const download = await event;
    const bytes = readFileSync(await download.path());
    assert.equal(download.suggestedFilename(), 'flashlight.3mf');
    if (gap === 400) assert.deepEqual(bytes, readFileSync('build/flashlight.3mf'));
    assert.deepEqual(bytes, Buffer.from(print3mf(evaluateHousing(measure, gap).parts)));
  }
  await click('fitClose');
  assert.equal(await snapshot(), last);
  await click('source');
  assert.equal(
    await page.locator('pre').first().textContent(),
    readFileSync('samples/flashlight/controller.fab', 'utf8'),
  );
  await click('close');
  for (const width of [360, 768, 1024]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await click('fit');
    assert.ok(await el('fitDialog').evaluate((d) => d.scrollWidth <= d.clientWidth));
    await click('fitClose');
  }
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await test(page, readFileSync(process.argv[2], 'utf8'));
    console.log(
      'Offline flashlight passed assembly, schematic, power, firmware, replay, 3MF download and responsive layout checks.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
