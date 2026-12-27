// Optional browser checks for the standalone files produced by make demo.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {readTrace, readEngine, encodeTrace, encodeEngine, embedded, base64} = require('./wire.cjs');

function upload(page, buffer) {
  return page.setInputFiles('#file', {name: 'playback.ftrace', mimeType: 'application/octet-stream', buffer});
}

// Give both RAMs the same local names and interleave their declarations.
// The original compiled circuit still drives these exact signal indices.
async function checkHierarchy(browser, html, trace) {
  const model = structuredClone(trace);
  const index = name => trace.nodes.findIndex(n => n.name === name);
  const names = {
    decode_low: 'left.low', decode_a: 'left.enable', decode_b: 'right.enable',
    memory_a: 'left.storage.value', memory_b: 'right.storage.value'
  };
  for (const [name, path] of Object.entries(names)) model.nodes[index(name)].name = path;
  const page = await browser.newPage({viewport: {width: 1280, height: 720}});
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  const replacement = base64(encodeTrace(model));
  await page.setContent(html.replace(/(id="trace">)[^<]*/, (_, prefix) => prefix + replacement));
  await page.waitForSelector('#editInputs');
  const click = selector => page.locator(selector).click();
  const path = name => '[data-path="' + name + '"]';
  const text = selector => page.locator(selector).textContent();
  assert.equal(await page.locator('[data-instance="left"]').count(), 1);
  await click('#first');
  await click('#editInputs');
  await page.fill('[data-input="' + index('bus_data') + '"]', '0xC3');
  await click('#applyInputs');
  await click('#next');
  await click('#before');
  await click('.block' + path('left') + ' .title');
  await click('.block' + path('left.storage') + ' .title');
  assert.equal(await text('#probe'), 'left.storage.value');
  assert.equal(await text('#cursor'), '1');
  assert.equal(await page.locator('#before').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.locator('.wire[data-signal="' + index('decode_a') + '"]').isVisible());
  await click('#ram');
  assert.equal(await text('[data-address="3"] output'), '0xC3');
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('#scopeTrail ' + path('left.storage')).isVisible());
  await click('#scopeTrail ' + path('left'));
  await click('#overview');
  await page.fill('#search', 'right.storage.value');
  assert.equal(await page.locator('.signal:visible').count(), 1);
  await click('[data-instance="right.storage"]');
  assert.equal(await text('#probe'), 'right.storage.value');
  await click('#ram');
  assert.equal(await text('[data-address="3"] output'), '0x00');
  await click('#overview');
  await click('#after');
  assert.equal(await text('[data-label="' + index('memory_a') + '"] output'), '0xC3');
  await click('#restore');
  assert.equal(await text('[data-label="' + index('memory_a') + '"] output'), '0xA5');

  // A path is made of nonempty identifiers, each with a valid first byte.
  model.nodes[index('decode_a')].name = 'left..enable';
  await upload(page, encodeTrace(model));
  await page.waitForSelector('#notice');
  assert.ok(await page.locator('#editInputs').isVisible());
  assert.deepEqual(errors, []);
  console.log('Passed instance tree, nested RAM, cross-instance, navigation and invalid name checks.');
}

