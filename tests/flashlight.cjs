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
  page.setDefaultTimeout(6000);
  const tree = (id) => page.locator('[data-node="' + id + '"] > .tree-line');
  const choose = (id) => tree(id).click();
  const selection = () => el('details').getAttribute('data-selection');
  const scope = () => el('diagram').getAttribute('data-scope');
  const snapshot = () =>
    page.evaluate(() => {
      const { reset, pc, pin, led } = flashlight.inspect();
      return [reset, pc, pin, led ? 'On' : 'Off', document.getElementById('tick').textContent].join(' ');
    });
  const load = async (bytes) => {
    await el('file').setInputFiles({
      name: 'image.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(bytes),
    });
  };
  assert.equal(await text('status'), 'Wasm outputs agree');
  const catalog = await page.evaluate(() => {
    const parts = flashlight.components;
    return {
      immutable: Object.isFrozen(parts) && parts.every(Object.isFrozen),
      matches: parts.every(({ id, parent, label }) => {
        const node = document.querySelector('[data-node="' + id + '"]');
        return node?.getAttribute('aria-label') === label &&
          (node.parentElement.closest('[data-node]')?.dataset.node || '') === parent;
      }),
      count: parts.length,
    };
  });
  assert.deepEqual(catalog, { immutable: true, matches: true, count: 12 });
  assert.equal(await snapshot(), '0 1 1 On 1 / 1');
  const values = () => page.evaluate(() => flashlight.inspect().values);
  const initial = await values();
  assert.deepEqual(initial.controller, { pc: 1, reset: 0, pin: 1 });
  assert.deepEqual(initial.firmware, { image: 33, slot0: 1, slot1: 0, slot2: 2, slot3: 0 });
  assert.ok(await page.evaluate(() => {
    const { values } = flashlight.inspect();
    return Object.isFrozen(values) && Object.isFrozen(values.controller) &&
      Object.isFrozen(flashlight.properties) && flashlight.properties.length === 18;
  }));
  await page.waitForFunction(() => document.getElementById('scene').width > 300);
  const scene = el('scene');
  // Sample just the rendered model. Hovering a toolbar button over the
  // canvas changes a page screenshot even when the camera is identical.
  const frame = async () => Buffer.from(await scene.evaluate(async canvas => {
    await new Promise(done => requestAnimationFrame(done));
    const sample = document.createElement('canvas');
    sample.width = 160;
    sample.height = 100;
    const ctx = sample.getContext('2d');
    ctx.drawImage(canvas, 0, 0, 160, 100);
    return [...ctx.getImageData(0, 0, 160, 100).data];
  }));
  const first = await frame();
  const bounds = await scene.boundingBox();
  const x = bounds.x + bounds.width / 2,
    y = bounds.y + bounds.height / 2;
  // View gestures over the model must never actuate it.
  for (const [button, alt] of [
    ['left', true],
    ['middle', false],
    ['right', false],
    ['right', true],
    ['left', false],
  ]) {
    await page.mouse.move(x, y);
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.down({ button });
    await page.mouse.move(x + 32, y + 20, { steps: 3 });
    await page.mouse.up({ button });
    if (alt) await page.keyboard.up('Alt');
    assert.ok(!(await frame()).equals(first), 'camera drag ' + button);
    await click('home');
  }
  await page.mouse.move(x, y);
  assert.ok(await el('shortcuts').isVisible());
  await page.keyboard.press('w');
  assert.ok((await frame()).equals(first));
  await page.mouse.down({ button: 'right' });
  assert.ok(await el('flight').isVisible());
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(() => document.getElementById('speed').textContent.includes('1.41'));
  assert.ok((await frame()).equals(first), 'wheel changes fly speed without moving the camera');
  await page.keyboard.down('w');
  assert.equal(await page.locator('#flight .active').textContent(), 'W');
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.mouse.up({ button: 'right' });
  await page.keyboard.up('w');
  assert.ok(await el('flight').isHidden());
  assert.ok(!(await frame()).equals(first));
  await click('home');
  assert.ok((await frame()).equals(first));
  await choose('cellA');
  const beforeFocus = await frame();
  await page.keyboard.press('f');
  assert.ok(!(await frame()).equals(beforeFocus));
  await click('home');
  await choose('flashlight');
  assert.equal(await snapshot(), '0 1 1 On 1 / 1');
  await click('explode');
  await click('xray');
  assert.ok(!(await frame()).equals(first));
  await click('home');
  await click('xray');
  await click('explode');
  assert.equal(await snapshot(), '0 1 1 On 1 / 1');
  await click('step');
  assert.equal(await snapshot(), '0 2 1 On 2 / 2');
  const follow = page.locator('#details .property-link');
  assert.match(await follow.textContent(), /Set at step 1/);
  const beforeFollow = await page.evaluate(() => Array.from(flashlight.recording()));
  assert.deepEqual(await page.evaluate(() => {
    const { cause, prior } = flashlight.explainLed();
    return [cause.tick, cause.action, prior.tick, prior.action, flashlight.explainLed(prior.tick).cause.pin];
  }), [2, 'Hold', 1, 'Set', 1]);
  await choose('firmware');
  await page.locator('#details summary').filter({ hasText: 'Instructions' }).click();
  assert.ok(await el('slot0').isHidden());
  await choose('flashlight');
  await follow.click();
  assert.equal(await snapshot(), '0 1 1 On 1 / 2');
  assert.ok(await el('seek').isVisible());
  assert.equal(await selection(), 'flashlight');
  assert.match(await follow.textContent(), /firmware slot 0/);
  await follow.click();
  assert.equal(await selection(), 'firmware');
  assert.equal(await el('slot0').getAttribute('data-tone'), 'good');
  assert.ok(await el('slot0').isVisible());
  await choose('flashlight');
  await click('replay');
  assert.deepEqual(await page.evaluate(() => Array.from(flashlight.recording())), beforeFollow);
  await click('step');
  assert.equal(await snapshot(), '0 3 0 Off 3 / 3');
  assert.match(await text('reason'), /Clear/);
  assert.ok(await el('seek').isHidden());
  await click('replay');
  await click('back');
  assert.ok(await el('replayHint').isVisible());
  await click('replay');
  assert.ok(await el('seek').isHidden());
  assert.equal(await snapshot(), '0 3 0 Off 3 / 3');
  await click('replay');
  await click('back');
  await click('latest');
  assert.ok(await el('replayHint').isHidden());
  await click('back');
  assert.equal(await selection(), 'flashlight');
  const search = page.getByPlaceholder('Search components');
  await search.fill('rear');
  assert.ok(await tree('cellA').isVisible());
  assert.ok(await tree('cellB').isHidden());
  await search.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  assert.equal(await selection(), 'cellA');
  await search.press('Escape');
  assert.equal(await el('front').count(), 0);
  const highlight = page.locator('#sources pre:visible [aria-current]');
  const jump = (label) => page.getByRole('button', { name: 'Show source for ' + label }).click();
  const past = await snapshot();
  await jump('Position');
  assert.match(await highlight.textContent(), /selector == REAR -> rear/);
  assert.equal(await page.locator('.source-jumps button').count(), 1);
  await page.keyboard.press('Escape');
  assert.equal(await snapshot(), past);
  assert.equal(await selection(), 'cellA');
  await el('rear').selectOption('0');
  assert.equal(await snapshot(), '1 0 0 Off 3 / 3');
  await choose('led');
  assert.match(await follow.textContent(), /rear cell/);
  await follow.click();
  assert.equal(await selection(), 'cellA');
  assert.equal(await snapshot(), '1 0 0 Off 3 / 3');
  await choose('cellB');
  await el('front').selectOption('2');
  assert.match(await text('reason'), /rear cell removed, front cell reversed/);
  const faulty = await values();
  assert.deepEqual(faulty.contacts, { missing: 1, reversed: 1 });
  assert.equal(faulty.cellA.position, 0);
  assert.equal(faulty.cellB.position, 2);
  await click('circuit');
  assert.equal(await scope(), 'supply');
  assert.ok(await el('shortcuts').isHidden());
  await page.locator('[data-crumb="flashlight"]').click();
  assert.equal(await scope(), 'flashlight');
  await page.locator('#diagram [data-part="controller"]').first().click();
  assert.equal(await selection(), 'controller');
  assert.equal(await text('reset'), '1');
  assert.equal(await text('pc'), String(faulty.controller.pc));
  assert.equal(await text('pin'), String(faulty.controller.pin));
  const atFault = await snapshot();
  const pcSite = await page.evaluate(() => flashlight.locate('controller', 'pc'));
  await jump('Program counter');
  assert.equal(await el('sourceFile').inputValue(), pcSite.signal.file);
  assert.equal(await highlight.getAttribute('data-line'), String(pcSite.signal.line));
  assert.equal(await highlight.textContent(), 'pc 2 reg 0 next_pc');
  await page.getByRole('button', { name: 'Omega reading' }).click();
  assert.equal(await highlight.getAttribute('data-line'), String(pcSite.reader.line));
  assert.match(await highlight.textContent(), /selector == PC ->/);
  assert.ok(await highlight.evaluate((line) => {
    const box = line.parentElement.getBoundingClientRect();
    const rect = line.getBoundingClientRect();
    return rect.top >= box.top && rect.bottom <= box.bottom;
  }));
  await el('sourceFile').selectOption('catalog/main.omg');
  assert.equal(await highlight.count(), 0);
  await page.getByRole('button', { name: 'Signal', exact: true }).click();
  assert.equal(await highlight.textContent(), 'pc 2 reg 0 next_pc');
  await click('close');
  assert.equal(await selection(), 'controller');
  assert.equal(await scope(), 'flashlight');
  assert.equal(await snapshot(), atFault);
  await page.locator('[data-open="controller"]').click();
  assert.equal(await scope(), 'controller');
  const beforeTrace = await snapshot();
  await page.locator('[data-port="pin"]').click();
  assert.equal(await scope(), 'flashlight');
  assert.equal(await selection(), 'controller');
  const traced = () => page.locator('#diagram g.traced').evaluateAll((gs) => gs.map((g) => g.dataset.net));
  assert.deepEqual(await traced(), ['flashlight.pin']);
  await page.locator('[data-open="controller"]').click();
  await page.locator('[data-port="power"]').click();
  assert.deepEqual(await traced(), ['flashlight.power', 'flashlight.power']);
  await page.locator('[data-open="supply"]').click();
  await page.locator('[data-port="power"]').click();
  assert.equal(await selection(), 'supply');
  assert.deepEqual(await traced(), ['flashlight.power', 'flashlight.power']);
  assert.equal(await snapshot(), beforeTrace);
  await page.locator('#diagram [data-part="led"]').click();
  assert.deepEqual(await traced(), []);
  await choose('cellA');
  assert.equal(await scope(), 'supply');
  await el('rear').selectOption('1');
  await choose('cellB');
  await el('front').selectOption('1');
  assert.equal(await snapshot(), '0 1 1 On 6 / 6');
  await page.locator('#diagram [data-part="switch"]').first().click();
  assert.equal(await selection(), 'switch');
  assert.equal(await snapshot(), '0 1 1 On 6 / 6');
  await click('power');
  assert.equal(await snapshot(), '1 0 0 Off 7 / 7');
  await click('assembly');
  await click('power');
  await choose('controller');
  await click('program');
  assert.equal(await selection(), 'firmware');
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
  assert.deepEqual(await values(), faulty);
  await choose('switch');
  await click('power');
  assert.equal(await snapshot(), '1 0 0 Off 5 / 5');
  await choose('flashlight');
  await click('restart');
  assert.ok(await el('seek').isHidden());
  await click('play');
  await page.waitForFunction(() => document.getElementById('led').textContent === 'Off');
  await click('play');
  assert.equal(await text('play'), 'Run');
  const last = await snapshot();
  await choose('housing');
  await click('openFit');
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
  await click('help');
  assert.match(await text('controls'), /Alt/);
  await click('dismiss');
  await click('play');
  assert.equal(await text('play'), 'Pause');
  await click('source');
  assert.equal(await text('play'), 'Run');
  assert.equal(await highlight.count(), 0);
  assert.equal(await el('sourceFile').inputValue(), 'controller.fab');
  assert.equal(
    await page.locator('pre').first().textContent(),
    readFileSync('samples/flashlight/controller.fab', 'utf8'),
  );
  assert.equal(await page.locator('pre').nth(1).textContent(), readFileSync('samples/flashlight/catalog/main.omg', 'utf8'));
  await click('close');
  for (const width of [360, 768, 1024]) {
    await page.setViewportSize({ width, height: 820 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await choose('flashlight');
    await jump('Switch');
    assert.ok(await el('sources').evaluate((d) => d.scrollWidth <= d.clientWidth));
    assert.match(await highlight.textContent(), /selector == CLOSED/);
    await click('close');
    await choose('housing');
    await click('openFit');
    assert.ok(await el('fitDialog').evaluate((d) => d.scrollWidth <= d.clientWidth));
    await click('fitClose');
  }
  // A failed query must not clear history, even on a restart from an older step.
  await click('step');
  await click('replay');
  await click('back');
  const lastGood = await page.evaluate(() => flashlight.inspect());
  await page.evaluate(() => {
    const original = readProperties;
    readProperties = (properties) => original(properties, () => -1);
  });
  await click('restart');
  assert.match(await text('error'), /Invalid reading for supply.powered/);
  assert.deepEqual(await page.evaluate(() => flashlight.inspect()), lastGood);
  assert.ok(await el('play').isDisabled());
  await click('latest');
  assert.equal(await page.evaluate(() => flashlight.inspect().tick), lastGood.tick + 1);
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await test(page, readFileSync(process.argv[2], 'utf8'));
    console.log(
      'Offline flashlight passed camera, Outliner, scoped schematic, properties, source locations, replay, firmware, 3MF download and layout checks.',
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
