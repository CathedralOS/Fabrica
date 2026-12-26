// Exercise the packaged board through the actual live keyboard controls.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {embedded, readEngine} = require('./wire.cjs');

const html = readFileSync(process.argv[2] || 'build/scrolling.html', 'utf8');
const {media} = readEngine(embedded(html, 'engine'));
function scene(page, x, y) {
  return Array.from({length: 2048}, (_, i) => {
    const column = (i + x) % 64;
    const row = (Math.floor(i / 64) + y) % 32;
    const byte = media[page * 256 + row * 8 + Math.floor(column / 8)];
    return (byte >> (7 - column % 8)) & 1;
  });
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(10000);
    await page.setContent(html);
    const panel = () => page.locator('#framebuffer').evaluate(canvas => {
      const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
      return Array.from({length: image.width * image.height}, (_, i) =>
        Number(image.data[4*i+1] > 128));
    });
    const frame = () => page.evaluate(() => advanceLive(256));
    await page.click('#display');
    assert.equal(await page.textContent('#cursor'), '255');
    assert.deepEqual(await panel(), scene(1, 0, 0));
    await page.click('#startLive');
    for (const key of ['d', 'w', 'x']) await page.keyboard.down(key);
    await frame();
    assert.deepEqual(await panel(), scene(1, 0, 0));
    for (const key of ['d', 'w', 'x']) await page.keyboard.up(key);
    await frame();
    assert.deepEqual(await panel(), scene(2, 1, 31));
    await frame();
    assert.deepEqual(await panel(), scene(1, 1, 31));
    await page.click('#exitLive');
    assert.equal(await page.textContent('#cursor'), '255');
    assert.deepEqual(await panel(), scene(1, 0, 0));
    await page.click('#last');
    assert.deepEqual(await panel(), scene(1, 3, 2));
    assert.deepEqual(errors, []);
    console.log('Passed keyboard scrolling, day and night scans, live exit and recorded display.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