async function checkRam(browser, file) {
  const page = await browser.newPage({viewport: {width: 1280, height: 720}});
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  const html = readFileSync(file, 'utf8');
  await page.setContent(html);
  const click = id => page.locator('#' + id).click();
  const text = id => page.locator('#' + id).textContent();
  const trace = readTrace(embedded(html, 'trace'));
  const index = name => trace.nodes.findIndex(n => n.name === name);
  const bank = name => page.selectOption('#bank', String(index(name)));
  const word = n => page.locator('[data-address="' + n + '"] output').textContent();
  const load = async data => {
    await upload(page, encodeTrace(data));
    await page.waitForSelector('#memory', {state: 'hidden'});
    await click('ram');
  };
  await page.waitForSelector('#editInputs');
  await click('first');
  await click('ram');
  assert.equal(await page.locator('#board').isVisible(), false);
  assert.equal(await text('readAddress'), '0x3');
  // The read returns the old word even when this very edge writes it.
  assert.equal(await text('readData'), '0x00');
  assert.equal(await word(3), '0xA5');
  assert.equal(await text('lastWrite'), '0x3 ← 0xA5 · edge 0');
  assert.equal(await text('wordSource'), 'Data out · read 0x3 at edge 0 · Initial zero');
  assert.equal(await page.isVisible('#writer'), false);
  await page.click('[data-address="3"]');
  assert.equal(await text('wordSource'), 'Word 0x3');
  assert.equal(await text('writer'), 'Go to write at edge 0');
  await click('before');
  assert.equal(await text('wordSource'), 'Word 0x3 · Initial zero');
  await click('dataOut');
  assert.equal(await text('wordSource'), 'Data out · Initial zero');
  assert.equal(await word(3), '0x00');
  assert.equal(await text('lastWrite'), 'None recorded');
  await click('after');
  await click('next');
  assert.equal(await text('readData'), '0xA5');
  assert.equal(await text('writer'), 'Go to write at edge 0');
  await bank('memory_b');
  assert.equal(await page.isVisible('#writer'), false);
  assert.equal(await word(3), '0x00');
  await click('next');
  assert.equal(await text('readData'), '0x00');
  assert.equal(await word(3), '0x5A');
  await click('next');
  assert.equal(await text('readData'), '0x5A');
  await bank('memory_a');
  assert.equal(await word(3), '0xA5');
  await click('first');
  await click('editInputs');
  await page.fill('[data-input="' + index('bus_data') + '"]', '0xC3');
  await click('applyInputs');
  assert.equal(await word(3), '0xC3');
  await click('next');
  assert.equal(await text('readData'), '0xC3');
  await click('restore');
  assert.equal(await word(3), '0xA5');
  assert.equal(await text('readData'), '0xA5');

  // Live starts after the selected edge and ignores the later bus drives.
  await click('last');
  await click('startLive');
  await page.waitForSelector('#liveControls');
  const field = name => page.locator('[data-live-input="' + index(name) + '"]');
  const data = field('bus_data'), enable = field('bus_enable');
  await data.fill('0x100');
  await data.press('Enter');
  assert.equal(await data.evaluate(el => el.validity.valid), false);
  await data.press('Escape');
  assert.equal(await data.inputValue(), '0x5A');
  await data.fill('0b11011110');
  await data.press('Enter');
  assert.equal(await data.inputValue(), '0xDE');
  await enable.press('Space');
  assert.equal(await enable.getAttribute('aria-pressed'), 'true');
  await click('next');
  assert.equal(await text('cursor'), '8');
  assert.equal(await word(3), '0xDE');
  await click('before');
  assert.equal(await word(3), '0xA5');
  await click('after');
  await enable.click();
  // Let both bank writes roll out of the history. The unseen bank still
  // has its original contents even before the first retained edge.
  await page.selectOption('#liveRate', '8192');
  await click('play');
  await page.waitForFunction(() => Number(document.querySelector('#cursor').textContent) > 10000);
  await click('play');
  const tip = Number(await text('cursor'));
  await click('first');
  assert.ok(Number(await text('cursor')) >= tip - 4095);
  await click('before');
  assert.equal(await word(3), '0xDE');
  assert.equal(await text('lastWrite'), '0x3 ← 0xDE · edge 8');
  assert.match(await text('wordSource'), /Write at edge 8 outside recording/);
  assert.equal(await page.isVisible('#writer'), false);
  await bank('memory_b');
  assert.equal(await word(3), '0x5A');
  assert.equal(await text('lastWrite'), '0x3 ← 0x5A · edge 2');
  assert.equal(await page.isVisible('#partial'), false);
  // Run from the latest state, even after reviewing an older sample.
  await click('play');
  await page.waitForFunction(n => Number(document.querySelector('#cursor').textContent) > n, tip);
  await click('exitLive');
  assert.equal(await text('cursor'), '7');
  await bank('memory_a');
  assert.equal(await word(3), '0xA5');

  // A partial capture must not invent initial zeroes or reveal a future read.
  await page.setViewportSize({width: 390, height: 844});
  await load({...trace, edges: trace.edges.slice(1)});
  await click('before');
  assert.equal(await word(3), '?');
  assert.equal(await text('wordSource'), 'Data out · Origin unavailable');
  await click('after');
  assert.equal(await text('wordSource'), 'Data out · read 0x3 at edge 1 · Origin unavailable');
  assert.equal(await word(3), '0xA5');
  assert.equal(await word(2), '?');
  assert.equal(await text('lastWrite'), 'None recorded');
  assert.equal(await page.locator('#editInputs').isVisible(), false);

  // A checkpoint includes the predecessor's write but that write cannot
  // supply its own synchronous read. The predecessor isn't a seek target.
  const words = Array(32).fill(0);
  words[3] = 0xA5;
  const segment = {...trace, previous: trace.edges[0], words, edges: trace.edges.slice(1)};
  await load(segment);
  await click('before');
  assert.equal(await text('wordSource'), 'Data out · read 0x3 at edge 0 · Initial zero');
  await click('after');
  assert.match(await text('wordSource'), /Write at edge 0 outside recording/);
  assert.equal(await page.isVisible('#writer'), false);
  const broken = structuredClone(segment);
  broken.edges[0].after[index('memory_a')] = 42;
  await load(broken);
  assert.match(await text('wordSource'), /Inconsistent recording/);
  assert.equal(await page.isVisible('#writer'), false);

  // Exercise the full address and word widths without a large fixture.
  const wide = structuredClone(trace);
  for (const name of ['bus_read', 'bus_write']) wide.nodes[index(name)].width = 16;
  for (const name of ['bus_data', 'memory_a', 'memory_b', 'display_pixels']) wide.nodes[index(name)].width = 32;
  wide.panel.height = 8;
  wide.edges = wide.edges.slice(0, 1);
  for (const phase of ['before', 'after']) {
    wide.edges[0][phase][index('bus_write')] = 65535;
    wide.edges[0][phase][index('bus_data')] = 0xFFFFFFFF;
  }
  await load(wide);
  await page.fill('#address', '0xFFFF');
  await page.press('#address', 'Enter');
  assert.equal(await word(65535), '0xFFFFFFFF');
  assert.equal(await page.isEnabled('#memNext'), false);
  await click('seekRead');
  assert.equal(await word(3), '0x00000000');
  await click('seekWrite');
  assert.equal(await word(65535), '0xFFFFFFFF');
  await bank('memory_b');
  await page.fill('#address', '0xFFFF');
  await page.press('#address', 'Enter');
  assert.equal(await word(65535), '0x00000000');
  await click('overview');
  assert.equal(await page.locator('#board').isVisible(), true);
  assert.deepEqual(errors, []);
  console.log('Passed RAM phase, collision, bank, rerun, partial capture and paging checks.');
  await checkHierarchy(browser, html, trace);
}

