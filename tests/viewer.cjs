// Optional browser check for the file produced by make demo.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');

async function check() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const file = process.argv[2] || 'build/cartridge_boot.html';
    const html = readFileSync(file, 'utf8');
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(5000);
    await page.setContent(html);
    const data = id => page.locator('#' + id).textContent().then(JSON.parse);
    const trace = await data('trace');
    const engine = await data('engine');
    const signal = name => trace.nodes.findIndex(n => n.name === name);
    const lcd = page.locator('#signal' + trace.panel.signal + ' output');
    const click = id => page.locator('#' + id).click();
    const edit = async (name, value) => {
      await click('editInputs');
      await page.selectOption('[data-input="' + signal(name) + '"]', String(value));
      await click('applyInputs');
      await page.waitForSelector('#restore');
    };

    await page.waitForSelector('#editInputs');
    assert.equal(await lcd.textContent(), '0xA5');
    await edit('controls_enable', 0);
    assert.equal(await lcd.textContent(), '0x00');
    await click('editInputs');
    await click('undoEdge');
    assert.equal(await lcd.textContent(), '0xA5');
    await click('first');
    for (let i = 0; i < 6; ++i) await page.keyboard.press('ArrowRight');
    await edit('controls_button', 0);
    await click('last');
    assert.equal(await lcd.textContent(), '0xA5');
    await click('restore');
    assert.equal(await lcd.textContent(), '0x5A');

    const loadRom = bytes => page.setInputFiles('#romFile', {
      name: 'test.rom', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes)
    });
    await loadRom([0]);
    await page.waitForSelector('#notice');
    assert.equal(await lcd.textContent(), '0x5A');
    await loadRom([0, 255, ...engine.media.slice(2)]);
    await page.waitForSelector('#restore');
    assert.equal(await lcd.textContent(), '0x00');
    await click('restore');
    assert.equal(await lcd.textContent(), '0x5A');

    // An imported JSON file cannot opt into execution. An embedded
    // module must reproduce the original samples before it becomes usable.
    await page.setInputFiles('#file', {
      name: 'playback.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({...trace, engine}))
    });
    await page.waitForSelector('#runControls', {state: 'hidden'});
    await page.keyboard.press('i');
    assert.equal(await page.locator('#editor').isVisible(), false);
    assert.equal(await lcd.textContent(), '0xA5');

    const mismatch = await browser.newPage();
    await mismatch.setContent(html.replace(JSON.stringify(engine), JSON.stringify({...engine, inputs: []})));
    await mismatch.waitForSelector('#notice', {timeout: 5000});
    assert.equal(await mismatch.locator('#runControls').isVisible(), false);
    assert.equal(await mismatch.locator('#cursor').textContent(), '11');
    assert.deepEqual(errors, []);
    console.log('Passed browser input, ROM, reset and playback-only checks.');
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
