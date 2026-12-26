// Run the packaged game through its keyboard controls. Compose a reference
// image by pixel, independently of the board's byte-wide sprite hardware.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {embedded, readEngine} = require('./wire.cjs');

const html = readFileSync(process.argv[2] || 'build/sprites.html', 'utf8');
const {media} = readEngine(embedded(html, 'engine'));

function scene(shipX, stage) {
  const art = 7 * 256;
  const gemX = media[art + 32 + stage], gemY = media[art + 40 + stage];
  const bit = (byte, x) => (byte >> (7 - x)) & 1;
  // A sprite can have opaque black pixels. Test its mask before its ink.
  function sprite(offset, x, y) {
    x = (x + 64) % 64;
    y = (y + 32) % 32;
    if (x >= 8 || y >= 8 || !bit(media[art + offset + y], x)) return null;
    return bit(media[art + offset + y + 8], x);
  }
  const collisions = new Set();
  const pixels = Array.from({length: 2048}, (_, i) => {
    const x = i % 64, y = Math.floor(i / 64), address = Math.floor(i / 8);
    const ship = sprite(0, x - shipX, y - 12);
    const gem = sprite(16, x - gemX, y - gemY);
    if (ship !== null && gem !== null) collisions.add(address);
    return ship ?? gem ?? bit(media[stage * 256 + address], x % 8);
  });
  return {pixels, collisions: [...collisions]};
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
    const ids = await page.evaluate(() => Object.fromEntries(trace.nodes.map((node, i) => [node.name, i])));
    const step = (count = 256) => page.evaluate(n => advanceLive(n), count);
    async function checkState(edge, x, score, hit) {
      assert.equal(await page.textContent('#cursor'), String(edge));
      for (const [name, value] of Object.entries({ship_x: x, ship_y: 12, score, hit})) {
        const text = await page.textContent('#signal' + ids[name] + ' output');
        assert.equal(Number(text), value, name + ' at edge ' + edge);
      }
    }
    async function checkDisplay(x, stage) {
      const expected = scene(x, stage);
      const pixels = await page.locator('#framebuffer').evaluate(canvas => {
        const image = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height);
        return Array.from({length: image.width * image.height}, (_, i) => Number(image.data[4*i+1] > 128));
      });
      assert.deepEqual(pixels, expected.pixels, 'ship x=' + x + ', stage ' + stage);
      const collisions = await page.evaluate(id => {
        const scan = trace.edges.slice(cursor - 255, cursor + 1);
        return scan.flatMap((row, i) => row.before[id] ? [i] : []);
      }, ids.collision);
      assert.deepEqual(collisions, expected.collisions);
    }

    await checkState(255, 8, 0, 0);
    await checkDisplay(8, 1);
    await page.click('#startLive');
    await page.keyboard.down('d');
    // Coordinates for the next scan can advance while the canvas still
    // shows the preceding position. Contact is latched at the boundary.
    for (const x of [9, 10, 11, 12]) {
      await step();
      await checkState(255 + (x - 8) * 256, x, Number(x === 12), Number(x === 11));
      await checkDisplay(x - 1, 1);
    }
    await page.keyboard.up('d');
    await step();
    await checkState(1535, 12, 1, 0);
    await checkDisplay(12, 2);

    await page.keyboard.down('x');
    await step(1);
    await checkState(1536, 8, 0, 0);
    await page.keyboard.up('x');
    await step();
    await checkState(1792, 8, 0, 0);
    await checkDisplay(8, 1);
    await page.click('#exitLive');
    await checkState(255, 8, 0, 0);
    await checkDisplay(8, 1);
    // The recording released right two scans earlier than the live player.
    await page.click('#last');
    await checkState(1535, 10, 1, 0);
    await checkDisplay(10, 2);
    assert.deepEqual(errors, []);
    console.log('Passed live sprite movement, collision, collection, reset and recording restoration.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