async function checkTimers(browser, file) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const html = readFileSync(file, 'utf8');
  const trace = readTrace(embedded(html, 'trace'));
  const index = name => trace.nodes.findIndex(n => n.name === name);
  const value = name => page.textContent('#signal' + index(name) + ' output');
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  await page.setContent(html);
  await page.waitForSelector('#editInputs');
  for (let i = 0; i < 7; ++i) await page.keyboard.press('ArrowRight');
  assert.equal(await value('left.pulse'), '1');
  assert.equal(await value('right.pulse'), '0');
  assert.equal(await value('irq'), '1');
  await page.click('.block[data-path="left"] .title');
  await page.click('.block[data-path="left.divider"] .title');
  assert.equal(await page.textContent('#probe'), 'left.divider.phase');
  assert.equal(await page.textContent('#cursor'), '7');
  // Pin the internal phase and follow it back to the containing instance.
  await page.click('[data-remove="' + index('left.pending') + '"]');
  const id = index('left.divider.phase');
  await page.click('[data-pin="' + id + '"]');
  await page.click('#overview');
  await page.click('[data-label="' + id + '"] [data-select]');
  await page.click('#probeScope');
  assert.ok(await page.locator('#scopeTrail [data-path="left.divider"]').isVisible());
  for (let i = 0; i < 3; ++i) await page.keyboard.press('ArrowRight');
  assert.equal(await value('right.pulse'), '1');
  assert.equal(await value('left.pulse'), '0');
  assert.equal(await page.textContent('[data-label="' + id + '"] output'), await value('left.divider.phase'));
  await page.selectOption('#rate', '1');
  await page.click('#play');
  await page.keyboard.press('Escape');
  assert.equal(await page.textContent('#play'), 'Pause');
  assert.equal(await page.textContent('#scopeTrail button:last-child'), 'left');
  await page.click('#play');
  assert.deepEqual(errors, []);
  console.log('Passed dual timer pulses, navigation, internal waveform and playback checks.');
}

async function checkStopwatch(browser, file) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const html = readFileSync(file, 'utf8');
  const trace = readTrace(embedded(html, 'trace'));
  const index = name => trace.nodes.findIndex(n => n.name === name);
  const value = name => page.textContent('#signal' + index(name) + ' output');
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  await page.setContent(html);
  await page.waitForSelector('#editInputs');
  const seek = async edge => {
    const wave = await page.locator('#wave').boundingBox();
    await page.mouse.click(wave.x + wave.width * (edge + 0.5) / trace.edges.length, wave.y + 10);
    assert.equal(await page.textContent('#cursor'), String(edge));
  };
  const digit = async (number, glyph) => {
    assert.equal(await value('digit'), '0x' + number);
    assert.equal(await value('display.pixels'), '0x' + glyph.toString(16).toUpperCase());
    // Verify the rendered cells in row order, including leading dark pixels.
    const bits = await page.locator('.pixel > g').evaluateAll(cells =>
      cells.map(cell => getComputedStyle(cell).display === 'none' ? '0' : '1').join(''));
    assert.equal(bits, glyph.toString(2).padStart(15, '0'));
  };

  await seek(7);
  await digit(3, 29647);
  assert.equal(await value('running'), '0');
  await page.click('.block[data-path="divider"] .title');
  assert.equal(await page.textContent('#probe'), 'divider.phase');
  assert.equal(await value('divider.phase'), '1');
  await seek(10);
  assert.equal(await value('divider.phase'), '1');
  assert.equal(await value('digit'), '0x3');
  await page.click('#overview');
  await seek(11);
  await digit(4, 23497);
  await seek(21);
  await digit(9, 31695);
  await seek(23);
  await digit(0, 31599);
  await seek(25);
  await digit(1, 11415);
  await seek(27);
  await digit(0, 31599);
  assert.equal(await value('running'), '0');

  // Suppress the pause on the recorded half-step, then restore the run.
  await seek(7);
  await page.click('#editInputs');
  await page.selectOption('[data-input="' + index('pause') + '"]', '0');
  await page.click('#applyInputs');
  await digit(4, 23497);
  await page.click('.block[data-path="display"] .title');
  assert.ok(await page.locator('#scopeTrail [data-path="display"]').isVisible());
  await page.click('#overview');
  await page.click('#restore');
  await digit(3, 29647);
  assert.deepEqual(errors, []);
  console.log('Passed stopwatch scopes, pause, resume, rollover, reset and panel checks.');
}

function frameBytes(page) {
  // Read the actual canvas in row order, independently of the RAM inspector.
  return page.locator('#framebuffer').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const bytes = [];
    for (let p = 0; p < pixels.length; p += 32) {
      let byte = 0;
      for (let bit = 0; bit < 8; ++bit) byte = byte * 2 + Number(pixels[p + bit * 4 + 1] > 128);
      bytes.push(byte);
    }
    return bytes;
  });
}

