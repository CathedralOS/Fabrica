const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {chromium} = require('playwright');

async function test(page, html) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setContent(html);
  const text = id => page.locator('#' + id).textContent();
  const click = id => page.locator('#' + id).click();

  for (const threshold of [8, 1, 15, 0]) {
    await page.selectOption('#threshold', String(threshold));
    assert.match(await text('status'), /outputs agree/);
    assert.equal(await text('event'), threshold ? 'Reset' : 'Wrap');
    assert.equal(await text('from'), String(threshold || 15));
    assert.equal(await text('to'), '0');
    await click('next');
    assert.equal(await text('to'), '1');
    await click('prev');
    assert.equal(await text('to'), '0');
  }

  await page.selectOption('#threshold', '8');
  await page.locator('#seek').fill('17');
  assert.equal(await text('from'), '8');
  assert.equal(await text('to'), '9');
  assert.match(await text('reason'), /already fired/);
  await click('start');
  assert.equal(await text('from'), '0');
  assert.equal(await page.locator('#prev').isDisabled(), true);
  await page.locator('#seek').fill('30');
  await click('play');
  await page.waitForFunction(() => document.getElementById('next').disabled);
  assert.equal(await text('play'), 'Play');

  await page.setViewportSize({width: 360, height: 820});
  const box = await page.locator('#chart').boundingBox();
  await page.locator('#chart').click({position: {x: box.width * 8.5 / 32, y: 50}});
  assert.equal(await text('position'), '8 / 31');
  await page.locator('summary').click();
  assert.match(await page.locator('pre').first().textContent(), /machine request_reset/);
  assert.equal(await text('interface-source'), readFileSync('samples/counter/interface/scenario.omg', 'utf8'));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || undefined});
  try {
    const page = await browser.newPage();
    await page.context().setOffline(true);
    await test(page, readFileSync(process.argv[2], 'utf8'));
    console.log('Counter preview passed offline playback, pulse, wrap, source and mobile checks.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
