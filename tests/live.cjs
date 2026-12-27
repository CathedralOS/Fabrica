// After make demo, run node tests/live.cjs [CLI binary] [handheld HTML].
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {mkdtempSync, readFileSync, rmSync, writeFileSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {chromium} = require('playwright');
const {readTrace, embedded} = require('./wire.cjs');

const binary = process.argv[2] || 'build/omega-program';
const html = readFileSync(process.argv[3] || 'build/handheld.html', 'utf8');
const sample = join(__dirname, '../samples/handheld');
const recording = readTrace(embedded(html, 'trace'));
const button = recording.nodes.findIndex(node => node.name === 'button');
const toggle = '[data-live-input="' + button + '"]';

function reference(rom, edges, drives) {
  const args = ['trace', join(sample, 'board.fab'), '--rom', join(sample, rom),
    '--edges', String(edges), '--framebuffer', 'screen', '16', '16'];
  for (const [edge, value] of drives) args.push('--set', String(edge), 'button', String(value));
  const run = readTrace(execFileSync(binary, args, {maxBuffer: 16 * 1024 * 1024}));
  assert.deepEqual(run.nodes, recording.nodes);
  return run.edges;
}

// Compare each batch before any later step can evict it. Check the expected
// absolute edge numbers too, so a repeat or skip cannot hide in an idle loop.
async function checkRows(page, expected, first, end) {
  // Group values by phase to keep the Playwright transfer small.
  const {size, rows} = await page.evaluate(count => ({
    size: trace.edges.length,
    rows: trace.edges.slice(-count).map(row => ({
      edge: row.edge, before: row.before.join(' '), after: row.after.join(' ')
    }))
  }), end - first);
  if (!first) assert.equal(size, end);
  assert(size <= 4096);
  assert.equal(rows.length, end - first);
  for (const [i, row] of rows.entries()) {
    const tick = first + i;
    assert.equal(row.edge, tick);
    for (const phase of ['before', 'after']) {
      assert.equal(row[phase], expected[tick][phase].join(' '), phase + ' edge ' + tick);
    }
  }
}

// Drive simulated edges without depending on the speed of the host clock.
async function advance(page, expected, end) {
  let first = await page.evaluate(() => trace.edges.at(-1).edge + 1);
  assert(first < end);
  while (first < end) {
    const count = Math.min(256, end - first);
    await page.evaluate(n => advanceLive(n), count);
    await checkRows(page, expected, first, first + count);
    first += count;
  }
  assert.equal(await page.textContent('#cursor'), String(end - 1));
}

// Read the pixels actually painted on the canvas, independently of the inspector.
async function frame(page) {
  return page.locator('#framebuffer').evaluate(canvas => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    const bytes = [];
    for (let i = 0; i < pixels.length; i += 32) {
      let byte = 0;
      for (let bit = 0; bit < 8; ++bit) byte = 2 * byte + Number(pixels[i + 4 * bit + 1] > 128);
      bytes.push(byte);
    }
    return bytes;
  });
}

async function checkStorage(page, image, lastWrite) {
  assert.deepEqual(await frame(page), image);
  await page.click('#ram');
  await page.fill('#address', '0');
  await page.press('#address', 'Enter');
  const values = await page.locator('#words output').allTextContents();
  assert.deepEqual(values.map(Number), image);
  assert.equal(await page.isVisible('#partial'), false);
  assert.match(await page.textContent('#lastWrite'), new RegExp('edge ' + lastWrite + '$'));
  await page.click('#overview');
}