async function checkHandheld(browser, file) {
  const html = readFileSync(file, 'utf8');
  const trace = readTrace(embedded(html, 'trace'));
  const {media} = readEngine(embedded(html, 'engine'));
  const heart = media.slice(42, 74);
  const inverted = bytes => bytes.map(byte => byte ^ 255);
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  await page.setContent(html);
  await page.waitForSelector('#editInputs');
  const click = id => page.click('#' + id);
  const cursor = async () => Number(await page.textContent('#cursor'));
  const frame = () => frameBytes(page);
  const seek = async edge => {
    const [start, end] = (await page.textContent('#range')).split('–').map(Number);
    const wave = await page.locator('#wave').boundingBox();
    await page.mouse.click(wave.x + wave.width * (edge - start + 0.5) / (end - start + 1), wave.y + 8);
    assert.equal(await cursor(), edge);
  };
  assert.equal(await cursor(), 219);
  assert.deepEqual(await frame(), heart);
  await seek(232);
  await click('editInputs');
  const button = trace.nodes.findIndex(n => n.name === 'button');
  await page.selectOption('[data-input="' + button + '"]', '0');
  await click('applyInputs');
  await click('last');
  assert.deepEqual(await frame(), heart);
  await click('restore');
  assert.deepEqual(await frame(), inverted(heart));
  await seek(516);
  assert.deepEqual(await frame(), inverted(heart));
  await click('back');
  assert.deepEqual(await frame(), [...inverted(heart.slice(0, 31)), heart[31]]);
  // Replay from the end, then seek the first nonzero word. The panel
  // always shows the committed value, even while probing before the edge.
  await click('last');
  await page.selectOption('#rate', '1');
  await click('play');
  await click('play');
  assert.ok(await cursor() < 16);
  assert.deepEqual(await frame(), Array(32).fill(0));
  await seek(16);
  await click('before');
  assert.deepEqual(await frame(), [0, 0, heart[2], ...Array(29).fill(0)]);
  const lcd = await page.locator('#framebuffer').boundingBox();
  await page.mouse.click(lcd.x + lcd.width * 0.25, lcd.y + lcd.height * 1.5 / 16);
  assert.equal(await page.getAttribute('#after', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('.word.target output'), '0x1C');
  assert.equal(await page.textContent('#writer'), 'Go to write at edge 16');
  await click('before');
  assert.equal(await page.textContent('.word.target output'), '0x00');
  assert.equal(await page.isVisible('#writer'), false);
  // The store at 255 inverts byte 2. The port still reads the original
  // value, even though dozens of other writes followed the one at 16.
  const origin = (...args) => page.evaluate(args => ramOrigin(...args), args);
  assert.deepEqual(await origin('screen', 255, 'after'), {
    address: 2, value: 0x1C, readEdge: 255, writeEdge: 16, dataSignal: 'cpu.a', kind: 'write'
  });
  assert.deepEqual(await origin('screen', 255, 'after', 2), {
    address: 2, value: 0xE3, readEdge: null, writeEdge: 255, dataSignal: 'cpu.a', kind: 'write'
  });
  assert.equal((await origin('screen', 256, 'before')).readEdge, 255);
  await assert.rejects(origin('screen', 536, 'after'), /retained edge/);
  await assert.rejects(origin('screen', 0, 'after', 256), /Invalid RAM address/);
  await assert.rejects(origin('cpu.a', 0, 'after'), /RAM signal/);
  assert.equal(await cursor(), 16);
  await page.evaluate(() => seek(255));
  await click('after');
  assert.equal(await page.textContent('#writer'), 'Go to write at edge 255');
  await click('dataOut');
  assert.equal(await page.textContent('#writer'), 'Go to write at edge 16');
  await click('writer');
  assert.equal(await cursor(), 16);
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('#probe'), 'cpu.a');
  assert.equal(await page.textContent('#bits'), '00011100');
  assert.equal(await page.isVisible('#memory'), false);
  await click('overview');

  const rocket = readFileSync(require('node:path').join(__dirname, '../samples/handheld/rocket.rom'));
  await page.setInputFiles('#romFile', {name: 'rocket.rom', mimeType: 'application/octet-stream', buffer: rocket});
  await page.waitForSelector('#restore');
  await click('last');
  assert.deepEqual(await frame(), inverted([...rocket.subarray(42, 74)]));

  // An incomplete capture opens at the first lit edge. Bad dimensions or
  // a non-RAM signal must be rejected without replacing the current view.
  const partial = {...trace, edges: trace.edges.slice(0, 20)};
  for (const panel of [
    {...trace.panel, width: 15}, {...trace.panel, height: 129},
    {...trace.panel, height: 0}, {...trace.panel, signal: button}
  ]) {
    await upload(page, encodeTrace(partial));
    await page.waitForSelector('#notice', {state: 'hidden'});
    await page.waitForSelector('#runControls', {state: 'hidden'});
    assert.equal(await cursor(), 16);
    await upload(page, encodeTrace({...partial, panel}));
    await page.waitForSelector('#notice');
    assert.equal(await cursor(), 16);
    assert.deepEqual(await frame(), [0, 0, heart[2], ...Array(29).fill(0)]);
  }
  // A 4096-word bank can have more columns than one canvas supports.
  const levels = [0, 4095, 0x80000001, 1, 0];
  const wide = {
    nodes: [12, 12, 32, 1].map((width, i) => ({name: 'input' + i, op: 'input', width, args: [], literal: 0})),
    edges: [{edge: 0, before: levels, after: levels}],
    panel: {signal: 4, width: 131072, height: 1}
  };
  wide.nodes.push({name: 'screen', op: 'ram', width: 32, args: [0, 1, 2, 3], literal: 0});
  await upload(page, encodeTrace(wide));
  await page.waitForSelector('#framebuffer[height="1"]');
  const finalWord = () => page.locator('#scene canvas').evaluateAll(tiles => {
    const last = tiles.at(-1);
    const pixels = last.getContext('2d').getImageData(last.width - 32, last.height - 1, 32, 1).data;
    return Array.from({length: 32}, (_, i) => Number(pixels[i * 4 + 1] > 128)).join('');
  });
  assert.equal(await finalWord(), levels[2].toString(2));
  // One 32-bit word per scanline exceeds the canvas height limit too.
  wide.nodes[0].width = wide.nodes[1].width = 16;
  levels[1] = 65535;
  wide.panel = {signal: 4, width: 32, height: 65536};
  await upload(page, encodeTrace(wide));
  await page.waitForSelector('#framebuffer[width="32"]');
  assert.equal(await finalWord(), levels[2].toString(2));
  assert.deepEqual(errors, []);
  console.log('Passed framebuffer history, seek, replay, input, cartridge and dimension checks.');
}

