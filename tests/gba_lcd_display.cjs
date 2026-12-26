// Compare the displayed pixels with the cartridge, including partial scans.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const chart = readFileSync(join(__dirname, '../samples/gba_lcd/chart.rom'));
assert.equal(chart.length, 8192);

async function checkDisplay(page, invertedBytes, writtenBytes = 160 * 30) {
  // Read all 38,400 pixels from the actual canvas in display order.
  const {width, height, bytes} = await page.locator('#framebuffer').evaluate(canvas => {
    const {width, height} = canvas;
    const data = canvas.getContext('2d').getImageData(0, 0, width, height).data;
    const bytes = [];
    for (let p = 0; p < data.length; p += 32) {
      let byte = 0;
      for (let i = 0; i < 8; ++i) byte = 2 * byte + Number(data[p + 4 * i + 1] > 128);
      bytes.push(byte);
    }
    return {width, height, bytes};
  });
  assert.deepEqual([width, height], [240, 160]);
  // ROM rows have two padding bytes that should never reach the screen.
  const expected = Array.from({length: 160 * 30}, (_, i) => i >= writtenBytes ? 0 :
    chart[Math.floor(i / 30) * 32 + i % 30] ^ (i < invertedBytes ? 255 : 0));
  assert.deepEqual(bytes, expected, 'inverted bytes: ' + invertedBytes);
}

module.exports = {checkDisplay};