async function checkRolling(page) {
  const heart = [...readFileSync(join(sample, 'program.rom')).subarray(42, 74)];
  const inverted = heart.map(byte => byte ^ 255);
  const run = reference('program.rom', 5400, [[260, 1], [272, 0], [5100, 1], [5112, 0]]);
  assert.equal(await page.textContent('#cursor'), '219');
  await page.click('#startLive');
  assert(await page.isVisible('#liveControls'));
  assert(await page.isVisible('#liveRate'));
  assert(!await page.isVisible('#rate'));
  assert.equal(await page.evaluate(() => playback), 0);
  await checkRows(page, run, 0, 220);
  await page.click('#next');
  await checkRows(page, run, 220, 221);
  // The original recording drives button at 232. Live mode must ignore it.
  await advance(page, run, 260);
  await page.click(toggle);
  await advance(page, run, 272);
  await page.click(toggle);
  await advance(page, run, 545);
  // No extra copy for clocks with stable inputs. A drive needs its own
  // settled pre-edge values, including the first release after a press.
  assert.deepEqual(await page.evaluate(() => {
    const shared = i => trace.edges[i].before === trace.edges[i - 1].after;
    return [220, 259, 260, 261, 272, 273].map(shared);
  }), [true, true, false, true, false, true]);
  assert.deepEqual(await frame(page), inverted);

  await advance(page, run, 4096);
  assert.equal(await page.evaluate(() => trace.edges.length), 4096);
  await advance(page, run, 4097);
  assert.equal(await page.evaluate(() => trace.edges.length), 3584);

  // All writes have fallen out of history before the inspector is first opened.
  await advance(page, run, 5100);
  const [first, length] = await page.evaluate(() => [trace.edges[0].edge, trace.edges.length]);
  assert(first > 544 && length >= 3584 && length <= 4096);
  assert.equal(first + length, 5100);
  await checkStorage(page, inverted, 544);
  await page.click(toggle);
  await advance(page, run, 5112);
  await page.click(toggle);
  await advance(page, run, run.length);
  await checkStorage(page, heart, 5385);

  // Later writes must leave the retained starting image intact. Running
  // from review returns to the tip. Pause synchronously before a timer fires.
  await page.click('#first');
  assert.equal(await page.textContent('#cursor'), await page.getAttribute('#wave', 'aria-valuemin'));
  await checkStorage(page, inverted, 544);
  await page.click('#next');
  assert.equal(await page.evaluate(() => trace.edges.at(-1).edge), 5399);
  const playing = await page.locator('#play').evaluate(control => {
    control.click();
    const running = !!playback;
    control.click();
    return running && !playback;
  });
  assert(playing);
  assert.equal(await page.textContent('#cursor'), '5399');
  assert.deepEqual(await frame(page), heart);
  await page.click('#exitLive');
  assert(!await page.isVisible('#liveControls'));
  assert(await page.isVisible('#rate'));
  assert.equal(await page.textContent('#cursor'), '219');
  await checkRows(page, recording.edges, 0, recording.edges.length);
}