async function checkAnimation(browser, file) {
  const html = readFileSync(file, 'utf8');
  const trace = readTrace(embedded(html, 'trace'));
  const engine = readEngine(embedded(html, 'engine'));
  const {media} = engine;
  assert.equal(media.length, 65536);
  const frame = n => media.slice(256 * n, 256 * (n + 1));
  const index = name => trace.nodes.findIndex(n => n.name === name);
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  await page.setContent(html);
  await page.waitForSelector('#loadRom');
  const click = id => page.click('#' + id);
  const lcd = page.locator('#framebuffer');
  const small = await lcd.boundingBox();
  await click('display');
  const large = await lcd.boundingBox();
  assert.ok(large.width > small.width * 2);
  assert.equal(await page.textContent('#cursor'), '255');
  assert.deepEqual(await frameBytes(page), frame(0));

  // Reversing at the first frame boundary reaches the top of the ROM.
  await click('editInputs');
  await page.selectOption('[data-input="' + index('reverse') + '"]', '1');
  await click('applyInputs');
  assert.equal(await page.textContent('#signal' + index('reader.address') + ' output'), '0xFF00');
  await click('last');
  assert.deepEqual(await frameBytes(page), frame(253));
  await click('restore');
  assert.deepEqual(await frameBytes(page), frame(3));

  const load = size => page.setInputFiles('#romFile', {
    name: 'blank.rom', mimeType: 'application/octet-stream', buffer: Buffer.alloc(size)
  });
  for (const size of [65535, 65537]) {
    await load(size);
    await page.waitForSelector('#notice');
    assert.match(await page.textContent('#notice'), /65536/);
    assert.equal(await page.isVisible('#restore'), false);
    assert.deepEqual(await frameBytes(page), frame(3));
  }
  await load(65536);
  await page.waitForSelector('#restore');
  assert.deepEqual(await frameBytes(page), Array(256).fill(0));
  await click('restore');
  assert.deepEqual(await frameBytes(page), frame(3));
  await click('startLive');
  assert.equal(await page.inputValue('#liveRate'), '8192');
  // The fourth frame is already visible. Run an entire cartridge loop,
  // including 255 -> 0, well beyond both history and recording limits.
  for (let n = 4; n < 260; ++n) {
    await page.evaluate(() => advanceLive(256));
    assert.deepEqual(await frameBytes(page), frame(n % 256), 'display frame ' + n);
  }
  assert.equal(await page.textContent('#cursor'), '66559');

  // Scroll one pixel left and one row down. Compare the visible canvas
  // with the next cartridge frame rotated independently on each axis.
  for (const [name, value] of [['scroll_x', '1'], ['scroll_y', '31']]) {
    const field = page.locator('[data-live-input="' + index(name) + '"]');
    await field.fill(value);
    await field.press('Enter');
  }
  await page.evaluate(() => advanceLive(256));
  const next = frame(4);
  const scrolled = next.map((_, i) => {
    const pos = (i + 248) % 256;
    const neighbor = pos % 8 === 7 ? pos - 7 : pos + 1;
    return ((next[pos] << 1) & 255) | (next[neighbor] >>> 7);
  });
  assert.deepEqual(await frameBytes(page), scrolled);
  await click('exitLive');
  assert.equal(await page.textContent('#cursor'), '1023');
  await click('overview');
  assert.ok(await page.isVisible('.block'));

  // An unvisited tail still belongs to the cartridge. Mutating a used
  // byte in a correctly sized cartridge must also fail replay verification.
  for (const damaged of [media.slice(0, -1), [...media, 0], [media[0] ^ 1, ...media.slice(1)]]) {
    const failed = await browser.newPage();
    failed.on('pageerror', error => errors.push(error));
    const data = base64(encodeEngine({...engine, media: damaged}));
    await failed.setContent(html.replace(/(id="engine">)[^<]*/, (_, prefix) => prefix + data));
    await failed.waitForSelector('#notice', {timeout: 5000});
    assert.equal(await failed.isVisible('#runControls'), false);
    assert.deepEqual(await frameBytes(failed), frame(0));
    await failed.close();
  }
  assert.deepEqual(errors, []);
  console.log('Passed 64 KiB ROM, display, reverse, replacement, restore and damaged companion checks.');
}

