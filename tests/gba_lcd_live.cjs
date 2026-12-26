// Run the real live clock. Frame breakpoints determine every sample
// position independently of the host's rendering and simulation speed.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {checkDisplay} = require('./gba_lcd_display.cjs');

const html = readFileSync(process.argv[2] || 'build/gba_lcd_live.html', 'utf8');
const frameEdges = 1232 * 228;

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1380, height: 860}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await page.setContent(html);
    await page.waitForSelector('#startLive');
    const ids = await page.evaluate(() => Object.fromEntries(trace.nodes.map((n, i) => [n.name, i])));
    const signal = async name => Number(await page.textContent('#signal' + ids[name] + ' output'));
    const cursor = async () => Number(await page.textContent('#cursor'));
    const click = id => page.click('#' + id);

    await click('display');
    await click('last');
    await click('before');
    assert.equal(await cursor(), 1231);
    await checkDisplay(page, 0, 30);
    await click('breakpoint');
    await page.fill('#bpSignal', 'lcd.frame');
    await page.selectOption('#bpPhase', 'before');
    await page.selectOption('#bpKind', 'rise');
    await click('bpSet');
    await click('startLive');

    async function frame(number, inverted, input) {
      await page.waitForFunction(() => document.getElementById('play').textContent === 'Run',
        undefined, {timeout: 120000});
      const edge = number * frameEdges - 1;
      assert.equal(await cursor(), edge);
      assert.equal(await page.getAttribute('#wave', 'aria-valuemax'), String(edge));
      assert.equal(await page.textContent('#probe'), 'lcd.frame');
      assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
      assert.equal(await signal('lcd.clock'), 1231);
      assert.equal(await signal('lcd.line'), 227);
      assert.equal(await signal('lcd.frame'), 1);
      assert.equal(await signal('invert'), input);
      assert.equal(await signal('inverted'), inverted);
      await checkDisplay(page, inverted ? 4800 : 0);
      await click('after');
      assert.equal(await signal('lcd.clock'), 0);
      assert.equal(await signal('lcd.line'), 0);
      assert.equal(await signal('lcd.frame'), 0);
      assert.equal(await signal('inverted'), input);
    }

    // Change to Fast during a run. The first frame finishes normally
    // and latches the high input for the following scan.
    await page.selectOption('#liveRate', '1');
    await click('play');
    await page.selectOption('#liveRate', '0');
    await frame(1, 0, 1);

    // Release invert after the latch. Pause and step during the second
    // scan, then finish it at full speed without changing its polarity.
    await page.click('[data-live-input="' + ids.invert + '"]');
    await page.selectOption('#liveRate', '512');
    await click('play');
    await page.waitForFunction(n => Number(document.getElementById('cursor').textContent) >= n, frameEdges);
    await click('play');
    const paused = await cursor();
    await click('next');
    assert.equal(await cursor(), paused + 1);
    assert.equal(await signal('invert'), 0);
    assert.equal(await signal('inverted'), 1);
    await page.selectOption('#liveRate', '0');
    await click('play');
    await frame(2, 1, 0);
    await click('play');
    await frame(3, 0, 0);

    // The one-line recording remains intact after hundreds of history trims.
    await click('exitLive');
    assert.equal(await cursor(), 1231);
    assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('#wave', 'aria-valuemin'), '0');
    assert.equal(await signal('invert'), 1);
    await checkDisplay(page, 0, 30);
    assert.deepEqual(errors, []);
    console.log('Passed Fast live clock, frame breakpoints, inversion, pause, step and recording restoration.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
