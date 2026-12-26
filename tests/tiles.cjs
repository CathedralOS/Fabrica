// Compare the rendered canvas to a pixel-by-pixel walk of the cartridge.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {embedded, readEngine} = require('./wire.cjs');

const html = readFileSync(process.argv[2] || 'build/tiles.html', 'utf8');
const {media} = readEngine(embedded(html, 'engine'));

function scene(bank, x, y, width = 64, height = 32) {
  return Array.from({length: width * height}, (_, i) => {
    const column = (x + i % width) % 256;
    const row = (y + Math.floor(i / width)) % 256;
    const tile = media[bank * 1024 + Math.floor(row / 8) * 32 + Math.floor(column / 8)];
    const byte = media[4096 + tile * 8 + row % 8];
    return (byte >> (7 - column % 8)) & 1;
  });
}

async function checkPixels(page, bank, x, y, width, height) {
  const pixels = await page.locator('#framebuffer').evaluate(canvas => {
    const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
    return Array.from({length: image.width * image.height}, (_, i) => Number(image.data[4*i+1] > 128));
  });
  assert.deepEqual(pixels, scene(bank, x, y, width, height), 'map ' + bank + ' at (' + x + ', ' + y + ')');
}

async function overview(browser, errors) {
  const html = readFileSync(process.argv[3] || 'build/tiles_overview.html', 'utf8');
  assert.deepEqual(readEngine(embedded(html, 'engine')).media, media);
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  page.on('pageerror', error => errors.push(error));
  await page.setContent(html);
  // The viewer only enables live controls after a full WebAssembly replay.
  await page.waitForSelector('#startLive');
  await page.click('#display');
  assert.equal(await page.textContent('#cursor'), '4095');
  await checkPixels(page, 1, 0, 0, 256, 256);
  await page.click('#last');
  assert.equal(await page.textContent('#cursor'), '8191');
  await checkPixels(page, 2, 0, 0, 256, 256);
  await page.click('#ram');
  await page.fill('#address', '4095');
  await page.press('#address', 'Enter');
  const word = pixels => pixels.slice(-16).reduce((v, bit) => 2 * v + bit, 0);
  const last = () => page.textContent('[data-address="4095"] output');
  assert.equal(Number(await last()), word(scene(2, 0, 0, 256, 256)));
  await page.click('#before');
  assert.equal(Number(await last()), word(scene(1, 0, 0, 256, 256)));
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
    const checkDisplay = (bank, x, y) => checkPixels(page, bank, x, y);
    let held = '';
    async function frame(keys, bank, x, y) {
      for (const key of held) if (!keys.includes(key)) await page.keyboard.up(key);
      for (const key of keys) if (!held.includes(key)) await page.keyboard.down(key);
      held = keys;
      await page.evaluate(() => advanceLive(256));
      await checkDisplay(bank, x, y);
    }

    assert.equal(await page.textContent('#cursor'), '255');
    await checkDisplay(1, 0, 0);
    await page.click('#startLive');
    // The CPU samples the keys during this scan. Their effect appears
    // in the next one, first wrapping both axes and then moving left.
    await frame('awx', 1, 0, 0);
    await frame('ax', 2, 255, 255);
    await frame('', 2, 254, 255);
    assert.notDeepEqual(scene(1, 254, 255), scene(2, 254, 255));
    await frame('adws', 1, 254, 255);
    // Opposing directions cancel. Move back through zero, exercising
    // every bit alignment and crossing into the second tile column.
    await frame('ds', 1, 254, 255);
    await frame('d', 1, 255, 0);
    for (let x = 0; x <= 8; x++) await frame(x === 8 ? '' : 'd', 1, x, 0);

    await page.click('#exitLive');
    assert.equal(await page.textContent('#cursor'), '255');
    await checkDisplay(1, 0, 0);
    await page.click('#last');
    await checkDisplay(1, 3, 2);
    await page.close();
    await overview(browser, errors);
    assert.deepEqual(errors, []);
    console.log('Passed tile map rendering, wraparound, unaligned scrolling, map switches, live exit and both complete maps.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