// Exercise the full 10-bit operand range, including four independently
// packed high fields and a circuit without a single RAM node.
async function checkWideImports(page) {
  const nodes = Array.from({length: 1024}, (_, i) =>
    ({name: 's' + i, op: 'const', width: 1, args: [], literal: 0}));
  const before = Array(1024).fill(0);
  for (const [i, width, value] of [[256, 2, 2], [512, 2, 2], [768, 8, 165], [1023, 1, 1]]) {
    Object.assign(nodes[i], {op: 'input', width});
    before[i] = value;
  }
  Object.assign(nodes[1022], {op: 'ram', width: 8, args: [256, 512, 768, 1023]});
  const edges = [{edge: 0, before, after: before}];
  await upload(page, encodeTrace({nodes, edges}));
  await page.waitForSelector('#runControls', {state: 'hidden'});
  assert.equal(await page.textContent('#probe'), 's1022');
  assert.deepEqual(await page.locator('#source button').allTextContents(), ['s256', 's512', 's768', 's1023']);
  await page.click('#ram');
  assert.equal(await page.textContent('[data-address="2"] output'), '0xA5');

  Object.assign(nodes[1022], {op: 'buf', args: [768]});
  before[1022] = 165;
  const flat = encodeTrace({nodes, edges});
  await upload(page, flat);
  await page.waitForSelector('#ram', {state: 'hidden'});
  assert.equal(await page.textContent('#signal1022 output'), '0xA5');
  assert.equal(await page.isVisible('#startLive'), false);

  // A legacy version or high bits on a nonexistent operand are invalid.
  const fab = flat.indexOf('FAB3');
  assert.ok(fab > 0);
  for (const [offset, value, message] of [[3, 49, /header/], [8 + 7, 1, /index 0/]]) {
    const damaged = Buffer.from(flat);
    damaged[fab + offset] = value;
    await upload(page, damaged);
    await page.waitForFunction(pattern => new RegExp(pattern).test(document.querySelector('#notice').textContent),
      message.source);
    assert.equal(await page.textContent('#signal1022 output'), '0xA5');
  }
}

// Exercise a full FAB4 circuit with a high-index RAM, a cartridge and two
// editable inputs. The four RAM operands use different high index bits.
async function checkFab4(browser) {
  const dir = mkdtempSync(join(tmpdir(), 'fabrica-viewer-'));
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(20000);
  try {
    const board = join(dir, 'board.fab'), rom = join(dir, 'chip.rom');
    const rows = Array.from({length: 4096}, (_, i) => 'n' + i + ' 1 const 0');
    rows[1024] = 'read 2 const 3';
    rows[2048] = 'write 2 const 3';
    rows[3072] = 'address 8 input';
    rows[3584] = 'data 8 rom address';
    rows[4093] = 'tag 32 const 4294967295';
    rows[4094] = 'storage 8 ram read write data enable';
    rows[4095] = 'enable 1 input';
    writeFileSync(board, rows.join('\n'));
    const media = Buffer.alloc(256);
    media.set([0xa5, 0x5a], 254);
    writeFileSync(rom, media);
    const html = execFileSync(process.env.FABRICA || 'build/omega-program', [
      'trace', board, '--edges', '2', '--set', '0', 'address', '254', '--set', '0', 'enable', '1',
      '--rom', rom, '--viewer', join(__dirname, '../source/distribution/viewer/index.html')
    ], {encoding: 'utf8', maxBuffer: 2 * 1024 * 1024});
    const raw = embedded(html, 'trace'), fab = raw.indexOf('FAB4');
    assert.ok(fab > 0);
    const {nodes, edges} = readTrace(raw);
    assert.deepEqual(nodes[4094].args, [1024, 2048, 3584, 4095]);
    await page.setContent(html);
    await page.waitForSelector('#startLive');
    const signal = i => page.textContent('#signal' + i + ' output');
    assert.equal(await page.textContent('#count'), '4096');
    assert.equal(await page.textContent('#source'), 'RAM read write data enable');
    assert.equal(await signal(4093), '0xFFFFFFFF');
    assert.equal(await signal(3584), '0xA5');
    await page.fill('#search', '#4095');
    assert.equal(await page.locator('.signal:visible').count(), 1);
    await page.click('#signal4095 [data-select]');
    assert.equal(await page.textContent('#probe'), 'enable');
    await page.click('#editInputs');
    await page.fill('[data-input="3072"]', '255');
    await page.click('#applyInputs');
    assert.equal(await signal(3584), '0x5A');
    await page.click('#next');
    assert.equal(await signal(4094), '0x5A');
    await page.click('#startLive');
    const toggle = () => page.click('[data-live-input="4095"]');
    await toggle();
    await page.fill('[data-live-input="3072"]', '254');
    await page.press('[data-live-input="3072"]', 'Enter');
    await page.click('#next');
    assert.equal(await signal(3584), '0xA5');
    assert.equal(await signal(4095), '0');
    await toggle();
    await page.click('#next');
    assert.equal(await signal(4094), '0x5A');
    await page.click('#next');
    assert.equal(await signal(4094), '0xA5');

    // Rejected headers, padding and out-of-range operands must leave the
    // machine running. In particular the high byte of an unused slot counts.
    for (const [offset, value, reason] of [
      [3, 51, 'header'], [8 + 3, 1, 'index 0.'], [8 + 48 + 11, 1, 'index 1.'],
      [8 + 2 * 48 + 47, 1, 'index 2.'], [8 + 4094 * 48 + 11, 16, 'index 4094.'],
      [4, 1, 'header']
    ]) {
      const bad = Buffer.from(raw);
      bad[fab + offset] = value;
      await upload(page, bad);
      await page.waitForFunction(text => document.getElementById('notice').textContent.includes(text), reason);
      assert.ok(await page.isVisible('#liveControls'));
    }
    await page.click('#exitLive');
    assert.equal(await signal(4094), '0x5A');
    await page.click('#restore');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#save')]);
    assert.ok(readFileSync(await file.path()).equals(raw), 'FAB4 export differs from native trace');
    await upload(page, raw);
    await page.waitForSelector('#startLive', {state: 'hidden'});
    await page.click('#ram');
    assert.equal(await page.textContent('[data-address="3"] output'), '0xA5');

    // The first FAB4 size uses the same format even without a RAM bank.
    const values = edges[0].before.slice(0, 1025);
    await upload(page, encodeTrace({nodes: nodes.slice(0, 1025),
      edges: [{edge: 0, before: values, after: values}]}));
    await page.waitForFunction(() => document.getElementById('count').textContent === '1025');
    assert.equal(await page.isVisible('#ram'), false);
    assert.equal(await signal(1024), '0x3');
    assert.deepEqual(errors, []);
    console.log('Passed FAB4 limits, high-index editing, ROM and RAM, live replay, export and validation.');
  } finally {
    await page.close();
    rmSync(dir, {recursive: true, force: true});
  }
}