async function checkEditedBranch(page) {
  const rocket = readFileSync(join(sample, 'rocket.rom'));
  await page.setInputFiles('#romFile', {name: 'rocket.rom', mimeType: 'application/octet-stream', buffer: rocket});
  await page.waitForSelector('#restore');
  await page.click('#editInputs');
  await page.selectOption('[data-input="' + button + '"]', '1');
  await page.click('#applyInputs');
  await page.click('#before');
  const edited = reference('rocket.rom', recording.edges.length, [[219, 1], [232, 1], [244, 0]]);
  await checkRows(page, edited, 0, edited.length);

  // The branch inherits the selected level and ROM, then releases the button
  // later than the recording did. Leaving it must restore the original edit.
  const branch = reference('rocket.rom', 536, [[219, 1], [256, 0]]);
  await page.click('#startLive');
  assert.equal(await page.evaluate(i => live.levels[i], button), 1);
  await checkRows(page, branch, 0, 220);
  await advance(page, branch, 256);
  await page.click(toggle);
  await advance(page, branch, branch.length);
  assert.deepEqual(await frame(page), [...rocket.subarray(42, 74)].map(byte => byte ^ 255));
  await page.click('#exitLive');
  assert.equal(await page.textContent('#cursor'), '219');
  assert.equal(await page.getAttribute('#before', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('#romName'), 'rocket.rom');
  assert.deepEqual(await frame(page), [...rocket.subarray(42, 74)]);
  await checkRows(page, edited, 0, edited.length);
  await page.click('#editInputs');
  assert(await page.isVisible('#undoEdge'));
  await page.click('#cancelEdit');
  await page.click('#restore');
  await checkRows(page, recording.edges, 0, recording.edges.length);
}

// A one-edge recording with no inputs or media can still drive a live clock.
async function checkOscillator(browser) {
  const directory = mkdtempSync(join(tmpdir(), 'fabrica-'));
  try {
    const source = join(directory, 'oscillator.fab');
    writeFileSync(source, 'state 1 reg 0 next\nphase 1 reg 0 state\nnext 1 not phase\n');
    const template = join(__dirname, '../source/distribution/viewer/index.html');
    const demo = execFileSync(binary, ['trace', source, '--edges', '1', '--viewer', template]);
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.setContent(demo.toString());
    await page.waitForSelector('#startLive');
    assert(await page.isDisabled('#play'));
    assert(!await page.isVisible('#editInputs'));
    await page.click('#startLive');
    assert(await page.isEnabled('#play'));
    await page.click('#next');
    assert.equal(await page.textContent('#signal0 output'), '1');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.textContent('#signal0 output'), '0');
    assert.equal(await page.textContent('#cursor'), '2');
    // Cross a full pool rotation and toggle the oscillator in one
    // refresh. The displayed row will have been reused before drawing.
    await page.click('#signal0');
    for (const bit of ['1', '0']) {
      await page.evaluate(() => advanceLive(liveSlots));
      assert.equal(await page.textContent('#signal0 output'), bit);
      assert.equal(await page.textContent('#bits'), bit);
      assert.equal(await page.textContent('.slot[data-signal="0"] .value'), bit);
    }
    await page.click('#exitLive');
    assert(await page.isDisabled('#play'));
    assert.equal(await page.textContent('#cursor'), '0');
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

// Split on the sign bit, then reassemble both ways. Verify unsigned
// values across all 32 bits and wrapping products at three widths.
async function checkBusWiring(browser) {
  const directory = mkdtempSync(join(tmpdir(), 'fabrica-'));
  try {
    const source = join(directory, 'bus.fab');
    writeFileSync(source, [
      'data 32 input', 'hi 1 slice data 31', 'lo 31 slice data 0',
      'joined 32 concat hi lo', 'copy 32 slice joined 0', 'swapped 32 concat lo hi',
      'stored 32 reg 0 copy', 'product 32 mul data swapped',
      'square 31 mul lo lo', 'flag 1 mul hi hi', ''
    ].join('\n'));
    const template = join(__dirname, '../source/distribution/viewer/index.html');
    const demo = execFileSync(binary, ['trace', source, '--edges', '2',
      '--set', '0', 'data', '2147483653', '--viewer', template]);
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    await page.setContent(demo.toString());
    await page.waitForSelector('#startLive');
    const values = () => page.locator('.signal output').allTextContents();
    const initial = ['0x80000005', '1', '0x00000005', '0x80000005', '0x80000005', '0x0000000B',
      '0x80000005', '0x80000037', '0x00000019', '1'];
    assert.deepEqual(await values(), initial);
    await page.click('#startLive');
    await page.fill('[data-live-input="0"]', '0x7FFFFFFF');
    await page.press('[data-live-input="0"]', 'Enter');
    await page.click('#next');
    // These products exceed the exact integer range of a JS Number.
    // The circuit preserves the low bits, even when the high bits overflow.
    assert.deepEqual(await values(), ['0x7FFFFFFF', '0', '0x7FFFFFFF', '0x7FFFFFFF', '0x7FFFFFFF',
      '0xFFFFFFFE', '0x7FFFFFFF', '0x00000002', '0x00000001', '0']);
    await page.click('#before');
    assert.equal(await page.textContent('#signal6 output'), '0x80000005');
    await page.click('#exitLive');
    assert.deepEqual(await values(), initial);
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

// Letter keys raise a level temporarily. The on-screen latch must survive
// chords, repeats, missing keyups and changes of focus or session.
async function checkLiveKeys(browser) {
  const directory = mkdtempSync(join(tmpdir(), 'fabrica-'));
  try {
    const source = join(directory, 'keys.fab');
    const names = ['left', 'right', 'up', 'down', 'action', 'pad_left'];
    writeFileSync(source, [...names.map(name => name + ' 1 input'),
      'value 8 input', 'stored 1 reg 0 action', ''].join('\n'));
    const template = join(__dirname, '../source/distribution/viewer/index.html');
    const demo = execFileSync(binary, ['trace', source, '--edges', '2', '--viewer', template]).toString();
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(5000);
    await page.setContent(demo);
    await page.waitForSelector('#startLive');
    const keys = page.keyboard;
    const click = id => page.click('#' + id);
    const bit = n => '[data-live-input="' + n + '"]';
    const levels = async expected => {
      const actual = await page.locator('#liveInputs button').evaluateAll(buttons =>
        buttons.map(b => b.getAttribute('aria-pressed') === 'true' ? '1' : '0').join(''));
      assert.equal(actual, expected);
    };
    await click('startLive');
    assert.deepEqual(await page.locator('#liveInputs kbd').allTextContents(), ['A', 'D', 'W', 'S', 'X']);
    for (const key of 'adwsx') await keys.down(key);
    await keys.down('a');
    await levels('111110');
    await keys.press('ArrowRight');
    assert.equal(await page.textContent('#signal7 output'), '1');
    for (const key of 'adwsx') await keys.up(key);
    await levels('000000');
    await click('next');
    assert.equal(await page.textContent('#signal7 output'), '0');

    await page.click(bit(0));
    await keys.press('a');
    await levels('100000');
    await keys.down('a');
    await page.click(bit(0));
    await levels('100000');
    await keys.up('a');
    await levels('000000');
    await keys.press('Space');
    await levels('100000');
    assert.equal(await page.evaluate(() => playback), 0);
    await page.click(bit(0));

    for (const flag of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'isComposing']) {
      await page.dispatchEvent('#play', 'keydown', {key: 'w', code: 'KeyW', [flag]: true});
      await levels('000000');
    }
    await keys.down('d');
    await keys.down('Shift');
    await keys.up('d');
    await keys.up('Shift');
    await levels('000000');
    for (const selector of ['#search', bit(6), '#liveRate']) {
      await page.focus('#play');
      await keys.down('d');
      await levels('010000');
      await page.focus(selector);
      await keys.down('x');
      await levels('000000');
      await keys.up('d');
      await keys.up('x');
      await keys.press('Escape');
    }

    await keys.down('w');
    await click('help');
    assert.equal(await page.locator('#liveShortcuts kbd').count(), 5);
    await keys.down('a');
    await levels('000000');
    await keys.up('a');
    await keys.up('w');
    await click('dismiss');
    await keys.down('s');
    await levels('000100');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await keys.down('s'); // Repeated keydown after blur cannot restart the hold.
    await levels('000000');
    await keys.up('s');
    await keys.down('x');
    await click('exitLive');
    assert.equal(await page.locator('#liveShortcuts kbd').count(), 0);
    await click('startLive');
    await keys.up('x');
    await levels('000000');
    await keys.down('x');
    await levels('000010');
    await page.setInputFiles('#file', {name: 'keys.ftrace', mimeType: 'application/octet-stream',
      buffer: embedded(demo, 'trace')});
    await page.waitForSelector('#liveControls', {state: 'hidden'});
    await keys.up('x');
    assert.equal(await page.isVisible('#startLive'), false);
    assert.deepEqual(errors, []);
  } finally {
    rmSync(directory, {recursive: true, force: true});
  }
}

// The full keypad is grouped by role. Drives must still follow the circuit's
// input indices, even if its declarations are in a different order.
async function checkKeypad(browser) {
  const directory = mkdtempSync(join(tmpdir(), 'fabrica-'));
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  try {
    const inputs = [
      ['reset', '', 'Reset'], ['action', 'X', 'Button A'], ['right', 'D', 'Right'],
      ['stall', '', 'Stall'], ['button_b', 'Z', 'Button B'], ['button_select', 'C', 'Select'],
      ['button_start', 'V', 'Start'], ['left', 'A', 'Left'], ['up', 'W', 'Up'],
      ['down', 'S', 'Down'], ['shoulder_r', 'E', 'Shoulder R'], ['shoulder_l', 'Q', 'Shoulder L']
    ];
    const source = join(directory, 'keypad.fab');
    writeFileSync(source, inputs.map(([name]) => name + ' 1 input\n').join(''));
    const template = join(__dirname, '../source/distribution/viewer/index.html');
    const demo = execFileSync(binary, ['trace', source, '--edges', '1', '--viewer', template]);
    page.setDefaultTimeout(5000);
    await page.setContent(demo.toString());
    await page.click('#startLive');
    const pin = i => page.locator('[data-live-input="' + i + '"]');
    for (const [i, [name, key, label]] of inputs.entries()) {
      assert.equal(await pin(i).locator('.inputName').textContent(), label);
      assert.equal(await pin(i).getAttribute('aria-keyshortcuts'), key || null);
      assert.deepEqual(await pin(i).locator('kbd').allTextContents(), key ? [key] : []);
      assert((await pin(i).getAttribute('title')).includes(name));
    }
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({width, height: 900});
      const layout = await page.locator('#liveInputs').evaluate(el => ({
        fits: el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight,
        rows: new Set([...el.children].map(button => button.offsetTop)).size
      }));
      assert(layout.fits, 'all keypad buttons fit at width ' + width);
      assert(layout.rows <= (width === 1440 ? 2 : 4));
    }
    await page.setViewportSize({width: 1440, height: 900});
    const {keyboard} = page;
    const step = async held => {
      await page.click('#next');
      const actual = await page.evaluate(() => trace.edges.at(-1).before.join(''));
      assert.equal(actual, inputs.map(([, k]) => k && held.includes(k) ? 1 : 0).join(''), 'held ' + held);
    };
    for (const key of 'zcvqe') await keyboard.down(key);
    await step('ZCVQE');
    await keyboard.up('z');
    await keyboard.up('q');
    await step('CVE');
    await pin(6).click(); // Latch Start while V is held.
    await keyboard.up('v');
    await keyboard.down('x');
    await step('CVEX');
    await page.click('#help');
    const help = await page.locator('#liveShortcuts p').allTextContents();
    assert.deepEqual(help.sort(), inputs.flatMap(([, key, label]) => key ? ['Hold ' + label + key] : []).sort());
    await keyboard.down('q');
    await page.click('#dismiss');
    await step('V');
    for (const key of 'cexq') await keyboard.up(key);
    await pin(6).click();
    await keyboard.down('q');
    await keyboard.down('z');
    await step('QZ');
    await page.focus('#search');
    await keyboard.down('v');
    await step('');
    for (const key of 'qzv') await keyboard.up(key);
    await keyboard.down('e');
    await step('E');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await step('');
    await keyboard.up('e');
    await page.click('#exitLive');
    assert.equal(await page.locator('#liveShortcuts kbd').count(), 0);
  } finally {
    await page.close();
    rmSync(directory, {recursive: true, force: true});
  }
}

async function main() {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM});
  try {
    const page = await browser.newPage({viewport: {width: 1440, height: 900}});
    const errors = [];
    page.on('pageerror', error => errors.push(error));
    page.setDefaultTimeout(5000);
    await page.setContent(html);
    await page.waitForSelector('#startLive');
    await checkRolling(page);
    await checkEditedBranch(page);
    assert.deepEqual(errors, []);
    await checkOscillator(browser);
    await checkBusWiring(browser);
    await checkLiveKeys(browser);
    await checkKeypad(browser);
    console.log('Passed handheld live replay, rolling RAM and display, bus wiring, momentary keys, keypad, edits and recording restoration.');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
