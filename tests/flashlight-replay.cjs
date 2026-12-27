const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { chromium } = require('playwright');

async function test(page, html) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.setContent(html);
  const el = (id) => page.locator('#' + id);
  const click = (id) => el(id).click();
  const choose = (id) => page.locator('[data-node="' + id + '"] > .tree-line').click();
  const inspect = () => page.evaluate(() => flashlight.inspect());
  const recording = async () => Buffer.from(await page.evaluate(() => [...flashlight.recording()]));
  const file = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' });
  async function save() {
    const [download] = await Promise.all([page.waitForEvent('download'), click('saveReplay')]);
    assert.equal(download.suggestedFilename(), 'flashlight.flr');
    return readFileSync(await download.path());
  }
  async function open(bytes) {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('openReplay')]);
    assert.equal(await chooser.element().getAttribute('id'), 'replayFile');
    await el('replayFile').setInputFiles(file('flashlight.flr', bytes));
  }

  await click('replay');
  await click('step');
  await click('power');
  const off = await inspect();
  assert.equal(off.powered, false);
  await click('power');
  await choose('firmware');
  await el('file').setInputFiles(file('image.bin', Buffer.of(12)));
  await page.waitForFunction(() => flashlight.inspect().image === 12);
  const local = await inspect();
  assert.equal(local.tick, 6);
  assert.equal(local.pin, 0);
  await click('step');
  const latest = await inspect();
  assert.equal(latest.pin, 1);
  await click('back');
  const bytes = await save();
  assert.equal(bytes.toString('ascii', 0, 4), 'FLR1');
  assert.deepEqual(await inspect(), local);
  assert.deepEqual(await recording(), bytes);
  assert.ok(
    await page.evaluate(() => {
      const copy = flashlight.recording();
      copy.fill(0);
      return copy instanceof Uint8Array && copy !== flashlight.recording();
    }),
  );
  assert.deepEqual(await recording(), bytes);

  await click('restart');
  assert.ok(await el('recording').isHidden());
  assert.equal((await inspect()).tick, 1);
  await click('replay');
  await open(bytes);
  await page.waitForFunction(() => flashlight.inspect().tick === 6);
  assert.deepEqual(await inspect(), local);
  assert.equal(await el('seek').inputValue(), '6');
  assert.equal(await el('seek').getAttribute('max'), '7');
  assert.equal(await el('image').inputValue(), '12');
  assert.ok(await el('replayHint').isVisible());
  assert.deepEqual(await save(), bytes);
  await click('step');
  assert.deepEqual(await inspect(), latest);
  await el('seek').fill(String(off.tick));
  assert.deepEqual(await inspect(), off);

  // The fork discards the local firmware and replaces the old step 4.
  await choose('cellA');
  await el('rear').selectOption('2');
  const branch = await inspect();
  assert.equal(branch.tick, off.tick + 1);
  assert.equal(branch.cellA, 2);
  assert.equal(branch.image, 33);
  assert.equal(await el('seek').getAttribute('max'), String(branch.tick));
  assert.ok(await el('latest').isDisabled());
  await click('back');
  const before = await recording();
  await page.setViewportSize({ width: 360, height: 820 });
  const damaged = Buffer.from(bytes);
  damaged[damaged.length - 1] ^= 1;
  await open(damaged);
  await page.waitForFunction(() => /unchanged/i.test(document.getElementById('replayStatus').textContent));
  assert.ok(await el('replayStatus').isVisible());
  assert.deepEqual(await recording(), before);
  assert.deepEqual(await inspect(), off);
  assert.ok(await el('recording').evaluate((panel) => panel.scrollWidth <= panel.clientWidth));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(await save(), before);
  await click('step');
  assert.deepEqual(await inspect(), branch);

  // A fresh workbench has never seen the local image. The replay must supply it.
  await page.goto('about:blank');
  await page.setContent(html);
  await choose('firmware');
  assert.equal(await el('image').locator('option[value="12"]').count(), 0);
  await click('replay');
  await open(bytes);
  await page.waitForFunction(() => flashlight.inspect().tick === 6);
  assert.equal(await el('image').inputValue(), '12');
  assert.deepEqual(await inspect(), local);
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
  try {
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await test(page, readFileSync(process.argv[2], 'utf8'));
    console.log('Offline flashlight replay download, restore, fork and transactional rejection passed.');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