async function checkLife(browser, file) {
  const html = readFileSync(file, 'utf8');
  const trace = readTrace(embedded(html, 'trace'));
  const index = name => trace.nodes.findIndex(n => n.name === name);
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error));
  page.setDefaultTimeout(5000);
  await page.setContent(html);
  await page.waitForSelector('#startLive');
  const click = id => page.click('#' + id);
  const signal = name => page.textContent('#signal' + index(name) + ' output');
  const live = name => '[data-live-input="' + index(name) + '"]';
  const lit = async () => (await frameBytes(page)).reduce((sum, byte) =>
    sum + byte.toString(2).replaceAll('0', '').length, 0);
  assert.equal(await page.textContent('#cursor'), '15');
  assert.equal(await lit(), 48);
  const output = index('grid.r15.next');
  assert.ok(output > 767 && index('pattern') > 767);
  await page.click('.block[data-path="grid"] .title');
  await page.click('.slot[data-path="grid.r15"]');
  assert.equal(await page.textContent('#probe'), 'grid.r15.next');
  await page.fill('#search', '#' + output);
  assert.equal(await page.locator('.signal:visible').count(), 1);
  await page.locator('[data-remove]').first().click();
  await page.click('[data-pin="' + output + '"]');
  const wave = () => page.textContent('[data-label="' + output + '"] output');
  assert.equal(await wave(), '0x0000');
  await click('overview');
  await click('display');

  // A high-index input must change a low-index register in both replays
  // and live runs. Pause the generation boundary at 15, then release it.
  assert.equal(await signal('grid.cells0'), '0x0820');
  await click('editInputs');
  await page.selectOption('[data-input="' + index('pause') + '"]', '1');
  await click('applyInputs');
  assert.equal(await signal('grid.cells0'), '0x0000');
  await click('restore');
  assert.equal(await signal('grid.cells0'), '0x0820');
  await click('startLive');
  await page.evaluate(() => advanceLive(16));
  assert.equal(await lit(), 56);
  await page.evaluate(() => advanceLive(16));
  assert.equal(await lit(), 72);
  await page.click(live('write'));
  for (const [name, value] of [['row', '15'], ['pattern', '0xFFFF']]) {
    await page.fill(live(name), value);
    await page.press(live(name), 'Enter');
  }
  await click('next');
  assert.equal(await signal('grid.cells15'), '0xFFFF');
  assert.equal(await wave(), await signal('grid.r15.next'));
  await page.click(live('reset'));
  await click('next');
  assert.equal(await signal('grid.cells15'), '0x0000');
  await click('exitLive');
  assert.equal(await page.textContent('#cursor'), '15');
  assert.equal(await lit(), 48);
  await checkWideImports(page);
  assert.deepEqual(errors, []);
  console.log('Passed Life, FAB3, 1,024 signals, high-index probes, edits, live inputs and import checks.');
}

// Import a recording with high operand indices and unequal bus widths.
async function checkBusImport(page) {
  const nodes = Array.from({length: 256}, (_, i) =>
    ({name: 's' + i, op: 'const', width: 1, args: [], literal: 0}));
  nodes.push(
    {name: 'data', op: 'input', width: 8, args: [], literal: 0},
    {name: 'field', op: 'slice', width: 4, args: [256], literal: 3},
    {name: 'lo', op: 'slice', width: 3, args: [256], literal: 0},
    {name: 'joined', op: 'concat', width: 7, args: [257, 258], literal: 0},
    {name: 'factor', op: 'const', width: 7, args: [], literal: 3},
    {name: 'product', op: 'mul', width: 7, args: [259, 260], literal: 0}
  );
  const values = [...Array(256).fill(0), 0xD5, 0xA, 5, 0x55, 3, 0x7F];
  const edges = [{edge: 0, before: values, after: values}];
  await upload(page, encodeTrace({nodes, edges}));
  await page.waitForSelector('#signal261');
  assert.equal(await page.isVisible('#startLive'), false);
  await page.click('#signal261 [data-select]');
  await page.click('#logic');
  assert.equal(await page.textContent('#source'), 'MUL joined factor');
  assert.match(await page.textContent('#scene'), /MUL · 7 BIT/);
  assert.equal(await page.textContent('#bits'), '1111111');
  await page.click('#source [data-select="259"]');
  assert.equal(await page.textContent('#source'), 'CONCAT field lo');
  assert.match(await page.textContent('#scene'), /CONCAT · 7 BIT · 4 \+ 3/);
  await page.click('#source [data-select="257"]');
  assert.equal(await page.textContent('#source'), 'SLICE data 3');
  assert.match(await page.textContent('#scene'), /SLICE · 4 BIT · \[6:3\]/);
  assert.equal(await page.textContent('#bits'), '1010');
  await page.click('#source [data-select="256"]');
  assert.equal(await page.textContent('#probe'), 'data');

  for (const [index, edit, message] of [
    [261, {args: [257, 260]}, 'Invalid multiplication width'],
    [257, {literal: 5}, 'Slice exceeds'],
    [261, {args: [259, 258]}, 'Invalid multiplication width'],
    [259, {width: 8}, 'Invalid concatenation width'],
    [259, {literal: 1}, 'Invalid circuit signal'],
    [261, {width: 8}, 'Invalid multiplication width'],
    [261, {literal: 1}, 'Invalid circuit signal']
  ]) {
    const malformed = structuredClone(nodes);
    Object.assign(malformed[index], edit);
    await upload(page, encodeTrace({nodes: malformed, edges}));
    await page.waitForFunction(text => document.querySelector('#notice').textContent.includes(text), message);
    assert.equal(await page.textContent('#probe'), 'data');
  }
}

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
    const recording = embedded(html, 'trace');
    const trace = readTrace(recording);
    const engine = readEngine(embedded(html, 'engine'));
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

    // A valid import during live execution stops the clock and drops
    // the executable companion. A malformed file leaves the session alone.
    await click('startLive');
    await page.waitForSelector('#liveControls');
    await upload(page, Buffer.from('FTR1'));
    await page.waitForSelector('#notice');
    assert.equal(await page.isVisible('#liveControls'), true);
    await click('play');
    await upload(page, recording);
    await page.waitForSelector('#liveControls', {state: 'hidden'});
    await page.waitForSelector('#runControls', {state: 'hidden'});
    await page.keyboard.press('i');
    assert.equal(await page.locator('#editor').isVisible(), false);
    assert.equal(await lcd.textContent(), '0xA5');

    // An appended engine is invalid. Keep the last good recording.
    await upload(page, Buffer.concat([recording, embedded(html, 'engine')]));
    await page.waitForSelector('#notice');
    assert.equal(await page.locator('#runControls').isVisible(), false);
    assert.equal(await lcd.textContent(), '0xA5');

    // Bundled code must reproduce both phases before editing becomes usable.
    const mismatch = await browser.newPage();
    const replacement = base64(encodeEngine({...engine, inputs: []}));
    await mismatch.setContent(html.replace(/(id="engine">)[^<]*/, (_, prefix) => prefix + replacement));
    await mismatch.waitForSelector('#notice', {timeout: 5000});
    assert.equal(await mismatch.locator('#runControls').isVisible(), false);
    assert.equal(await mismatch.locator('#cursor').textContent(), '11');
    assert.equal(await mismatch.isVisible('#startLive'), false);
    assert.equal(await mismatch.isVisible('#liveControls'), false);
    await checkBusImport(page);
    assert.deepEqual(errors, []);
    console.log('Passed browser input, ROM, reset, bus wiring and playback-only checks.');
    await checkFab4(browser);
    const ram = process.argv[3] || (!process.argv[2] && 'build/ram.html');
    if (ram) await checkRam(browser, ram);
    const timers = process.argv[4] || (!process.argv[2] && 'build/dual_timer.html');
    if (timers) await checkTimers(browser, timers);
    const stopwatch = process.argv[5] || (!process.argv[2] && 'build/stopwatch.html');
    if (stopwatch) await checkStopwatch(browser, stopwatch);
    const handheld = process.argv[6] || (!process.argv[2] && 'build/handheld.html');
    if (handheld) await checkHandheld(browser, handheld);
    const animation = process.argv[7] || (!process.argv[2] && 'build/animation.html');
    if (animation) await checkAnimation(browser, animation);
    const life = process.argv[8] || (!process.argv[2] && 'build/life.html');
    if (life) await checkLife(browser, life);
  } finally {
    await browser.close();
  }
}
check().catch(error => { console.error(error); process.exitCode = 1; });
